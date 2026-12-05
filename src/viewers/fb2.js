import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseFb2 } from '../formats/fb2.js';

const MAX_BYTES = 20 * 1024 * 1024;
const PREFIX = 'hpv-fb2-';

function safeHttp(url) {
    try {
        const u = new URL(String(url || ''), window.location.href);
        return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
    } catch (e) { return ''; }
}

function goTo(href) {
    let frag = String(href || '').replace(/^#/, '');
    try { frag = decodeURIComponent(frag); } catch (e) { /* 保留原样 */ }
    if (!frag) return;
    const target = document.getElementById(PREFIX + frag);
    if (target) target.scrollIntoView({ block: 'start', behavior: 'auto' });
}

function imageNode(href, images, alt, anchor) {
    const id = String(href || '').replace(/^#/, '');
    const src = images[id];
    if (!src) {
        const miss = el('span', 'hpv-fb2-missing', alt || '（图片缺失）');
        if (anchor) miss.id = PREFIX + anchor;
        return miss;
    }
    const img = el('img', 'hpv-fb2-img');
    img.src = src;
    img.alt = alt || id;
    if (anchor) img.id = PREFIX + anchor;
    return img;
}

function renderInline(inlines, images) {
    const frag = document.createDocumentFragment();
    for (const x of inlines || []) {
        if (x.type === 'text') frag.appendChild(document.createTextNode(x.text));
        else if (x.type === 'em') { const n = el('em'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'strong') { const n = el('strong'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'strike') { const n = el('s'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'sub') { const n = el('sub'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'sup') { const n = el('sup'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'code') { const n = el('code'); n.appendChild(renderInline(x.children, images)); frag.appendChild(n); }
        else if (x.type === 'a') {
            const href = String(x.href || '');
            const inner = renderInline(x.children, images);
            const a = el(href ? 'a' : 'span', 'hpv-fb2-link');
            if (x.id) a.id = PREFIX + x.id;
            a.appendChild(inner);
            if (!href) frag.appendChild(a);
            else if (href.startsWith('#')) {
                a.href = href;
                a.addEventListener('click', function (ev) { ev.preventDefault(); goTo(href); });
                frag.appendChild(a);
            } else {
                const safe = safeHttp(href);
                if (safe) {
                    a.href = safe;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    frag.appendChild(a);
                } else {
                    const plain = el('span', 'hpv-fb2-link');
                    if (x.id) plain.id = PREFIX + x.id;
                    plain.appendChild(inner);
                    frag.appendChild(plain);
                }
            }
        } else if (x.type === 'image') frag.appendChild(imageNode(x.href, images, x.alt));
    }
    return frag;
}

function blockNode(b, images) {
    if (b.type === 'p') {
        const p = el('p', 'hpv-fb2-p');
        if (b.id) p.id = PREFIX + b.id;
        p.appendChild(renderInline(b.inlines, images));
        return p;
    }
    if (b.type === 'subtitle') {
        const h = el('h4', 'hpv-fb2-subtitle');
        if (b.id) h.id = PREFIX + b.id;
        h.appendChild(renderInline(b.inlines, images));
        return h;
    }
    if (b.type === 'empty') return el('div', 'hpv-fb2-empty');
    if (b.type === 'image') return imageNode(b.href, images, b.alt, b.id);
    if (b.type === 'epigraph' || b.type === 'cite') {
        const q = el('blockquote', 'hpv-fb2-quote');
        if (b.id) q.id = PREFIX + b.id;
        (b.blocks || []).forEach(function (x) { q.appendChild(blockNode(x, images)); });
        return q;
    }
    if (b.type === 'poem') {
        const box = el('div', 'hpv-fb2-poem');
        if (b.id) box.id = PREFIX + b.id;
        (b.stanzas || []).forEach(function (st) {
            const stanza = el('div', 'hpv-fb2-stanza');
            st.forEach(function (line) {
                const p = el('p');
                p.appendChild(renderInline(line, images));
                stanza.appendChild(p);
            });
            box.appendChild(stanza);
        });
        return box;
    }
    if (b.type === 'table') {
        const table = el('table', 'hpv-fb2-table');
        if (b.id) table.id = PREFIX + b.id;
        (b.rows || []).forEach(function (row) {
            const tr = el('tr');
            row.forEach(function (cell) {
                const td = el('td');
                td.appendChild(renderInline(cell, images));
                tr.appendChild(td);
            });
            table.appendChild(tr);
        });
        return table;
    }
    if (b.type === 'title') {
        const h = el('h4');
        if (b.id) h.id = PREFIX + b.id;
        h.appendChild(renderInline(b.inlines, images));
        return h;
    }
    return el('span');
}

function sectionNode(sec, images, level) {
    const box = el('section', 'hpv-fb2-section hpv-fb2-level-' + level);
    if (sec.anchor || sec.id) box.id = PREFIX + (sec.anchor || sec.id);
    if (sec.title) {
        const h = el(level <= 1 ? 'h2' : 'h3', 'hpv-fb2-title');
        h.textContent = sec.title;
        box.appendChild(h);
    }
    sec.blocks.forEach(function (b) { box.appendChild(blockNode(b, images)); });
    sec.sections.forEach(function (s) { box.appendChild(sectionNode(s, images, level + 1)); });
    return box;
}

function collectToc(sections, out) {
    for (const s of sections) {
        if (s.title) out.push({ anchor: s.anchor || s.id, title: s.title, level: s.level });
        collectToc(s.sections, out);
    }
}

export const fb2 = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('FB2 超过 20MB，不预览');
        const book = parseFb2(await ctx.rec.blob.text());
        const wrap = el('div', 'hpv-fb2');
        const head = el('div', 'hpv-fb2-head');
        head.appendChild(el('h2', 'hpv-fb2-book-title', book.meta.title));
        if (book.meta.authors.length) head.appendChild(el('div', 'hpv-fb2-authors', book.meta.authors.join(' · ')));
        const meta = [];
        if (book.meta.genres.length) meta.push(book.meta.genres.join(' / '));
        if (book.meta.lang) meta.push(book.meta.lang);
        if (book.meta.date) meta.push(book.meta.date);
        if (meta.length) head.appendChild(el('div', 'hpv-fb2-meta', meta.join(' · ')));
        if (book.cover) {
            const img = el('img', 'hpv-fb2-cover');
            img.src = book.cover;
            img.alt = book.meta.title;
            head.appendChild(img);
        }
        wrap.appendChild(head);

        if (book.meta.annotation.length) {
            const ann = el('div', 'hpv-fb2-annotation');
            book.meta.annotation.forEach(function (b) { ann.appendChild(blockNode(b, book.images)); });
            wrap.appendChild(ann);
        }
        const tocItems = [];
        collectToc(book.sections, tocItems);
        if (tocItems.length) {
            const toc = el('nav', 'hpv-fb2-toc');
            toc.appendChild(el('div', 'hpv-fb2-toc-title', '目录'));
            tocItems.forEach(function (t) {
                const a = el('a', 'hpv-fb2-toc-item hpv-fb2-toc-level-' + t.level, t.title);
                a.href = '#' + (t.anchor || '');
                a.addEventListener('click', function (ev) { ev.preventDefault(); goTo('#' + (t.anchor || '')); });
                toc.appendChild(a);
            });
            wrap.appendChild(toc);
        }
        const content = el('div', 'hpv-fb2-content');
        book.sections.forEach(function (s) { content.appendChild(sectionNode(s, book.images, 1)); });
        if (book.notes.length) {
            content.appendChild(el('h2', 'hpv-fb2-notes-title', '注释'));
            book.notes.forEach(function (s) { content.appendChild(sectionNode(s, book.images, 2)); });
        }
        wrap.appendChild(content);
        ctx.root.appendChild(wrap);
        ctx.setFoot('FictionBook 2 · ' + book.sections.length + ' 个主章节'
            + (book.notes.length ? ' · ' + book.notes.length + ' 条注释' : '')
            + ' · ' + formatBytes(ctx.rec.blob.size));
    },
};

export default fb2;
