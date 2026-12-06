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
    };
    const metas = childrenOf(metadata, 'meta');
    for (const m of metas) {
        if (attrOf(m, 'property') === 'rendition:layout') meta.layout = text(m.text);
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
    const refs = childrenOf(spineNode || {}, 'itemref').map(function (ref) {
        return items[attrOf(ref, 'idref')];
    }).filter(function (i) { return i && /xhtml|html/i.test(i.type || ''); });
    if (!refs.length) throw new Error('EPUB spine 里没有章节');
    const base = dirOf(opfPath);
    const chapters = refs.map(function (it, i) {
        const ov = it.overlay ? items[it.overlay] : null;
        return {
            index: i,
            id: it.id,
            href: it.href,
            path: join(base, it.href),
            overlay: ov && ov.href ? join(base, ov.href) : '',
            title: it.href,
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

/** 章节 XHTML → 可放进 sandbox iframe 的完整文档（图片内联 data:，脚本/外链移除）。 */
export async function inlineChapter(zip, chapter) {
    let raw = await zip.text(chapter.path);
    if (raw.length > MAX_CHAPTER) throw new Error('EPUB 章节超过 16MB');
    let body = chapterBody(raw);
    body = body.replace(/<script\b[\s\S]*?<\/script>/gi, '')
        .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
        .replace(/<link\b[^>]*>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const baseDir = dirOf(chapter.path);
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
    return '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">'
        + '<style>' + css + '</style></head><body>' + doc + '</body></html>';
}

export async function chapterTitles(zip, chapters) {
    for (const c of chapters) {
        try { c.title = chapterTitle(await zip.text(c.path)) || c.href; }
        catch (e) { c.title = c.href; }
    }
    return chapters;
}
