// formats/epub.js — EPUB 2/3 容器解析 + 章节内联（纯逻辑，依赖 zip/xml）
import { parseXml, childOf, childrenOf, attrOf, textOf, localName } from './xml.js';

const MAX_CHAPTER = 16 * 1024 * 1024;

function dirOf(p) {
    const a = String(p || '').split('/');
    a.pop();
    return a.join('/');
}
function join(base, rel) {
    if (!rel) return base;
    if (/^[a-z]+:/i.test(rel) || rel[0] === '/') return rel;
    const out = String(base || '').split('/').filter(Boolean);
    for (const seg of String(rel).split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') out.pop(); else out.push(seg);
    }
    return out.join('/');
}
function escapeAttr(s) { return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function text(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}
function mimeOf(name) {
    const e = String(name || '').toLowerCase().split('.').pop();
    if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
    if (e === 'gif') return 'image/gif';
    if (e === 'webp') return 'image/webp';
    if (e === 'svg') return 'image/svg+xml';
    if (e === 'png') return 'image/png';
    if (e === 'woff2') return 'font/woff2';
    if (e === 'woff') return 'font/woff';
    if (e === 'ttf') return 'font/ttf';
    if (e === 'otf') return 'font/otf';
    if (e === 'css') return 'text/css';
    return 'application/octet-stream';
}
function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
}

/** 解析 container.xml → OPF 路径；OPF → 元数据/清单/spine 章节。 */
export async function parseEpub(zip) {
    const container = parseXml(await zip.text('META-INF/container.xml'));
    const rootfile = container && childOf(container, 'rootfiles') ? childOf(childOf(container, 'rootfiles'), 'rootfile') : null;
    const opfPath = rootfile ? attrOf(rootfile, 'full-path') : '';
    if (!opfPath) throw new Error('EPUB 缺少 container.xml/rootfile');
    const opf = parseXml(await zip.text(opfPath));
    if (!opf) throw new Error('EPUB OPF 为空');
    const metadata = childOf(opf, 'metadata') || {};
    const meta = {
        title: textOf(metadata, 'title') || '未命名',
        creator: textOf(metadata, 'creator'),
        language: textOf(metadata, 'language'),
        identifier: textOf(metadata, 'identifier'),
        layout: '',
        spread: '',
        pageDirection: 'ltr',
    };
    const metas = childrenOf(metadata, 'meta');
    for (const m of metas) {
        const prop = attrOf(m, 'property');
        if (prop === 'rendition:layout') meta.layout = text(m.text);
        else if (prop === 'rendition:spread') meta.spread = text(m.text);
    }
    const manifestNode = childOf(opf, 'manifest');
    const items = {};
    for (const item of childrenOf(manifestNode || {}, 'item')) {
        items[attrOf(item, 'id')] = {
            id: attrOf(item, 'id'),
            href: attrOf(item, 'href'),
            type: attrOf(item, 'media-type'),
            properties: attrOf(item, 'properties'),
            // EPUB 3：media-overlay 挂在 manifest item 上（不是 itemref）
            overlay: attrOf(item, 'media-overlay'),
        };
    }
    const spineNode = childOf(opf, 'spine');
    meta.pageDirection = String(attrOf(spineNode || {}, 'page-progression-direction') || 'ltr').toLowerCase() === 'rtl' ? 'rtl' : 'ltr';
    const refs = childrenOf(spineNode || {}, 'itemref').map(function (ref) {
        const it = items[attrOf(ref, 'idref')];
        return it ? { item: it, props: attrOf(ref, 'properties') || '' } : null;
    }).filter(function (x) { return x && /xhtml|html/i.test(x.item.type || ''); });
    if (!refs.length) throw new Error('EPUB spine 里没有章节');
    const base = dirOf(opfPath);
    const chapters = refs.map(function (ref, i) {
        const it = ref.item;
        const ov = it.overlay ? items[it.overlay] : null;
        const props = ref.props;
        const layout = /rendition:layout-pre-paginated/.test(props) ? 'pre-paginated'
            : (/rendition:layout-reflowable/.test(props) ? 'reflowable' : (meta.layout || 'reflowable'));
        const spread = /rendition:page-spread-left/.test(props) ? 'left'
            : (/rendition:page-spread-right/.test(props) ? 'right'
                : (/rendition:page-spread-center/.test(props) ? 'center' : ''));
        return {
            index: i,
            id: it.id,
            href: it.href,
            path: join(base, it.href),
            overlay: ov && ov.href ? join(base, ov.href) : '',
            title: it.href,
            properties: [it.properties, props].filter(Boolean).join(' '),
            layout: layout === 'pre-paginated' ? 'pre-paginated' : 'reflowable',
            layoutExplicit: /rendition:layout-pre-paginated/.test(props),
            pageSpread: spread,
        };
    });
    return { opfPath, meta, items, chapters };
}

function chapterBody(raw) {
    const m = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(raw);
    return m ? m[1] : raw;
}

function chapterTitle(raw) {
    let m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    if (m) return text(m[1]).slice(0, 120);
    m = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(raw);
    return m ? text(m[1]).slice(0, 120) : '';
}

function metaAttrs(tag) {
    const out = {};
    const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let m;
    while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] != null ? m[3] : (m[4] != null ? m[4] : m[5]);
    return out;
}

/** 章节内的 viewport / rendition:page-spread 元数据（纯逻辑）。 */
export function parseChapterLayout(raw, fallbackLayout) {
    let layout = fallbackLayout || 'reflowable';
    let spread = '';
    let viewport = null;
    let layoutExplicit = false;
    const metas = String(raw || '').match(/<meta\b[^>]*>/gi) || [];
    for (const tag of metas) {
        const a = metaAttrs(tag);
        const prop = String(a.property || a.name || '').toLowerCase();
        if (prop === 'rendition:layout') {
            const v = String(a.content || '').toLowerCase();
            if (v === 'pre-paginated' || v === 'reflowable') { layout = v; layoutExplicit = true; }
        } else if (prop === 'rendition:page-spread-left') spread = 'left';
        else if (prop === 'rendition:page-spread-right') spread = 'right';
        else if (prop === 'rendition:page-spread-center') spread = 'center';
        else if (prop === 'rendition:spread' && !spread) {
            const v = String(a.content || '').toLowerCase();
            if (v === 'left' || v === 'right' || v === 'center') spread = v;
        } else if (prop === 'viewport') {
            const m = /width\s*=\s*(\d{2,5})[^\d]+height\s*=\s*(\d{2,5})/i.exec(a.content || '');
            if (m) {
                const w = Math.max(100, Math.min(10000, Number(m[1]) || 0));
                const h = Math.max(100, Math.min(10000, Number(m[2]) || 0));
                if (w && h) viewport = { width: w, height: h };
            }
        }
    }
    const fixedHint = /class\s*=\s*["'][^"']*(?:fixed-page|fixed-layout)[^"']*["']/i.test(raw)
        || /position\s*:\s*absolute/i.test(raw);
    return { layout: layout === 'pre-paginated' ? 'pre-paginated' : 'reflowable', layoutExplicit: layoutExplicit,
        spread: spread, viewport: viewport, fixedHint: fixedHint };
}

/** 章节 XHTML → 可放进 sandbox iframe 的完整文档（图片内联 data:，脚本/外链移除）。 */
export async function inlineChapter(zip, chapter, opts) {
    let raw = await zip.text(chapter.path);
    if (raw.length > MAX_CHAPTER) throw new Error('EPUB 章节超过 16MB');
    const baseDir = dirOf(chapter.path);
    let styles = '';
    const linkRe = /<link\b[^>]*\brel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*>/gi;
    const links = String(raw).match(linkRe) || [];
    for (const tag of links) {
        const m = /\bhref\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
        const href = m ? (m[2] != null ? m[2] : m[3]) : '';
        if (!href || /^https?:/i.test(href)) continue;
        const cssPath = join(baseDir, href);
        let css = await zip.text(cssPath);
        if (!css) continue;
        const cssDir = dirOf(cssPath);
        const refs = Array.from(css.matchAll(/url\(([^)]+)\)/g));
        for (const u of refs) {
            const target = u[1].trim().replace(/^['"]|['"]$/g, '');
            if (!target || /^(data:|https?:|blob:|#)/i.test(target)) continue;
            const p = join(cssDir, target.split('#')[0]);
            const name = zip.find(p);
            if (!name) continue;
            try {
                const bytes = await zip.bytes(name);
                if (bytes.length > 8 * 1024 * 1024) continue;
                css = css.split(u[0]).join('url("data:' + mimeOf(name) + ';base64,' + b64(bytes) + '")');
            } catch (e) { /* 缺资源保留原 url */ }
        }
        styles += css + '\n';
    }
    const withoutLinks = String(raw).replace(linkRe, '');
    let body = chapterBody(withoutLinks);
    body = body.replace(/<script\b[\s\S]*?<\/script>/gi, '')
        .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
        .replace(/<link\b[^>]*>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const imgRe = /<img\b([^>]*?)\bsrc\s*=\s*("([^"]*)"|'([^']*)')([^>]*)>/gi;
    const tasks = [];
    const replaced = body.replace(imgRe, function (all, pre, _q, dq, sq, post) {
        const src = dq != null ? dq : sq;
        if (!src || /^(data:|https?:|#)/i.test(src)) return all;
        const p = join(baseDir, src.split('#')[0]);
        const name = zip.find(p);
        if (!name) return all;
        const token = '__EPUB_IMG_' + tasks.length + '__';
        tasks.push({ token, name });
        return '<img' + pre + ' src="' + token + '"' + post + '>';
    });
    let doc = replaced;
    for (const task of tasks) {
        try {
            const bytes = await zip.bytes(task.name);
            doc = doc.split(task.token).join('data:' + mimeOf(task.name) + ';base64,' + b64(bytes));
        } catch (e) { doc = doc.split(task.token).join(''); }
    }
    const csp = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:";
    const css = 'body{font:16px/1.75 system-ui,"Noto Sans CJK SC",sans-serif;margin:0;padding:24px;color:#1a1a1a;background:#fff;max-width:820px;margin:auto}img{max-width:100%;height:auto}'
        + '.epub-mo-active{background:rgba(255,205,60,.30);border-radius:3px;box-shadow:0 0 0 2px rgba(255,205,60,.30)}';
    let pageCss = '';
    if (opts && opts.fixed) {
        const w = Math.max(100, Math.min(10000, Number(opts.fixed.width) || 600));
        const h = Math.max(100, Math.min(10000, Number(opts.fixed.height) || 800));
        pageCss = '<style>html,body{margin:0!important;padding:0!important;width:' + w + 'px!important;height:' + h + 'px!important;'
            + 'max-width:none!important;overflow:hidden!important;background:#fff!important;color:#111!important}</style>';
    }
    return '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">'
        + '<style>' + css + '</style>' + (styles ? '<style>' + styles + '</style>' : '') + pageCss
        + '</head><body>' + doc + '</body></html>';
}

export async function chapterTitles(zip, chapters) {
    for (const c of chapters) {
        try { c.title = chapterTitle(await zip.text(c.path)) || c.href; }
        catch (e) { c.title = c.href; }
    }
    return chapters;
}
