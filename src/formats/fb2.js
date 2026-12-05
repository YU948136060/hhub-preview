// formats/fb2.js — FictionBook 2 纯解析（无 DOM）
// 从 HHub fb2_data.js 迁入；Apache-2.0。
//
// 复用 geoxml/xml.js 的极简 XML（不展开 DTD，无 XXE）。输出结构化的 section/block/inline，
// 渲染器只创建 textContent 节点；图片只接受 <binary> 里的 image/* base64。
import { parseXml, localName, attrOf, childrenOf, childOf, textOf } from './xml.js';

const MAX_IMAGES = 200;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const INLINE = new Set(['emphasis', 'strong', 'strikethrough', 'sub', 'sup', 'code', 'a', 'image']);

function kids(node, name) { return childrenOf(node, name); }

function inlineChild(c) {
    if (c.name === 'emphasis') return { type: 'em', children: parseInline(c) };
    if (c.name === 'strong') return { type: 'strong', children: parseInline(c) };
    if (c.name === 'strikethrough') return { type: 'strike', children: parseInline(c) };
    if (c.name === 'sub') return { type: 'sub', children: parseInline(c) };
    if (c.name === 'sup') return { type: 'sup', children: parseInline(c) };
    if (c.name === 'code') return { type: 'code', children: parseInline(c) };
    if (c.name === 'a') return { type: 'a', href: attrOf(c, 'href'), id: attrOf(c, 'id'), children: parseInline(c) };
    if (c.name === 'image') return { type: 'image', href: attrOf(c, 'href'), alt: attrOf(c, 'alt') };
    return null;
}
function parseInline(node) {
    const out = [];
    if (!node) return out;
    const content = node.content || null;
    if (content) {
        for (const part of content) {
            if (!part.name && part.text != null) { out.push({ type: 'text', text: part.text }); continue; }
            const x = inlineChild(part);
            if (x) out.push(x);
            else out.push(...parseInline(part));
        }
    } else {
        if (node.text) out.push({ type: 'text', text: node.text });
        for (const c of node.children || []) {
            const x = inlineChild(c);
            if (x) out.push(x);
            else out.push(...parseInline(c));
        }
    }
    return out;
}
function plainInline(inlines) {
    return (inlines || []).map(function (x) {
        if (x.type === 'text') return x.text;
        if (x.type === 'image') return x.alt || '';
        return plainInline(x.children);
    }).join('').trim();
}
function sectionTitle(sec) {
    const t = childOf(sec, 'title');
    return t ? plainInline(parseInline(t)) : '';
}
function parseBlock(node) {
    if (!node) return null;
    if (node.name === 'p') {
        const inlines = parseInline(node);
        return inlines.length ? { type: 'p', id: attrOf(node, 'id'), inlines } : null;
    }
    if (node.name === 'subtitle') return { type: 'subtitle', id: attrOf(node, 'id'), inlines: parseInline(node) };
    if (node.name === 'empty-line') return { type: 'empty' };
    if (node.name === 'image') return { type: 'image', id: attrOf(node, 'id'), href: attrOf(node, 'href'), alt: attrOf(node, 'alt') };
    if (node.name === 'epigraph') return { type: 'epigraph', id: attrOf(node, 'id'), blocks: parseBlocks(node.children || []) };
    if (node.name === 'cite') return { type: 'cite', id: attrOf(node, 'id'), blocks: parseBlocks(node.children || []) };
    if (node.name === 'poem') {
        const stanzas = kids(node, 'stanza').map(function (st) {
            return kids(st, 'v').map(function (v) { return parseInline(v); });
        });
        const text = kids(node, 'text');
        if (text.length) stanzas.push(...text.map(function (t) { return parseInline(t); }));
        return { type: 'poem', id: attrOf(node, 'id'), stanzas };
    }
    if (node.name === 'table') {
        const rows = [];
        for (const tr of kids(node, 'tr')) {
            const cells = [];
            for (const td of kids(tr, 'td').concat(kids(tr, 'th'))) cells.push(parseInline(td));
            rows.push(cells);
        }
        return { type: 'table', id: attrOf(node, 'id'), rows };
    }
    if (node.name === 'title') return { type: 'title', id: attrOf(node, 'id'), inlines: parseInline(node) };
    return null;
}
function parseBlocks(nodes) {
    const out = [];
    for (const n of nodes || []) {
        if (n.name === 'section') continue; // 由 section 层递归
        const b = parseBlock(n);
        if (b) out.push(b);
    }
    return out;
}
function parseSection(sec, level, ctx) {
    const id = attrOf(sec, 'id');
    // 现实里的 FB2 大量 section 没有 id，但阅读器仍要给出稳定目录锚点。
    // 源文件有 id 就沿用（脚注/正文互跳依赖它），没有就生成 auto-s<N>。
    const anchor = id || ('auto-s' + (++ctx.seq));
    const out = {
        type: 'section', id: id, anchor: anchor, level: level,
        title: sectionTitle(sec),
        blocks: [], sections: [],
    };
    for (const c of sec.children || []) {
        if (c.name === 'section') out.sections.push(parseSection(c, level + 1, ctx));
        else if (c.name !== 'title') {
            const b = parseBlock(c);
            if (b) out.blocks.push(b);
        }
    }
    return out;
}
function parseAuthors(desc) {
    const ti = childOf(desc, 'title-info');
    if (!ti) return [];
    return kids(ti, 'author').map(function (a) {
        return [textOf(a, 'first-name'), textOf(a, 'middle-name'), textOf(a, 'last-name')]
            .filter(Boolean).join(' ').trim();
    }).filter(Boolean);
}

/** @returns {{meta:object, cover:string, images:Object<string,string>, sections:Array, notes:Array}} */
export function parseFb2(text) {
    const root = parseXml(text);
    if (!root || localName(root.name) !== 'FictionBook') throw new Error('不是 FictionBook（缺少 FictionBook 根元素）');
    // description/title-info 在标准里是必填，但真实书（尤其转换器产物）经常缺失。
    // 缺元数据时仍应能读正文；不要在入口把整本书判死。
    const desc = childOf(root, 'description');
    const ti = desc ? childOf(desc, 'title-info') : null;
    const images = {};
    for (const b of childrenOf(root, 'binary')) {
        if (Object.keys(images).length >= MAX_IMAGES) break;
        const id = attrOf(b, 'id');
        const type = attrOf(b, 'content-type').toLowerCase();
        if (!id || !/^image\//.test(type)) continue;
        const b64 = String(b.text || '').replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/=]+$/.test(b64)) continue;
        if (b64.length > MAX_IMAGE_BYTES * 1.4) continue;
        images[id] = 'data:' + type + ';base64,' + b64;
    }
    const coverNode = childOf(ti, 'coverpage');
    const coverHref = coverNode ? (kids(coverNode, 'image')[0] ? attrOf(kids(coverNode, 'image')[0], 'href') : '') : '';
    const coverId = coverHref.replace(/^#/, '');
    const cover = images[coverId] || '';
    const annotationNode = childOf(ti, 'annotation');
    const annotation = annotationNode ? parseBlocks(annotationNode.children || []) : [];
    const bodies = childrenOf(root, 'body');
    const main = bodies.find(function (b) { return attrOf(b, 'name') !== 'notes'; }) || bodies[0];
    const notesBody = bodies.find(function (b) { return attrOf(b, 'name') === 'notes'; });
    const ctx = { seq: 0 };
    const sections = main ? kids(main, 'section').map(function (s) { return parseSection(s, 1, ctx); }) : [];
    if (!sections.length && main) {
        const blocks = parseBlocks(childrenOf(main));
        if (blocks.length) sections.push({ type: 'section', id: '', anchor: 'auto-s' + (++ctx.seq), level: 1, title: '', blocks, sections: [] });
    }
    if (!sections.length) throw new Error('FictionBook 里没有正文 section');
    const notes = notesBody ? kids(notesBody, 'section').map(function (s) { return parseSection(s, 2, ctx); }) : [];
    return {
        meta: {
            title: textOf(ti, 'book-title') || '未命名',
            authors: parseAuthors(desc),
            genres: kids(ti, 'genre').map(function (g) { return g.text.trim(); }).filter(Boolean),
            lang: textOf(ti, 'lang'),
            date: textOf(childOf(desc, 'document-info') || {}, 'date'),
            annotation: annotation,
        },
        cover, images, sections, notes,
    };
}

export { plainInline, parseInline };
export const api = { parseFb2, plainInline };
