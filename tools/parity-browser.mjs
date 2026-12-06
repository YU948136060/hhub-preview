// tools/parity-browser.mjs — HHub ↔ hhub-preview 的**浏览器层** parity
//
// 纯解析器 parity 在 tools/parity-hhub.mjs；这里验证“同一夹具在真浏览器里
// 渲染出的事实一致”（章节数/页数/网格三角形/文字层），不是逐像素比 DOM。
//
// 前置：HHUB_ROOT 指向 HHub；本机有 Chrome（HHUB_ROOT/tools/browser/driver.mjs）。
// 跑法：HHUB_ROOT=/path/to/HHub npm run parity:browser
//
// 防假通过：
//   · 任一侧选择器不存在/结果为空 → 失败；
//   · 两侧数字必须相等且 > 0；
//   · 没有浏览器时 exit 3（明确 skip），不伪装成通过。
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, rmSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const REPO = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const HHUB = process.env.HHUB_ROOT || path.resolve(REPO, '..');
const HHUB_PORT = Number(process.env.PARITY_HHUB_PORT || 9410);
const PREVIEW_PORT = Number(process.env.PARITY_PREVIEW_PORT || 9411);
const HHUB_BASE = `http://127.0.0.1:${HHUB_PORT}`;
const PREVIEW_BASE = `http://127.0.0.1:${PREVIEW_PORT}`;

if (!existsSync(path.join(HHUB, 'static/js/social/file_preview.js'))) {
    console.error('❌ 找不到 HHub（HHUB_ROOT=' + HHUB + '）');
    process.exit(2);
}

const { launch, findChrome } = await import(pathToFileURL(path.join(HHUB, 'tools/browser/driver.mjs')).href);
if (!findChrome(HHUB)) {
    console.log('⚠️ 没装浏览器，浏览器层 parity 跳过（exit 3，不算通过）');
    process.exit(3);
}

const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.avif': 'image/avif', '.pdf': 'application/pdf',
    '.epub': 'application/epub+zip', '.mobi': 'application/octet-stream',
    '.azw3': 'application/octet-stream', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
    '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
    '.bin': 'application/octet-stream', '.zip': 'application/zip',
};

function pkgList(file) {
    const out = execFileSync('7z', ['l', '-slt', file], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    const entries = [];
    let cur = {};
    for (const line of out.split('\n')) {
        if (!line.trim()) {
            if (cur.Path && (cur.Size !== undefined || cur.Folder === '+')) entries.push(cur);
            cur = {};
            continue;
        }
        const m = /^([A-Za-z ]+?) = (.*)$/.exec(line);
        if (m) cur[m[1].replace(/\s+/g, '')] = m[2];
    }
    if (cur.Path && (cur.Size !== undefined || cur.Folder === '+')) entries.push(cur);
    return entries
        .filter(e => e.Path !== file)
        .map(e => ({ path: e.Path, dir: e.Folder === '+' || /\/$/.test(e.Path), size: Number(e.Size) || 0 }));
}

function pkgExtract(file, entry) {
    try {
        return execFileSync('7z', ['x', '-so', file, entry], { maxBuffer: 100 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (e) {
        // RAR5：本机 7z 可能只列不解，回退 rarlab 的 rar
        return execFileSync('rar', ['p', '-inul', file, entry], { maxBuffer: 100 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    }
}

function staticServer(root, port, opts) {
    opts = opts || {};
    return new Promise((resolve, reject) => {
        const srv = createServer((req, res) => {
            const parsed = new URL(req.url || '/', 'http://127.0.0.1');
            let rel;
            try { rel = decodeURIComponent(parsed.pathname); } catch { rel = '/'; }

            if (opts.pkgDir && parsed.pathname === '/__pkg/list') {
                const arc = path.basename(parsed.searchParams.get('arc') || '');
                if (!/^[A-Za-z0-9._-]+$/.test(arc)) { res.writeHead(400); res.end('bad arc'); return; }
                const file = path.join(opts.pkgDir, arc);
                if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
                try {
                    const data = JSON.stringify(pkgList(file));
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(data);
                } catch (e) {
                    res.writeHead(500); res.end('list failed: ' + e.message);
                }
                return;
            }
            if (opts.pkgDir && parsed.pathname === '/__pkg/extract') {
                const arc = path.basename(parsed.searchParams.get('arc') || '');
                const entry = parsed.searchParams.get('path') || '';
                if (!/^[A-Za-z0-9._-]+$/.test(arc) || !entry) { res.writeHead(400); res.end('bad args'); return; }
                const file = path.join(opts.pkgDir, arc);
                if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
                try {
                    const data = pkgExtract(file, entry);
                    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
                    res.end(data);
                } catch (e) {
                    res.writeHead(500); res.end('extract failed: ' + e.message);
                }
                return;
            }
            if (rel === '/') rel = '/index.html';
            const target = path.normalize(path.join(root, rel));
            if (!(target === root || target.startsWith(root + path.sep))) {
                res.writeHead(403); res.end('forbidden'); return;
            }
            let file = target;
            try {
                if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
                if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
            } catch { /* fallthrough */ }
            try {
                const data = readFileSync(file);
                res.writeHead(200, {
                    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
                    'Cache-Control': 'no-store',
                });
                res.end(data);
            } catch {
                res.writeHead(404); res.end('not found');
            }
        });
        srv.on('error', reject);
        srv.listen(port, '127.0.0.1', () => resolve(srv));
    });
}

// HHub 的静态宿主页：只加载生产 file_preview.js，不 boot 整个聊天页。
// 预览器在聊天页就是这么用的；静态页避免依赖 PG/Redis。
const HOST_PAGE = path.join(HHUB, '.review_tmp', 'parity-hhub.html');
mkdirSync(path.dirname(HOST_PAGE), { recursive: true });
writeFileSync(HOST_PAGE, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<link rel="stylesheet" href="/static/css/base.css">
<link rel="stylesheet" href="/static/css/social.css">
<link rel="stylesheet" href="/static/css/ds-icons.css">
<link rel="stylesheet" href="/static/css/pages/js-ui.css">
<link rel="stylesheet" href="/static/css/pages/preview/preview_players.css">
</head><body><div id="parityHost" style="padding:16px"></div>
<script type="module">
window.__err = [];
window.addEventListener('error', e => window.__err.push(String(e.message)));
window.addEventListener('unhandledrejection', e => window.__err.push('unhandled: ' + (e.reason && e.reason.message || e.reason)));
try {
  await import('/static/js/social/file_preview.js');
  await import('/static/js/social/preview/ebook.js');
  await import('/static/js/social/preview/pdf/pdf.js');
  await import('/static/js/social/preview/model3d/model3d.js');
  await import('/static/js/social/preview/model3d/model_package.js');
  await import('/static/js/social/preview/mhtml/mhtml.js');
  await import('/static/js/social/preview/webarchive/webarchive.js');
  window.__ready = true;
} catch (e) {
  window.__err.push(String(e && e.stack || e));
}
</script></body></html>`, 'utf8');

// hhub-preview demo 只接受同源 ?url=；PDF 夹具复制到本仓库临时目录。
const PDF_DST = path.join(REPO, '.parity-fixtures', 'sample.pdf');
mkdirSync(path.dirname(PDF_DST), { recursive: true });
copyFileSync(path.join(HHUB, 'tests/fixtures/pdf/sample-pdf.bin'), PDF_DST);
copyFileSync(path.join(HHUB, 'tests/fixtures/pdf/forms-annotations.bin'),
    path.join(REPO, '.parity-fixtures', 'forms-annotations.pdf'));

// hhub-preview 侧整包入口：宿主明确知道这是 3D 整包，用 opts.kind 覆盖 .zip 的 archive 分类。
// ZIP 直接读；7z/RAR 走宿主 archive adapter（本工具用 /__pkg/* 调系统 7z/rar）。
const PKG_HTML = path.join(REPO, '.parity-fixtures', 'package.html');
writeFileSync(PKG_HTML, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<link rel="stylesheet" href="/src/hhub-preview.css">
<style>#viewer{width:720px;height:480px}</style></head><body><div id="viewer"></div>
<script type="module">
window.__err = [];
try {
  const { mount } = await import('/src/index.js');
  const url = new URLSearchParams(location.search).get('url');
  const blob = await fetch(url).then(r => { if (!r.ok) throw new Error('fetch ' + r.status); return r.blob(); });
  await mount(document.getElementById('viewer'), { name: url.split('/').pop(), size: blob.size, blob }, { kind: 'model_package' });
  window.__ready = true;
} catch (e) {
  window.__err.push(String(e && e.stack || e));
}
</script></body></html>`, 'utf8');

const ARCHIVE_HTML = path.join(REPO, '.parity-fixtures', 'package-archive.html');
writeFileSync(ARCHIVE_HTML, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<link rel="stylesheet" href="/src/hhub-preview.css">
<style>#viewer{width:720px;height:480px}</style></head><body><div id="viewer"></div>
<script type="module">
window.__err = [];
try {
  const { mount } = await import('/src/index.js');
  const arc = new URLSearchParams(location.search).get('arc');
  const blob = await fetch('/.parity-fixtures/' + arc).then(r => { if (!r.ok) throw new Error('fetch ' + r.status); return r.blob(); });
  const archive = {
    list: async () => {
      const r = await fetch('/__pkg/list?arc=' + encodeURIComponent(arc));
      if (!r.ok) throw new Error('list ' + r.status);
      return r.json();
    },
    extract: async (_rec, p) => {
      const r = await fetch('/__pkg/extract?arc=' + encodeURIComponent(arc) + '&path=' + encodeURIComponent(p));
      if (!r.ok) throw new Error('extract ' + r.status);
      return r.blob();
    },
  };
  await mount(document.getElementById('viewer'), { name: arc, size: blob.size, blob }, { kind: 'model_package', archive });
  window.__ready = true;
} catch (e) {
  window.__err.push(String(e && e.stack || e));
}
</script></body></html>`, 'utf8');

for (const f of ['package-gltf.7z', 'package-gltf.rar']) {
    copyFileSync(path.join(HHUB, 'tests/fixtures/model3d', f), path.join(REPO, '.parity-fixtures', f));
}
copyFileSync(path.join(HHUB, 'tests/fixtures/ebooks/sample-kf8-spread.azw3'),
    path.join(REPO, '.parity-fixtures', 'sample-kf8-spread.azw3'));
copyFileSync(path.join(HHUB, 'tests/fixtures/ebooks/sample-huff.mobi'),
    path.join(REPO, '.parity-fixtures', 'sample-huff.mobi'));
copyFileSync(path.join(HHUB, 'tests/fixtures/mhtml/sample.mhtml'),
    path.join(REPO, '.parity-fixtures', 'sample.mhtml'));
copyFileSync(path.join(HHUB, 'tests/fixtures/webarchive/sample.webarchive'),
    path.join(REPO, '.parity-fixtures', 'sample.webarchive'));
copyFileSync(path.join(HHUB, 'tests/fixtures/webarchive/sample-xml.webarchive'),
    path.join(REPO, '.parity-fixtures', 'sample-xml.webarchive'));

const MOBI_HTML = path.join(REPO, '.parity-fixtures', 'mobi.html');
writeFileSync(MOBI_HTML, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<link rel="stylesheet" href="/src/hhub-preview.css">
<style>#viewer{width:820px;height:640px}</style></head><body><div id="viewer"></div>
<script type="module">
window.__err = [];
try {
  const { mount } = await import('/src/index.js');
  const url = new URLSearchParams(location.search).get('url');
  const blob = await fetch(url).then(r => { if (!r.ok) throw new Error('fetch ' + r.status); return r.blob(); });
  const rec = { name: url.split('/').pop(), size: blob.size, blob };
  const viewer = document.getElementById('viewer');
  window.__mobi = { rec, remount: () => mount(viewer, rec) };
  await mount(viewer, rec);
  window.__ready = true;
} catch (e) {
  window.__err.push(String(e && e.stack || e));
}
</script></body></html>`, 'utf8');

let hhubSrv, previewSrv, page;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅ ' + m); } else { fail++; console.log('  ❌ ' + m); } };

function cleanup() {
    try { page?.close(); } catch {}
    try { hhubSrv?.close(); } catch {}
    try { previewSrv?.close(); } catch {}
    try { rmSync(HOST_PAGE, { force: true }); } catch {}
    try { rmSync(path.join(REPO, '.parity-fixtures'), { recursive: true, force: true }); } catch {}
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });
process.on('uncaughtException', async (e) => {
    console.error('❌ parity-browser 异常：' + (e && e.stack || e));
    try { await page?.close(); } catch {}
    page = null;
    try { hhubSrv?.close(); } catch {}
    try { previewSrv?.close(); } catch {}
    try { rmSync(HOST_PAGE, { force: true }); } catch {}
    try { rmSync(path.join(REPO, '.parity-fixtures'), { recursive: true, force: true }); } catch {}
    process.exit(1);
});

hhubSrv = await staticServer(HHUB, HHUB_PORT);
previewSrv = await staticServer(REPO, PREVIEW_PORT, { pkgDir: path.join(REPO, '.parity-fixtures') });

page = await launch({ root: HHUB, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
await page.init();

// ── 夹具与选择器 ────────────────────────────────────────────────────────
const CASES = [
    {
        id: 'epub', name: 'full-capability.epub',
        hhubFile: 'tests/fixtures/ebooks/full-capability.epub',
        previewUrl: '/test/fixtures/ebooks/full-capability.epub',
        hhubWait: "document.querySelector('.fp-ebook-title') && /\\d+\\s*\\/\\s*\\d+/.test((document.querySelector('.fp-ebook-pos')||{}).textContent||'') && ((document.querySelector('.fp-ebook-frame')||{}).srcdoc||'').length > 100",
        previewWait: "document.querySelector('#viewer .hpv-epub-title') && ((document.querySelector('#viewer .hpv-epub-frame')||{}).srcdoc||'').length > 100",
        kind: 'epub',
    },
    {
        id: 'epub-fixed', name: 'full-capability.epub',
        hhubFile: 'tests/fixtures/ebooks/full-capability.epub',
        previewUrl: '/test/fixtures/ebooks/full-capability.epub',
        hhubWait: "document.querySelector('.fp-ebook-frame')",
        previewWait: "document.querySelector('#viewer .hpv-epub-frame')",
        kind: 'epub-fixed',
    },
    {
        id: 'epub-media', name: 'full-capability.epub',
        hhubFile: 'tests/fixtures/ebooks/full-capability.epub',
        previewUrl: '/test/fixtures/ebooks/full-capability.epub',
        hhubWait: "document.querySelector('.fp-ebook-frame') && /\\/\\s*\\d+/.test((document.querySelector('.fp-ebook-pos')||{}).textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-epub-title') && /\\/\\s*\\d+/.test((document.querySelector('#viewer .hpv-epub-pos')||{}).textContent||'')",
        kind: 'epub-media',
    },
    {
        id: 'mhtml', name: 'sample.mhtml',
        hhubFile: 'tests/fixtures/mhtml/sample.mhtml',
        previewUrl: '/.parity-fixtures/sample.mhtml',
        hhubWait: "(() => { const f = document.querySelector('.fp-mhtml-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('MHTML 测试') >= 0); })()",
        previewWait: "(() => { const f = document.querySelector('#viewer .hpv-mhtml-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('MHTML 测试') >= 0); })()",
        kind: 'mhtml',
    },
    {
        id: 'webarchive', name: 'sample.webarchive',
        hhubFile: 'tests/fixtures/webarchive/sample.webarchive',
        previewUrl: '/.parity-fixtures/sample.webarchive',
        hhubWait: "(() => { const f = document.querySelector('.fp-webarchive-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('WebArchive 测试') >= 0 && d.querySelector('.hero')); })()",
        previewWait: "(() => { const f = document.querySelector('#viewer .hpv-webarchive-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('WebArchive 测试') >= 0 && d.querySelector('.hero')); })()",
        kind: 'webarchive',
    },
    {
        id: 'webarchive-xml', name: 'sample-xml.webarchive',
        hhubFile: 'tests/fixtures/webarchive/sample-xml.webarchive',
        previewUrl: '/.parity-fixtures/sample-xml.webarchive',
        hhubWait: "(() => { const f = document.querySelector('.fp-webarchive-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('WebArchive 测试') >= 0 && d.querySelector('.hero')); })()",
        previewWait: "(() => { const f = document.querySelector('#viewer .hpv-webarchive-frame'); const d = f && f.contentDocument; return !!(d && d.body && d.body.innerText.indexOf('WebArchive 测试') >= 0 && d.querySelector('.hero')); })()",
        kind: 'webarchive',
    },
    {
        id: 'pdf', name: 'sample.pdf',
        hhubFile: 'tests/fixtures/pdf/sample-pdf.bin',
        previewUrl: '/.parity-fixtures/sample.pdf',
        hhubWait: "document.querySelector('.fp-pdf-canvas') && /\\d+/.test((document.querySelector('.fp-pdf-total')||{}).textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-pdf-canvas') && /\\d+/.test((document.querySelector('#viewer .hpv-pdf-total')||{}).textContent||'')",
        kind: 'pdf',
    },
    {
        id: 'pdf-annotations', name: 'forms-annotations.pdf',
        hhubFile: 'tests/fixtures/pdf/forms-annotations.bin',
        previewUrl: '/.parity-fixtures/forms-annotations.pdf',
        hhubWait: "document.querySelector('.fp-pdf-canvas') && /\\d+/.test((document.querySelector('.fp-pdf-total')||{}).textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-pdf-canvas') && /\\d+/.test((document.querySelector('#viewer .hpv-pdf-total')||{}).textContent||'')",
        kind: 'pdf-annotations',
    },
    {
        id: 'mobi', name: 'sample-huff.mobi',
        hhubFile: 'tests/fixtures/ebooks/sample-huff.mobi',
        previewUrl: '/test/fixtures/ebooks/sample-huff.mobi',
        hhubWait: "document.querySelector('.fp-ebook-title') && /\\d+\\s*\\/\\s*\\d+/.test((document.querySelector('.fp-ebook-pos')||{}).textContent||'') && ((document.querySelector('.fp-ebook-frame')||{}).srcdoc||'').length > 100",
        previewWait: "document.querySelector('#viewer .hpv-mobi-title') && ((document.querySelector('#viewer .hpv-mobi-frame')||{}).srcdoc||'').length > 100",
        kind: 'mobi',
    },
    {
        id: 'model3d', name: 'sample.glb',
        hhubFile: 'tests/fixtures/model3d/sample.glb',
        previewUrl: '/test/fixtures/model3d/sample.glb',
        hhubWait: "document.querySelector('.fp-model3d-stats') && !/正在解析/.test(document.querySelector('.fp-model3d-stats').textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        kind: '3d',
    },
    {
        id: 'ply', name: 'cube.ply',
        hhubFile: 'tests/fixtures/model3d/cube.ply',
        previewUrl: '/test/fixtures/model3d/cube.ply',
        hhubWait: "document.querySelector('.fp-model3d-stats') && !/正在解析/.test(document.querySelector('.fp-model3d-stats').textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        kind: '3d',
    },
    {
        id: 'fbx', name: 'cube.fbx',
        hhubFile: 'tests/fixtures/model3d/cube.fbx',
        previewUrl: '/test/fixtures/model3d/cube.fbx',
        hhubWait: "document.querySelector('.fp-model3d-stats') && !/正在解析/.test(document.querySelector('.fp-model3d-stats').textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        kind: '3d',
    },
    {
        id: '3mf', name: 'sample.3mf',
        hhubFile: 'tests/fixtures/model3d/sample.3mf',
        previewUrl: '/test/fixtures/model3d/sample.3mf',
        hhubWait: "document.querySelector('.fp-model3d-stats') && !/正在解析/.test(document.querySelector('.fp-model3d-stats').textContent||'')",
        previewWait: "document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        kind: '3d',
    },
];

function totalOf(pos) {
    const m = /(\d+)\s*\/\s*(\d+)/.exec(String(pos || ''));
    return m ? Number(m[2]) : 0;
}
function pdfTotal(s) {
    const m = /(\d+)/.exec(String(s || ''));
    return m ? Number(m[1]) : 0;
}
function meshOf(s) {
    const m = /(\d+)\s*网格/.exec(String(s || ''));
    return m ? Number(m[1]) : 0;
}
function triOf(s) {
    const m = /(\d+)\s*三角形/.exec(String(s || ''));
    return m ? Number(m[1]) : 0;
}

console.log('══ 浏览器层 parity（HHub ' + HHUB_BASE + ' ↔ hhub-preview ' + PREVIEW_BASE + '）══');
await page.goto(`${HHUB_BASE}/.review_tmp/parity-hhub.html`);
await page.waitFor('window.__ready === true || (window.__err || []).length > 0', { timeout: 20000, what: 'HHub 预览入口' });
const bootErr = await page.eval('return window.__err || [];');
if (bootErr.length) {
    console.error('❌ HHub 静态宿主加载失败：' + bootErr.slice(0, 2).join(' | '));
    process.exit(1);
}
ok(true, 'HHub 生产 file_preview.js 在静态宿主加载');

for (const c of CASES) {
    console.log('\n── ' + c.id + '（' + c.name + '）──');
    const buf = readFileSync(path.join(HHUB, c.hhubFile));
    const b64 = buf.toString('base64');

    // 每个 case 都回到 HHub 静态宿主（上一轮最后停在 hhub-preview demo）
    await page.goto(`${HHUB_BASE}/.review_tmp/parity-hhub.html`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'HHub 静态宿主' });

    // HHub：构造和真实文件消息一样的 rec，走 HHubPreview.open
    await page.eval(`
        try { window.HHubPreview.close(); } catch (e) {}
        const bin = atob(${JSON.stringify(b64)});
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        window.HHubPreview.open({ name: ${JSON.stringify(c.name)}, size: arr.length, blob: new Blob([arr]) });
        return true;
    `);
    await page.waitFor(c.hhubWait, { timeout: 30000, what: 'HHub ' + c.id });
    if (c.kind === 'epub-fixed') {
        await page.eval(`
            const next = Array.from(document.querySelectorAll('.fp-ebook-bar .fp-ebook-btn')).find(b => b.textContent.trim() === '下一章');
            next.click();
            await new Promise(r => setTimeout(r, 350));
            next.click();
            return true;
        `);
        await page.waitFor("(() => { const f = document.querySelector('.fp-ebook-frame'); const d = f && f.contentDocument; return !!(d && d.querySelector('.fixed-page') && /3\\s*\\/\\s*4/.test((document.querySelector('.fp-ebook-pos')||{}).textContent||'')); })()",
            { timeout: 30000, what: 'HHub EPUB 固定布局第 3 章' });
    }
    if (c.kind === 'pdf-annotations') {
        await page.eval(`
            const b = Array.from(document.querySelectorAll('.fp-pdf-bar .fp-btn')).find(x => x.textContent.trim() === '下一页');
            if (b) b.click();
            return !!b;
        `);
        await page.waitFor("document.querySelector('.fp-pdf-annotations section')", { timeout: 30000, what: 'HHub PDF 注释层（第 2 页）' });
    }
    if (c.kind === 'epub-media') {
        await page.eval(`
            const next = Array.from(document.querySelectorAll('.fp-ebook-bar .fp-ebook-btn')).find(b => b.textContent.trim() === '下一章');
            for (let i = 0; i < 3; i++) { next.click(); await new Promise(r => setTimeout(r, 350)); }
            return true;
        `);
        await page.waitFor("document.querySelector('.fp-ebook-frame') && document.querySelector('.fp-ebook-frame').dataset.moPairs === '3'",
            { timeout: 30000, what: 'HHub EPUB 媒体叠加（第 4 章）' });
    }
    const hm = await page.eval(`
        const q = s => document.querySelector(s);
        const txt = s => (q(s) ? q(s).textContent : '').trim();
        const ifr = q('.fp-ebook-frame') || q('iframe');
        const cv = q('.fp-pdf-canvas') || q('.fp-model3d-canvas') || q('canvas');
        return {
            title: txt('.fp-ebook-title') || txt('.fp-model3d-title'),
            pos: txt('.fp-ebook-pos'),
            total: txt('.fp-pdf-total'),
            pdfText: q('.fp-pdf-text') ? (q('.fp-pdf-text').innerText || '').length : 0,
            annot: document.querySelectorAll('.fp-pdf-annotations section').length,
            forms: document.querySelectorAll('.fp-pdf-annotations input, .fp-pdf-annotations textarea, .fp-pdf-annotations select, .fp-pdf-annotations button').length,
            stats: txt('.fp-model3d-stats'),
            srcdoc: ifr ? (ifr.srcdoc || '').length : 0,
            canvas: cv ? { w: cv.width, h: cv.height } : null,
            moHidden: !q('.fp-ebook-mo-btn') || !!q('.fp-ebook-mo-btn').hidden,
            moText: txt('.fp-ebook-mo-btn'),
            audio: (q('.fp-ebook-audio') || {}).src || '',
            pairs: ifr && ifr.dataset ? ifr.dataset.moPairs : '',
            active: ifr && ifr.contentDocument ? ifr.contentDocument.querySelectorAll('.epub-mo-active').length : 0,
            mhtmlText: (() => { const f = q('.fp-mhtml-frame'); const d = f ? f.contentDocument : null; return d && d.body ? d.body.innerText.slice(0, 300) : ''; })(),
            mhtmlScripts: (() => { const f = q('.fp-mhtml-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('script').length : -1; })(),
            mhtmlImg: (() => { const f = q('.fp-mhtml-frame'); const d = f ? f.contentDocument : null; const i = d && d.querySelector('img'); return i ? i.src.slice(0, 20) : ''; })(),
            waText: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; return d && d.body ? d.body.innerText.slice(0, 300) : ''; })(),
            waScripts: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('script').length : -1; })(),
            waImgs: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? Array.from(d.querySelectorAll('img')).map(i => i.src.slice(0, 22)) : []; })(),
            waHero: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('.hero'); return e ? (d.defaultView.getComputedStyle(e).color || '') : ''; })(),
            waBg: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('#wa-bg'); return e ? (d.defaultView.getComputedStyle(e).backgroundImage || '') : ''; })(),
            waRemoteBg: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('#wa-remote-bg'); return e ? (d.defaultView.getComputedStyle(e).backgroundImage || '') : ''; })(),
            waBadHref: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; const a = d && d.querySelector('#wa-bad'); return a ? a.hasAttribute('href') : null; })(),
            waIframes: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('iframe').length : -1; })(),
            waSubframe: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; const nf = d && d.querySelector('iframe.wa-frame'); const nd = nf && nf.contentDocument; return nd && nd.body ? nd.body.innerText.slice(0, 200) : ''; })(),
            waPwned: (() => { const f = q('.fp-webarchive-frame'); const d = f ? f.contentDocument : null; return d && d.defaultView ? d.defaultView.__pwned : -1; })(),
            waMeta: txt('.fp-webarchive-meta'),
            epubFixed: (() => {
                const f = q('.fp-ebook-frame'); const d = f ? f.contentDocument : null;
                const page = d && d.querySelector('.fixed-page');
                return {
                    pos: txt('.fp-ebook-pos'), pageW: page ? page.offsetWidth : 0,
                    pageH: page ? page.offsetHeight : 0,
                    frameW: f ? f.style.width : '', frameH: f ? f.style.height : '',
                    transform: f ? f.style.transform : '', fixedClass: f ? f.classList.contains('is-fixed') : false,
                    foot: txt('.fp-foot'),
                };
            })(),
        };
    `);

    let hhubActive = 0;
    if (c.kind === 'epub-media') {
        hhubActive = await page.eval(`
            document.querySelector('.fp-ebook-mo-btn').click();
            await new Promise(r => setTimeout(r, 900));
            const f = document.querySelector('.fp-ebook-frame');
            const d = f ? f.contentDocument : null;
            return d ? d.querySelectorAll('.epub-mo-active').length : 0;
        `);
    }

    // hhub-preview：直接走公开 demo 的 ?url= 入口
    await page.goto(`${PREVIEW_BASE}/demo/?url=${encodeURIComponent(c.previewUrl)}`);
    await page.waitFor(c.previewWait, { timeout: 30000, what: 'hhub-preview ' + c.id });
    if (c.kind === 'epub-fixed') {
        await page.eval(`
            const sel = document.querySelector('#viewer .hpv-epub-select');
            sel.value = '2';
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        `);
        await page.waitFor("(() => { const f = document.querySelector('#viewer .hpv-epub-frame'); const d = f && f.contentDocument; return !!(d && d.querySelector('.fixed-page') && /3\\s*\\/\\s*4/.test((document.querySelector('#viewer .hpv-epub-pos')||{}).textContent||'')); })()",
            { timeout: 30000, what: 'hhub-preview EPUB 固定布局第 3 章' });
    }
    if (c.kind === 'epub-media') {
        await page.eval(`
            const sel = document.querySelector('#viewer .hpv-epub-select');
            sel.value = '3';
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        `);
        await page.waitFor("document.querySelector('#viewer .hpv-epub-frame') && document.querySelector('#viewer .hpv-epub-frame').dataset.moPairs === '3'",
            { timeout: 30000, what: 'hhub-preview EPUB 媒体叠加（第 4 章）' });
    }
    if (c.kind === 'pdf-annotations') {
        await page.eval(`
            const b = Array.from(document.querySelectorAll('#viewer .hpv-pdf-bar .hpv-btn')).find(x => x.textContent.trim() === '下一页');
            if (b) b.click();
            return !!b;
        `);
        try {
            await page.waitFor("document.querySelector('#viewer .hpv-pdf-annotations section')", { timeout: 30000, what: 'hhub-preview PDF 注释层（第 2 页）' });
        } catch (e) {
            const dbg = await page.eval(`
                const v = document.getElementById('viewer');
                return {
                    total: (v.querySelector('.hpv-pdf-total')||{}).textContent || '',
                    page: (v.querySelector('.hpv-pdf-page')||{}).value || '',
                    buttons: Array.from(v.querySelectorAll('.hpv-pdf-bar .hpv-btn')).map(b => b.textContent.trim()),
                    html: v.innerHTML.slice(0, 900),
                    err: window.__err || [],
                };
            `);
            console.error('  DEBUG annotation:', JSON.stringify(dbg));
            throw e;
        }
    }
    const pm = await page.eval(`
        const v = document.getElementById('viewer');
        const q = s => v.querySelector(s);
        const txt = s => (q(s) ? q(s).textContent : '').trim();
        const ifr = q('.hpv-epub-frame') || q('.hpv-mobi-frame') || q('iframe');
        const cv = q('.hpv-pdf-canvas') || q('.hpv-3d-canvas') || q('canvas');
        return {
            title: txt('.hpv-epub-title') || txt('.hpv-mobi-title') || txt('.hpv-3d-head'),
            pos: txt('.hpv-epub-pos') || txt('.hpv-mobi-pos'),
            total: txt('.hpv-pdf-total'),
            pdfText: q('.hpv-pdf-text') ? (q('.hpv-pdf-text').innerText || '').length : 0,
            annot: v.querySelectorAll('.hpv-pdf-annotations section').length,
            forms: v.querySelectorAll('.hpv-pdf-annotations input, .hpv-pdf-annotations textarea, .hpv-pdf-annotations select, .hpv-pdf-annotations button').length,
            stats: txt('.hpv-3d-meta'),
            srcdoc: ifr ? (ifr.srcdoc || '').length : 0,
            canvas: cv ? { w: cv.width, h: cv.height } : null,
            moHidden: !q('.hpv-epub-mo-btn') || !!q('.hpv-epub-mo-btn').hidden,
            moText: txt('.hpv-epub-mo-btn'),
            audio: (q('.hpv-epub-audio') || {}).src || '',
            pairs: ifr && ifr.dataset ? ifr.dataset.moPairs : '',
            active: ifr && ifr.contentDocument ? ifr.contentDocument.querySelectorAll('.epub-mo-active').length : 0,
            mhtmlText: (() => { const f = q('.hpv-mhtml-frame'); const d = f ? f.contentDocument : null; return d && d.body ? d.body.innerText.slice(0, 300) : ''; })(),
            mhtmlScripts: (() => { const f = q('.hpv-mhtml-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('script').length : -1; })(),
            mhtmlImg: (() => { const f = q('.hpv-mhtml-frame'); const d = f ? f.contentDocument : null; const i = d && d.querySelector('img'); return i ? i.src.slice(0, 20) : ''; })(),
            waText: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; return d && d.body ? d.body.innerText.slice(0, 300) : ''; })(),
            waScripts: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('script').length : -1; })(),
            waImgs: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? Array.from(d.querySelectorAll('img')).map(i => i.src.slice(0, 22)) : []; })(),
            waHero: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('.hero'); return e ? (d.defaultView.getComputedStyle(e).color || '') : ''; })(),
            waBg: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('#wa-bg'); return e ? (d.defaultView.getComputedStyle(e).backgroundImage || '') : ''; })(),
            waRemoteBg: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; const e = d && d.querySelector('#wa-remote-bg'); return e ? (d.defaultView.getComputedStyle(e).backgroundImage || '') : ''; })(),
            waBadHref: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; const a = d && d.querySelector('#wa-bad'); return a ? a.hasAttribute('href') : null; })(),
            waIframes: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; return d ? d.querySelectorAll('iframe').length : -1; })(),
            waSubframe: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; const nf = d && d.querySelector('iframe.wa-frame'); const nd = nf && nf.contentDocument; return nd && nd.body ? nd.body.innerText.slice(0, 200) : ''; })(),
            waPwned: (() => { const f = q('.hpv-webarchive-frame'); const d = f ? f.contentDocument : null; return d && d.defaultView ? d.defaultView.__pwned : -1; })(),
            waMeta: txt('.hpv-webarchive-meta'),
            epubFixed: (() => {
                const f = q('.hpv-epub-frame'); const d = f ? f.contentDocument : null;
                const page = d && d.querySelector('.fixed-page');
                return {
                    pos: txt('.hpv-epub-pos'), pageW: page ? page.offsetWidth : 0,
                    pageH: page ? page.offsetHeight : 0,
                    frameW: f ? f.style.width : '', frameH: f ? f.style.height : '',
                    transform: f ? f.style.transform : '', fixedClass: f ? f.classList.contains('is-fixed') : false,
                    foot: txt('.hpv-foot'),
                };
            })(),
        };
    `);

    if (c.kind === 'epub-fixed') {
        const hmF = hm.epubFixed || {}, pmF = pm.epubFixed || {};
        ok(hmF.pos === '3 / 4' && pmF.pos === '3 / 4', `epub-fixed 两侧都到第 3 章（HHub ${hmF.pos} / lib ${pmF.pos}）`);
        ok(hmF.fixedClass && pmF.fixedClass && hmF.frameW === '600px' && pmF.frameW === '600px'
            && hmF.frameH === '800px' && pmF.frameH === '800px',
            `epub-fixed 页框 600×800（${hmF.frameW}×${hmF.frameH} / ${pmF.frameW}×${pmF.frameH}）`);
        ok(/^scale\(/.test(hmF.transform) && /^scale\(/.test(pmF.transform),
            `epub-fixed 两侧等比缩放（${hmF.transform} / ${pmF.transform}）`);
        ok(hmF.pageW === 600 && pmF.pageW === 600 && hmF.pageH === 800 && pmF.pageH === 800 && /固定布局 600×800/.test(hmF.foot) && /固定布局 600×800/.test(pmF.foot),
            `epub-fixed 页面渲染尺寸/页脚一致（${hmF.pageW}×${hmF.pageH} / ${pmF.pageW}×${pmF.pageH}；foot="${hmF.foot}" / "${pmF.foot}"）`);
    } else if (c.kind === 'webarchive') {
        ok(/WebArchive 测试/.test(hm.waText) && /WebArchive 测试/.test(pm.waText) && /MARKER_WA_20261206/.test(hm.waText) && /MARKER_WA_20261206/.test(pm.waText),
            `webarchive 正文一致（HHub="${hm.waText.slice(0, 32)}" / lib="${pm.waText.slice(0, 32)}"）`);
        ok(hm.waScripts === 0 && pm.waScripts === 0, `webarchive 两侧 script 都被移除（HHub ${hm.waScripts} / lib ${pm.waScripts}）`);
        ok(hm.waImgs.length >= 2 && pm.waImgs.length >= 2 && hm.waImgs.every(s => /^data:image\/png/.test(s)) && pm.waImgs.every(s => /^data:image\/png/.test(s)),
            `webarchive 内嵌图都转成 data:（HHub ${hm.waImgs.length} / lib ${pm.waImgs.length}）`);
        ok(hm.waHero === 'rgb(18, 52, 86)' && pm.waHero === 'rgb(18, 52, 86)',
            `webarchive 外链 CSS 生效（HHub ${hm.waHero} / lib ${pm.waHero}）`);
        ok(/^url\(["']?data:image\/png/.test(hm.waBg) && /^url\(["']?data:image\/png/.test(pm.waBg),
            `webarchive CSS 背景图内联（HHub ${hm.waBg.slice(0, 30)} / lib ${pm.waBg.slice(0, 30)}）`);
        ok(hm.waRemoteBg === 'none' && pm.waRemoteBg === 'none',
            `webarchive 远程背景被拦截（HHub ${hm.waRemoteBg} / lib ${pm.waRemoteBg}）`);
        ok(hm.waBadHref === false && pm.waBadHref === false, 'webarchive javascript: 链接被移除');
        ok(hm.waIframes >= 1 && pm.waIframes >= 1 && /SUBFRAME_MARKER/.test(hm.waSubframe) && /SUBFRAME_MARKER/.test(pm.waSubframe),
            `webarchive 子框架归档已展开（HHub ${hm.waIframes} / lib ${pm.waIframes}）`);
        ok(hm.waPwned === undefined && pm.waPwned === undefined, `webarchive 脚本未执行（HHub ${hm.waPwned} / lib ${pm.waPwned}）`);
        ok(/plist/.test(hm.waMeta) && /plist/.test(pm.waMeta), `webarchive plist 格式在 meta 中可见（${hm.waMeta.slice(0, 40)} / ${pm.waMeta.slice(0, 40)}）`);
    } else if (c.kind === 'mhtml') {
        ok(/MHTML 测试/.test(hm.mhtmlText) && /MHTML 测试/.test(pm.mhtmlText),
            `mhtml 正文一致（HHub="${hm.mhtmlText.slice(0, 30)}" / lib="${pm.mhtmlText.slice(0, 30)}"）`);
        ok(hm.mhtmlScripts === 0 && pm.mhtmlScripts === 0,
            `mhtml 两侧 script 都被移除（HHub ${hm.mhtmlScripts} / lib ${pm.mhtmlScripts}）`);
        ok(/^data:image\//.test(hm.mhtmlImg) && /^data:image\//.test(pm.mhtmlImg),
            `mhtml 内嵌图都转成 data:（${hm.mhtmlImg} / ${pm.mhtmlImg}）`);
    } else if (c.kind === 'epub-media') {
        ok(hm.pairs === '3' && pm.pairs === '3', `epub-media SMIL 段数一致（HHub ${hm.pairs} / lib ${pm.pairs}）`);
        ok(!hm.moHidden && !pm.moHidden, 'epub-media 两侧播放按钮都可见');
        ok(/^blob:/.test(hm.audio) && /^blob:/.test(pm.audio), `epub-media 两侧音频都映射到 blob（${hm.audio.slice(0, 5)} / ${pm.audio.slice(0, 5)}）`);
        let libActive = 0;
        if (!pm.moHidden) {
            libActive = await page.eval(`
                document.querySelector('.hpv-epub-mo-btn').click();
                await new Promise(r => setTimeout(r, 900));
                const f = document.querySelector('#viewer .hpv-epub-frame');
                const d = f ? f.contentDocument : null;
                return d ? d.querySelectorAll('.epub-mo-active').length : 0;
            `);
        }
        ok(hhubActive > 0 && libActive > 0, `epub-media 播放后都出现同步高亮（HHub ${hhubActive} / lib ${libActive}）`);
    } else if (c.kind === 'epub' || c.kind === 'mobi') {
        const hn = totalOf(hm.pos), pn = totalOf(pm.pos);
        ok(hn > 0 && hn === pn, `${c.id} 章节/节数一致（HHub ${hn} / lib ${pn}）`);
        ok(!!hm.title && !!pm.title, `${c.id} 两侧都有标题（HHub="${hm.title}" / lib="${pm.title}"）`);
        ok(hm.srcdoc > 100 && pm.srcdoc > 100, `${c.id} 两侧章节 iframe 都有内容（${hm.srcdoc} / ${pm.srcdoc} 字节）`);
    } else if (c.kind === 'pdf') {
        const hn = pdfTotal(hm.total), pn = pdfTotal(pm.total);
        ok(hn > 0 && hn === pn, `pdf 页数一致（HHub ${hn} / lib ${pn}）`);
        ok(hm.canvas && pm.canvas, 'pdf 两侧都有 canvas');
        ok(hm.pdfText > 0 && pm.pdfText > 0, `pdf 两侧文本层非空（${hm.pdfText} / ${pm.pdfText} 字符）`);
    } else if (c.kind === 'pdf-annotations') {
        const hn = pdfTotal(hm.total), pn = pdfTotal(pm.total);
        ok(hn > 0 && hn === pn, `pdf-annotations 页数一致（HHub ${hn} / lib ${pn}）`);
        ok(hm.annot > 0 && hm.annot === pm.annot, `pdf-annotations 注释元素一致（HHub ${hm.annot} / lib ${pm.annot}）`);
        ok(hm.forms > 0 && hm.forms === pm.forms, `pdf-annotations 表单控件一致（HHub ${hm.forms} / lib ${pm.forms}）`);
        ok(hm.canvas && pm.canvas, 'pdf-annotations 两侧都有 canvas');
    } else if (c.kind === '3d') {
        ok(meshOf(hm.stats) > 0 && meshOf(hm.stats) === meshOf(pm.stats),
            `3D 网格数一致（HHub ${meshOf(hm.stats)} / lib ${meshOf(pm.stats)}；${hm.stats}）`);
        ok(triOf(hm.stats) > 0 && triOf(hm.stats) === triOf(pm.stats),
            `3D 三角形数一致（HHub ${triOf(hm.stats)} / lib ${triOf(pm.stats)}）`);
        ok(hm.canvas && pm.canvas, '3D 两侧都有 canvas');
    }
    await page.screenshot(`${REPO}/.review_tmp/parity-${c.id}.png`);
}

// ── ZIP 3D 整包（GLTF/OBJ/... + 外部资源）──────────────────────────────
async function runPackageCase(label, b64Name, zipName) {
    console.log('\n── ' + label + '（' + zipName + '）──');
    const zip = Buffer.from(
        readFileSync(path.join(HHUB, 'tests/fixtures/model3d/' + b64Name), 'utf8').trim(), 'base64');
    const pkgPath = path.join(REPO, '.parity-fixtures', zipName);
    writeFileSync(pkgPath, zip);
    const b64 = zip.toString('base64');

    await page.goto(`${HHUB_BASE}/.review_tmp/parity-hhub.html`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'HHub 静态宿主' });
    await page.eval(`
        const mod = await import('/static/js/social/preview/model3d/model_package.js');
        const old = document.getElementById('pkgWrap');
        if (old) old.remove();
        const wrap = document.createElement('div');
        wrap.id = 'pkgWrap';
        document.body.appendChild(wrap);
        const body = document.createElement('div');
        const foot = document.createElement('div');
        wrap.appendChild(body); wrap.appendChild(foot);
        const bin = atob(${JSON.stringify(b64)});
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        await mod.open({ name: ${JSON.stringify(zipName)}, size: arr.length, blob: new Blob([arr], { type: 'application/zip' }) }, body, foot);
        return true;
    `);
    await page.waitFor("document.querySelector('#pkgWrap .fp-model3d-stats') && !/正在解析/.test(document.querySelector('#pkgWrap .fp-model3d-stats').textContent||'')",
        { timeout: 30000, what: 'HHub ZIP 整包 3D' });
    const hm = await page.eval(`
        const q = s => document.querySelector('#pkgWrap ' + s);
        const cv = q('.fp-model3d-canvas') || q('canvas');
        return { stats: q('.fp-model3d-stats') ? q('.fp-model3d-stats').textContent.trim() : '', canvas: cv ? { w: cv.width, h: cv.height } : null };
    `);

    await page.goto(`${PREVIEW_BASE}/.parity-fixtures/package.html?url=${encodeURIComponent('/.parity-fixtures/' + zipName)}`);
    await page.waitFor('window.__ready === true || (window.__err||[]).length > 0', { timeout: 30000, what: 'hhub-preview 整包页' });
    const bootErr = await page.eval('return window.__err || [];');
    if (bootErr.length) {
        console.error('  ❌ hhub-preview 整包页失败：' + bootErr.slice(0, 2).join(' | '));
        fail++;
        return;
    }
    await page.waitFor("document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        { timeout: 30000, what: 'hhub-preview ZIP 整包 3D' });
    const pm = await page.eval(`
        const v = document.getElementById('viewer');
        const q = s => v.querySelector(s);
        const cv = q('.hpv-3d-canvas') || v.querySelector('canvas');
        return { stats: q('.hpv-3d-meta') ? q('.hpv-3d-meta').textContent.trim() : '', canvas: cv ? { w: cv.width, h: cv.height } : null };
    `);
    ok(meshOf(hm.stats) > 0 && meshOf(hm.stats) === meshOf(pm.stats),
        `ZIP 整包 ${label} 网格数一致（HHub ${meshOf(hm.stats)} / lib ${meshOf(pm.stats)}；${hm.stats}）`);
    ok(triOf(hm.stats) > 0 && triOf(hm.stats) === triOf(pm.stats),
        `ZIP 整包 ${label} 三角形数一致（HHub ${triOf(hm.stats)} / lib ${triOf(pm.stats)}）`);
    ok(hm.canvas && pm.canvas, `ZIP 整包 ${label} 两侧都有 canvas`);
    await page.screenshot(`${REPO}/.review_tmp/parity-${label}-package.png`);
    return { hm, pm };
}

const gltfRef = await runPackageCase('gltf', 'package-gltf.zip.b64', 'package-gltf.zip');
await runPackageCase('obj', 'package-obj.zip.b64', 'package-obj.zip');
await runPackageCase('dae', 'package-dae.zip.b64', 'package-dae.zip');
await runPackageCase('3ds', 'package-3ds.zip.b64', 'package-3ds.zip');

// 7z/RAR：库侧走宿主 archive adapter；HHub 侧用同内容的 ZIP 作为内容参照。
for (const [label, arc] of [['7z', 'package-gltf.7z'], ['rar', 'package-gltf.rar']]) {
    console.log('\n── ' + label + '-adapter（' + arc + '）──');
    await page.goto(`${PREVIEW_BASE}/.parity-fixtures/package-archive.html?arc=${encodeURIComponent(arc)}`);
    await page.waitFor('window.__ready === true || (window.__err||[]).length > 0', { timeout: 30000, what: 'hhub-preview ' + label + ' 整包' });
    const err = await page.eval('return window.__err || [];');
    if (err.length) {
        console.error('  ❌ hhub-preview ' + label + ' adapter 失败：' + err.slice(0, 2).join(' | '));
        fail++;
        continue;
    }
    await page.waitFor("document.querySelector('#viewer .hpv-3d-meta') && !/正在解析/.test(document.querySelector('#viewer .hpv-3d-meta').textContent||'')",
        { timeout: 30000, what: 'hhub-preview ' + label + ' 3D' });
    const pm = await page.eval(`
        const v = document.getElementById('viewer');
        const q = s => v.querySelector(s);
        const cv = q('.hpv-3d-canvas') || v.querySelector('canvas');
        return { stats: q('.hpv-3d-meta') ? q('.hpv-3d-meta').textContent.trim() : '', canvas: cv ? { w: cv.width, h: cv.height } : null };
    `);
    ok(meshOf(pm.stats) > 0 && meshOf(pm.stats) === meshOf(gltfRef.hm.stats),
        `${label} adapter 网格数与 HHub ZIP 参照一致（lib ${meshOf(pm.stats)} / ref ${meshOf(gltfRef.hm.stats)}）`);
    ok(triOf(pm.stats) > 0 && triOf(pm.stats) === triOf(gltfRef.hm.stats),
        `${label} adapter 三角形数与 HHub ZIP 参照一致（lib ${triOf(pm.stats)} / ref ${triOf(gltfRef.hm.stats)}）`);
    ok(!!pm.canvas, `${label} adapter 有 canvas`);
}

// ── MOBI 进度恢复 ─────────────────────────────────────────────────────
{
    console.log('\n── mobi-progress ──');
    const b64 = readFileSync(path.join(HHUB, 'tests/fixtures/ebooks/sample-huff.mobi')).toString('base64');
    await page.goto(`${HHUB_BASE}/.review_tmp/parity-hhub.html`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'HHub 静态宿主' });
    const hp = await page.eval(`
        const bin = atob(${JSON.stringify(b64)});
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        const rec = { name: 'sample-huff.mobi', size: arr.length, blob: new Blob([arr]) };
        await window.HHubPreview.open(rec);
        for (let i = 0; i < 200; i++) {
            if (/\\/\\s*\\d+/.test((document.querySelector('.fp-ebook-pos') || {}).textContent || '')) break;
            await new Promise(r => setTimeout(r, 100));
        }
        const next = Array.from(document.querySelectorAll('.fp-ebook-bar .fp-ebook-btn')).find(b => b.textContent.trim() === '下一页');
        next.click(); await new Promise(r => setTimeout(r, 250));
        next.click(); await new Promise(r => setTimeout(r, 250));
        const saved = (document.querySelector('.fp-ebook-pos') || {}).textContent.trim();
        window.HHubPreview.close();
        await window.HHubPreview.open(rec);
        for (let i = 0; i < 200; i++) {
            const p = (document.querySelector('.fp-ebook-pos') || {}).textContent || '';
            if (/\\/\\s*\\d+/.test(p)) break;
            await new Promise(r => setTimeout(r, 100));
        }
        return { saved, restored: (document.querySelector('.fp-ebook-pos') || {}).textContent.trim() };
    `);
    await page.goto(`${PREVIEW_BASE}/.parity-fixtures/mobi.html?url=${encodeURIComponent('/.parity-fixtures/sample-huff.mobi')}`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'hhub-preview mobi 页' });
    const lp = await page.eval(`
        const v = document.getElementById('viewer');
        const next = Array.from(v.querySelectorAll('.hpv-mobi-nav .hpv-btn')).find(b => b.textContent.trim() === '下一页');
        next.click(); await new Promise(r => setTimeout(r, 250));
        next.click(); await new Promise(r => setTimeout(r, 250));
        const saved = (v.querySelector('.hpv-mobi-pos') || {}).textContent.trim();
        await window.__mobi.remount();
        await new Promise(r => setTimeout(r, 250));
        return { saved, restored: (v.querySelector('.hpv-mobi-pos') || {}).textContent.trim() };
    `);
    ok(hp.saved === lp.saved && /\d+\s*\/\s*\d+/.test(hp.saved), `MOBI 进度保存一致（HHub ${hp.saved} / lib ${lp.saved}）`);
    ok(hp.restored === lp.restored && /\d+\s*\/\s*\d+/.test(hp.restored), `MOBI 进度恢复一致（HHub ${hp.restored} / lib ${lp.restored}）`);
}

// ── MOBI 区域放大 ─────────────────────────────────────────────────────
{
    console.log('\n── mobi-magnify ──');
    const b64 = readFileSync(path.join(HHUB, 'tests/fixtures/ebooks/sample-kf8-spread.azw3')).toString('base64');
    await page.goto(`${HHUB_BASE}/.review_tmp/parity-hhub.html`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'HHub 静态宿主' });
    const hm = await page.eval(`
        const bin = atob(${JSON.stringify(b64)});
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        await window.HHubPreview.open({ name: 'sample-kf8-spread.azw3', size: arr.length, blob: new Blob([arr]) });
        for (let i = 0; i < 250; i++) {
            const f = document.querySelector('.fp-mobi-frame');
            if (f && /Page 1/.test(f.srcdoc || '')) break;
            await new Promise(r => setTimeout(r, 100));
        }
        const next = Array.from(document.querySelectorAll('.fp-ebook-bar .fp-ebook-btn')).find(b => b.textContent.trim() === '下一页');
        next.click(); await new Promise(r => setTimeout(r, 500));
        const f = document.querySelector('.fp-mobi-frame');
        const d = f ? f.contentDocument : null;
        const a = d && d.querySelector('[data-app-amzn-magnify]');
        if (a) a.click();
        await new Promise(r => setTimeout(r, 150));
        const overlay = document.querySelector('.fp-mobi-magnify');
        return { anchor: !!a, open: overlay ? !overlay.hidden : false, text: overlay ? overlay.textContent : '' };
    `);
    await page.goto(`${PREVIEW_BASE}/.parity-fixtures/mobi.html?url=${encodeURIComponent('/.parity-fixtures/sample-kf8-spread.azw3')}`);
    await page.waitFor('window.__ready === true', { timeout: 20000, what: 'hhub-preview mobi 页' });
    const lm = await page.eval(`
        const v = document.getElementById('viewer');
        const next = Array.from(v.querySelectorAll('.hpv-mobi-nav .hpv-btn')).find(b => b.textContent.trim() === '下一页');
        next.click(); await new Promise(r => setTimeout(r, 500));
        const f = v.querySelector('.hpv-mobi-frame');
        const d = f ? f.contentDocument : null;
        const a = d && d.querySelector('[data-app-amzn-magnify]');
        if (a) a.click();
        await new Promise(r => setTimeout(r, 150));
        const overlay = v.querySelector('.hpv-mobi-magnify');
        return { anchor: !!a, open: overlay ? !overlay.hidden : false, text: overlay ? overlay.textContent : '' };
    `);
    ok(hm.anchor && lm.anchor, 'MOBI 区域放大：两侧都找到 magnify 锚点');
    ok(hm.open && lm.open && /MAGNIFIED TARGET/.test(hm.text) && /MAGNIFIED TARGET/.test(lm.text),
        'MOBI 区域放大：两侧都打开目标浮层');
}

console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
// 必须**等** close 完成再 exit：否则 SIGTERM 刚发出进程就没了，Chrome 会留在后台。
try { await page.close(); } catch {}
page = null;
try { hhubSrv?.close(); } catch {}
try { previewSrv?.close(); } catch {}
try { rmSync(HOST_PAGE, { force: true }); } catch {}
try { rmSync(path.join(REPO, '.parity-fixtures'), { recursive: true, force: true }); } catch {}
process.exit(fail ? 1 : 0);
