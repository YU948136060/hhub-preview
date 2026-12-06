// tools/parity-hhub.mjs — 本地 HHub ↔ hhub-preview 结构化 parity（可选，不进 CI）
//
// 用法：
//   HHUB_ROOT=/path/to/HHub node tools/parity-hhub.mjs
// 默认 HHUB_ROOT 为仓库上一级（hhub-preview 放在 HHub 根目录时正好）。
//
// 它直接 import HHub 的纯解析器，对同一夹具做 deep-equal；不经过 DOM/浏览器。
// 任何一边改了行为，这里会先红。
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const REPO = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const HHUB = process.env.HHUB_ROOT || path.resolve(REPO, '..');
if (!existsSync(path.join(HHUB, 'static/js/social/preview'))) {
    // 旧行为是 exit 0 —— 那会让“没跑 parity”看起来像“parity 通过”。
    // 默认必须失败；确实没有 HHub 源码的纯本库开发，显式设 PARITY_ALLOW_SKIP=1。
    if (process.env.PARITY_ALLOW_SKIP === '1') {
        console.log('⚠️ 显式跳过：没有找到 HHub（PARITY_ALLOW_SKIP=1，HHUB_ROOT=' + HHUB + '）');
        process.exit(0);
    }
    console.error('❌ 找不到 HHub（HHUB_ROOT=' + HHUB + '）。不允许静默跳过；' +
        '确需跳过请显式设 PARITY_ALLOW_SKIP=1');
    process.exit(2);
}

const loadHHub = (rel) => import(pathToFileURL(path.join(HHUB, rel)).href);
const loadOurs = (rel) => import(pathToFileURL(path.join(REPO, rel)).href);
const read = (rel) => readFileSync(path.join(HHUB, rel), 'utf8');
const readBin = (rel) => new Uint8Array(readFileSync(path.join(HHUB, rel)));

function canon(v, seen) {
    if (v == null || typeof v !== 'object') return v;
    if (v instanceof Uint8Array) return { $u8: v.length };
    if (v instanceof ArrayBuffer) return { $ab: v.byteLength };
    seen = seen || new WeakSet();
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(x => canon(x, seen));
    const out = {};
    Object.keys(v).sort().forEach(k => { out[k] = canon(v[k], seen); });
    return out;
}

let pass = 0, fail = 0;
async function same(name, a, b, opts) {
    const quiet = !!(opts && opts.quiet);
    // 两边都 undefined 时 assert.deepEqual 会通过 —— 这是最典型的“空对比假通过”。
    if (a === undefined || b === undefined) {
        fail++;
        if (!quiet) console.log('  ❌ ' + name + '（一侧 undefined，不能算通过）');
        return;
    }
    try {
        assert.deepEqual(canon(a), canon(b));
        pass++;
        if (!quiet) console.log('  ✅ ' + name);
    } catch (e) {
        fail++;
        if (!quiet) {
            console.log('  ❌ ' + name);
            console.log(String(e.message || e).split('\n').slice(0, 8).join('\n'));
        }
    }
}

function expect(name, cond, detail) {
    if (cond) return;
    fail++;
    console.log('  ❌ ' + name + ' 断言为空/不符' + (detail ? '：' + detail : ''));
}

console.log('HHub:', HHUB);

// 1. 字幕
{
    const h = await loadHHub('static/js/social/preview/subtitle/subtitle_data.js');
    const o = await loadOurs('src/formats/subtitle.js');
    for (const f of ['sample.srt', 'sample.vtt', 'sample.ass', 'sample.lrc']) {
        const src = read('tests/fixtures/subtitle/' + f);
        await same('subtitle/' + f, h.parseSubtitle(src, f), o.parseSubtitle(src, f));
    }
}

// 2. ICS / VCF
{
    const h = await loadHHub('static/js/social/preview/calendar/calendar_data.js');
    const o = await loadOurs('src/formats/calendar.js');
    await same('calendar/sample.ics', h.parseIcs(read('tests/fixtures/calendar/sample.ics')), o.parseIcs(read('tests/fixtures/calendar/sample.ics')));
    await same('calendar/sample.vcf', h.parseVcf(read('tests/fixtures/calendar/sample.vcf')), o.parseVcf(read('tests/fixtures/calendar/sample.vcf')));
}

// 3. GeoJSON
{
    const h = await loadHHub('static/js/social/preview/geojson_data.js');
    const o = await loadOurs('src/formats/geojson.js');
    const obj = JSON.parse(read('tests/fixtures/geojson/sample.geojson'));
    const hf = h.extractFeatures(obj), of = o.extractFeatures(obj);
    await same('geojson/features', hf, of);
    await same('geojson/stats', h.geometryStats(hf), o.geometryStats(of));
    await same('geojson/bounds', h.computeBounds(hf), o.computeBounds(of));
}

// 4. MusicXML
{
    const h = await loadHHub('static/js/social/preview/musicxml/musicxml_data.js');
    const o = await loadOurs('src/formats/musicxml.js');
    const src = read('tests/fixtures/musicxml/sample.musicxml');
    await same('musicxml/sample', h.parseMusicXml(src), o.parseMusicXml(src));
}

// 5. Notebook
{
    const h = await loadHHub('static/js/social/preview/notebook/notebook_data.js');
    const o = await loadOurs('src/formats/notebook.js');
    const src = read('tests/fixtures/notebook/sample.ipynb');
    await same('notebook/sample', h.parseNotebook(src), o.parseNotebook(src));
}

// 6. FB2
{
    const h = await loadHHub('static/js/social/preview/fb2/fb2_data.js');
    const o = await loadOurs('src/formats/fb2.js');
    const src = read('tests/fixtures/fb2/full_demo.fb2');
    await same('fb2/full_demo', h.parseFb2(src), o.parseFb2(src));
}

// 7. OFD：用本库 readZip 取同一批 XML，再比解析
{
    const { readZip } = await loadOurs('src/formats/zip.js');
    const h = await loadHHub('static/js/social/preview/ofd/ofd_data.js');
    const o = await loadOurs('src/formats/ofd.js');
    const zip = await readZip(new Blob([readBin('tests/fixtures/ofd/capability.ofd')]));
    const ofdXml = await zip.text('OFD.xml');
    const docPath = h.parseOfdCatalog(ofdXml).docRoot;
    const docXml = await zip.text(docPath);
    await same('ofd/catalog', h.parseOfdCatalog(ofdXml), o.parseOfdCatalog(ofdXml));
    await same('ofd/document', h.parseOfdDocument(docXml), o.parseOfdDocument(docXml));
    const pageXml = await zip.text('Doc_0/Pages/Page_0/Content.xml');
    await same('ofd/page', h.parsePageInfo(pageXml), o.parsePageInfo(pageXml));
    const resXml = await zip.text('Doc_0/DocumentRes.xml');
    await same('ofd/resources', h.parseOfdResources(resXml), o.parseOfdResources(resXml));
}

// 8. MOBI：只比结构和标题（Uint8Array 归一为长度）
{
    const h = await loadHHub('static/js/social/preview/mobi/mobi_book.js');
    const o = await loadOurs('src/formats/mobi_book.js');
    for (const f of ['sample-huff.mobi', 'sample-huff-real.mobi', 'sample-combo.mobi', 'sample-kf8-minimal.azw3', 'sample-kf8-fixed.azw3', 'sample-azw3.azw3']) {
        const bytes = readBin('tests/fixtures/ebooks/' + f);
        const hb = h.buildMobiBook(bytes), ob = o.buildMobiBook(bytes);
        const pick = (b) => ({
            title: b.title, author: b.author, format: b.format,
            fixed: b.fixed, sections: b.sections.map(s => s.title),
            toc: (b.toc || []).map(t => t.text || t.title || ''),
        });
        await same('mobi/' + f, pick(hb), pick(ob));
    }
}

// 9. 字体 / ICNS
{
    const hf = await loadHHub('static/js/core/font_meta.js');
    const of = await loadOurs('src/formats/font.js');
    const ttf = new Uint8Array(readFileSync(path.join(HHUB, 'static/fonts/jetbrains-mono/JetBrainsMono-Regular.ttf')));
    await same('font/ttf', await hf.parseFont(ttf), await of.parseFont(ttf));

    const hi = await loadHHub('static/js/social/preview/raster/raster_data.js');
    const oi = await loadOurs('src/formats/icns.js');
    const icns = readBin('tests/fixtures/raster/sample.icns');
    const a = hi.parseIcns(icns), b = oi.parseIcns(icns);
    const slim = (x) => ({ images: x.images.map(i => ({ type: i.type, mime: i.mime, width: i.width, height: i.height })) });
    await same('icns/sample', slim(a), slim(b));
}

// 10. Sheet 模型
{
    const h = await loadHHub('static/js/social/preview/sheet/sheet_data.js');
    const o = await loadOurs('src/formats/sheet_data.js');
    const ws = {
        '!ref': 'A1:C2', A1: { v: 'a', w: 'a' }, C2: { v: 3 },
        '!merges': [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }],
        '!cols': [{ wch: 12 }], '!rows': [{ hpt: 24 }],
    };
    await same('sheet/model', h.buildSheetModel(ws), o.buildSheetModel(ws));
}

// 11. DB 纯函数 / PDF 计算
{
    const h = await loadHHub('static/js/social/preview/db/db_data.js');
    const o = await loadOurs('src/formats/db_data.js');
    await same('db/quote', h.quoteIdent('a"b'), o.quoteIdent('a"b'));
    await same('db/readonly', h.isReadOnlySql('SELECT 1'), o.isReadOnlySql('SELECT 1'));
    await same('db/cell', h.formatCell(new Uint8Array([1, 2])), o.formatCell(new Uint8Array([1, 2])));
    const hp = await loadHHub('static/js/social/preview/pdf/pdf_util.js');
    const op = await loadOurs('src/formats/pdf_util.js');
    await same('pdf/util', [hp.clampScale(9), hp.normalizePage(3, 9), hp.zoomPercent(1.25)],
        [op.clampScale(9), op.normalizePage(3, 9), op.zoomPercent(1.25)]);
}

// 12. FB2 无 id（真实样本的自动目录回归）
{
    const h = await loadHHub('static/js/social/preview/fb2/fb2_data.js');
    const o = await loadOurs('src/formats/fb2.js');
    const src = read('tests/fixtures/fb2/no_ids.fb2');
    const a = h.parseFb2(src), b = o.parseFb2(src);
    await same('fb2/no_ids', a, b);
    expect('fb2/no_ids 非空', a && Object.keys(a).length > 0 && JSON.stringify(a).length > 100,
        '解析结果长度 ' + JSON.stringify(a).length);
}

// 13. OFD 真实票据（TemplatePage 叠加）
{
    const { readZip } = await loadOurs('src/formats/zip.js');
    const h = await loadHHub('static/js/social/preview/ofd/ofd_data.js');
    const o = await loadOurs('src/formats/ofd.js');
    const zip = await readZip(new Blob([readBin('tests/fixtures/ofd/template-invoice.ofd')]));
    const ofdXml = await zip.text('OFD.xml');
    const hc = h.parseOfdCatalog(ofdXml), oc = o.parseOfdCatalog(ofdXml);
    await same('ofd/template/catalog', hc, oc);
    const docXml = await zip.text(hc.docRoot);
    await same('ofd/template/document', h.parseOfdDocument(docXml), o.parseOfdDocument(docXml));
    const resXml = await zip.text('Doc_0/DocumentRes.xml');
    await same('ofd/template/resources', h.parseOfdResources(resXml), o.parseOfdResources(resXml));
    const pageXml = await zip.text('Doc_0/Pages/Page_0/Content.xml');
    const hp = h.parsePageInfo(pageXml, { w: 1, h: 1 }), op = o.parsePageInfo(pageXml, { w: 1, h: 1 });
    await same('ofd/template/page', hp, op);
    expect('ofd/template 页非空', hp && (hp.objects || []).length > 0,
        JSON.stringify(hp).slice(0, 160));
}

// 14. 日历 VTODO（不能只测 VEVENT）
{
    const h = await loadHHub('static/js/social/preview/calendar/calendar_data.js');
    const o = await loadOurs('src/formats/calendar.js');
    const src = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HHub//e2e//CN',
        'BEGIN:VTODO', 'UID:todo-1', 'SUMMARY:写 parity', 'STATUS:NEEDS-ACTION',
        'DUE:20261206T180000Z', 'END:VTODO', 'END:VCALENDAR',
    ].join('\r\n');
    const a = h.parseIcs(src), b = o.parseIcs(src);
    await same('calendar/vtodo', a, b);
    expect('calendar/vtodo 非空', JSON.stringify(a).length > 20, JSON.stringify(a).slice(0, 120));
}

// 15. 字幕覆盖标签/ASS 样式（literal，不依赖夹具）
{
    const h = await loadHHub('static/js/social/preview/subtitle/subtitle_data.js');
    const o = await loadOurs('src/formats/subtitle.js');
    const src = [
        '[Script Info]', 'ScriptType: v4.00+', '',
        '[V4+ Styles]',
        'Format: Name, Fontname, Fontsize, PrimaryColour',
        'Style: Default,Arial,20,&H00FFFFFF', '',
        '[Events]',
        'Format: Layer, Start, End, Style, Text',
        'Dialogue: 0,0:00:01.00,0:00:03.00,Default,{\\b1}加粗{\\b0}\\N第二行',
    ].join('\r\n');
    const a = h.parseSubtitle(src, 'edge.ass'), b = o.parseSubtitle(src, 'edge.ass');
    await same('subtitle/ass-edge', a, b);
    expect('subtitle/ass-edge 非空', Array.isArray(a) ? a.length > 0 : JSON.stringify(a).length > 20,
        JSON.stringify(a).slice(0, 120));
}

// 16. 字体：OTF 与 TTF 走同一套元数据
{
    const h = await loadHHub('static/js/core/font_meta.js');
    const o = await loadOurs('src/formats/font.js');
    const otf = new Uint8Array(readFileSync(path.join(HHUB, 'static/fonts/chill-round-gothic/ChillRoundGothic_Regular.otf')));
    const a = await h.parseFont(otf), b = await o.parseFont(otf);
    await same('font/otf', a, b);
    expect('font/otf family 非空', a && a.family, JSON.stringify(a).slice(0, 120));
}

// 17. PDF 边界值
{
    const h = await loadHHub('static/js/social/preview/pdf/pdf_util.js');
    const o = await loadOurs('src/formats/pdf_util.js');
    const cases = [
        [0.01, 'clamp-low'], [99, 'clamp-high'], [1, 'clamp-1'],
        [0, 0, 'page-zero'], [-1, 5, 'page-neg'], [99, 9, 'page-high'], [1.4, 3, 'page-float'],
    ];
    const got = cases.map(c => {
        if (c.length === 3) return [h.normalizePage(c[0], c[1]), o.normalizePage(c[0], c[1])];
        return [h.clampScale(c[0]), o.clampScale(c[0])];
    });
    await same('pdf/edges', got.map(x => x[0]), got.map(x => x[1]));
    await same('pdf/zoom-edges', [h.zoomPercent(0.3333), h.zoomPercent(2.0)], [o.zoomPercent(0.3333), o.zoomPercent(2.0)]);
}

// 18. Sheet：合并/列宽/行高/显示值
{
    const h = await loadHHub('static/js/social/preview/sheet/sheet_data.js');
    const o = await loadOurs('src/formats/sheet_data.js');
    const ws = {
        '!ref': 'A1:B3',
        A1: { v: 1, w: '1.00' }, B1: { v: 'x', w: 'X' },
        A2: { v: 1.23456, w: '1.23' }, B2: { f: 'SUM(A1:A2)', v: 2.23456 },
        '!merges': [{ s: { r: 0, c: 0 }, e: { r: 0, c: 0 } }],
        '!cols': [{ wch: 10 }], '!rows': [{ hpt: 20 }],
    };
    const a = h.buildSheetModel(ws), b = o.buildSheetModel(ws);
    await same('sheet/edges', a, b);
    expect('sheet/edges 非空', a && a.cells && Object.keys(a.cells).length >= 4, JSON.stringify(a).slice(0, 160));
}

// 19. DB：只读判定/标识符/单元格
{
    const h = await loadHHub('static/js/social/preview/db/db_data.js');
    const o = await loadOurs('src/formats/db_data.js');
    const sqls = ['SELECT 1', 'WITH x AS (SELECT 1) SELECT * FROM x',
        'PRAGMA table_info(t)', 'EXPLAIN SELECT 1', 'DROP TABLE t', '-- comment\nSELECT 1'];
    await same('db/sql-more', sqls.map(s => h.isReadOnlySql(s)), sqls.map(s => o.isReadOnlySql(s)));
    await same('db/ident-more', [h.quoteIdent('a"b'), h.quoteIdent('x')], [o.quoteIdent('a"b'), o.quoteIdent('x')]);
    await same('db/cell-more', [h.formatCell(null), h.formatCell(3), h.formatCell('x')],
        [o.formatCell(null), o.formatCell(3), o.formatCell('x')]);
}

// 20. WebArchive：binary/XML plist 的资源模型
{
    const h = await loadHHub('static/js/social/preview/webarchive/webarchive_data.js');
    const o = await loadOurs('src/formats/webarchive.js');
    const pick = (a) => ({
        kind: a.kind, format: a.format,
        main: { url: a.main.url, mimeType: a.main.mimeType, encoding: a.main.encoding, size: a.main.size, text: a.main.text },
        subs: a.subresources.map(r => ({ url: r.url, mimeType: r.mimeType, encoding: r.encoding, size: r.size })),
        frames: a.subframeArchives.map(f => f.main ? { url: f.main.url, size: f.main.size } : { error: f.error }),
    });
    for (const f of ['sample.webarchive', 'sample-xml.webarchive']) {
        const bytes = readBin('tests/fixtures/webarchive/' + f);
        const a = h.parseWebArchive(bytes), b = o.parseWebArchive(bytes);
        await same('webarchive/' + f, pick(a), pick(b));
        expect('webarchive/' + f + ' 主 HTML 非空', a.main.text.includes('WebArchive 测试') && b.main.text.includes('WebArchive 测试'),
            'HHub=' + a.main.text.length + ' / lib=' + b.main.text.length);
        expect('webarchive/' + f + ' PNG 字节', a.subresources[1].data[0] === 0x89 && b.subresources[1].data[0] === 0x89);
    }
}

// 21. harness 自检：mismatch 必须被计为失败（防止 comparator 被改成恒真）
{
    const savedPass = pass, savedFail = fail;
    await same('self-check/必须失败', { a: 1 }, { a: 2 }, { quiet: true });
    const mismatchDetected = fail === savedFail + 1;
    await same('self-check/undefined', undefined, undefined, { quiet: true });
    const undefinedDetected = fail === savedFail + 2;
    pass = savedPass; fail = savedFail;
    if (!mismatchDetected || !undefinedDetected) {
        console.error('❌ parity harness 自检失败（mismatch=' + mismatchDetected + ', undefined=' + undefinedDetected + '）');
        process.exit(1);
    }
}

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
