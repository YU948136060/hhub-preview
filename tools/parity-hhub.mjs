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
    console.log('⚠️ 跳过：没有找到 HHub（设 HHUB_ROOT 指向 HHub 根目录）');
    process.exit(0);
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
async function same(name, a, b) {
    try {
        assert.deepEqual(canon(a), canon(b));
        pass++;
        console.log('  ✅ ' + name);
    } catch (e) {
        fail++;
        console.log('  ❌ ' + name);
        console.log(String(e.message || e).split('\n').slice(0, 8).join('\n'));
    }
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
    for (const f of ['sample-huff.mobi', 'sample-kf8-minimal.azw3', 'sample-kf8-fixed.azw3']) {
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

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
