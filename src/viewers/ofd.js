import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { readZip } from '../formats/zip.js';
import { parseOfdCatalog, parseOfdDocument, parseOfdResources, parsePageInfo } from '../formats/ofd.js';

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_PAGES = 100;
const MAX_OBJECTS = 5000;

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
function mimeOf(name) {
    const e = String(name || '').toLowerCase().split('.').pop();
    return e === 'jpg' || e === 'jpeg' ? 'image/jpeg' : (e === 'svg' ? 'image/svg+xml' : (e === 'gif' ? 'image/gif' : (e === 'webp' ? 'image/webp' : 'image/png')));
}
function mimeFromBytes(bytes) {
    if (!bytes || bytes.length < 4) return '';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
    if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    return '';
}
async function textOr(zip, path) {
    try { return await zip.text(path); } catch (e) { return ''; }
}

export const ofd = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('OFD 超过 100MB，不预览');
        const zip = await readZip(ctx.rec.blob);
        const cat = parseOfdCatalog(await textOr(zip, 'OFD.xml'));
        if (!cat.docRoot) throw new Error('OFD.xml 没有 DocRoot');
        const docPath = cat.docRoot.replace(/^\/+/, '');
        const doc = parseOfdDocument(await textOr(zip, docPath));
        if (!doc.pages.length) throw new Error('OFD 没有页面');
        const baseDir = dirOf(docPath);
        const resourcePaths = new Map();
        for (const rel of [doc.publicRes, doc.documentRes]) {
            if (!rel) continue;
            const rp = join(baseDir, rel);
            try {
                const r = parseOfdResources(await textOr(zip, rp));
                for (const [id, file] of Object.entries(r.medias || {})) {
                    resourcePaths.set(id, join(join(dirOf(rp), r.baseLoc), file));
                }
            } catch (e) { /* 资源索引坏了不阻塞页面 */ }
        }
        const templatePaths = new Map();
        for (const [id, rel] of Object.entries(doc.templatePages || {})) templatePaths.set(id, join(baseDir, rel));
        const pages = doc.pages.slice(0, MAX_PAGES);

        const wrap = el('div', 'hpv-ofd');
        const bar = el('div', 'hpv-ofd-bar');
        bar.appendChild(el('div', 'hpv-ofd-title', cat.title || ctx.rec.name || 'OFD 文档'));
        bar.appendChild(el('div', 'hpv-ofd-meta', doc.pages.length + ' 页 · '
            + Math.round(doc.width) + '×' + Math.round(doc.height) + ' mm'));
        wrap.appendChild(bar);
        const stage = el('div', 'hpv-ofd-stage');
        wrap.appendChild(stage);
        const nav = el('div', 'hpv-ofd-nav');
        const prev = el('button', 'hpv-btn', '上一页');
        const next = el('button', 'hpv-btn', '下一页');
        const pos = el('span', 'hpv-ofd-pos', '1 / ' + pages.length);
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, pos, next);
        wrap.appendChild(nav);
        ctx.root.appendChild(wrap);

        const urls = [];
        const cache = new Map();
        let cur = 0;
        let ro = null;
        const pageEl = el('div', 'hpv-ofd-page');
        stage.appendChild(pageEl);

        async function assetUrl(rid) {
            if (cache.has(rid)) return cache.get(rid);
            const path = resourcePaths.get(rid) || join(baseDir, rid);
            const name = zip.find(path) || zip.find(rid);
            if (!name) return '';
            try {
                const bytes = await zip.bytes(name);
                const mime = mimeFromBytes(bytes) || mimeOf(path);
                const u = URL.createObjectURL(new Blob([bytes], { type: mime }));
                urls.push(u); cache.set(rid, u);
                return u;
            } catch (e) { return ''; }
        }

        async function draw(i) {
            cur = Math.max(0, Math.min(pages.length - 1, i));
            const p = pages[cur];
            const pagePath = join(baseDir, p.baseLoc);
            let info;
            try { info = parsePageInfo(await textOr(zip, pagePath), { width: p.width, height: p.height }); }
            catch (e) { pageEl.textContent = ''; pageEl.appendChild(el('div', 'hpv-error', '页面解析失败：' + (e && e.message || e))); return; }
            const w = info.width || p.width || doc.width;
            const h = info.height || p.height || doc.height;
            const background = [];
            const foreground = [];
            for (const t of info.templates || []) {
                const tplPath = templatePaths.get(t.id);
                if (!tplPath) continue;
                try {
                    const tpl = parsePageInfo(await textOr(zip, tplPath), { width: w, height: h });
                    if (String(t.zOrder).toLowerCase() === 'foreground') foreground.push(...tpl.objects);
                    else background.push(...tpl.objects);
                } catch (e) { /* 模板坏了不阻塞正文 */ }
            }
            const drawObjects = background.concat(info.objects, foreground);
            pageEl.style.aspectRatio = w + ' / ' + h;
            pageEl.textContent = '';
            const layer = el('div', 'hpv-ofd-layer');
            pageEl.appendChild(layer);
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('class', 'hpv-ofd-svg');
            svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
            svg.setAttribute('preserveAspectRatio', 'none');
            layer.appendChild(svg);
            let objects = 0;
            for (const o of drawObjects) {
                if (objects++ >= MAX_OBJECTS) break;
                const b = o.box;
                if (o.kind === 'text') {
                    for (const c of o.codes) {
                        const t = el('div', 'hpv-ofd-text', c.text);
                        t.style.left = 'calc(var(--ofd-s) * ' + (b.x + c.x) + ' * 1px)';
                        t.style.top = 'calc(var(--ofd-s) * ' + (b.y + c.y - c.size) + ' * 1px)';
                        t.style.fontSize = 'calc(var(--ofd-s) * ' + c.size + ' * 1px)';
                        t.style.color = c.color || '#000';
                        layer.appendChild(t);
                    }
                } else if (o.kind === 'path') {
                    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    path.setAttribute('d', o.d);
                    path.setAttribute('fill', o.fill || 'none');
                    path.setAttribute('stroke', o.stroke || 'none');
                    path.setAttribute('stroke-width', String(o.lineWidth || 0));
                    if (o.box.x || o.box.y) path.setAttribute('transform', 'translate(' + o.box.x + ' ' + o.box.y + ')');
                    svg.appendChild(path);
                } else if (o.kind === 'image') {
                    const u = await assetUrl(o.resourceId);
                    if (!u) continue;
                    const img = el('img', 'hpv-ofd-img');
                    img.src = u;
                    img.alt = o.resourceId;
                    img.style.left = 'calc(var(--ofd-s) * ' + b.x + ' * 1px)';
                    img.style.top = 'calc(var(--ofd-s) * ' + b.y + ' * 1px)';
                    img.style.width = 'calc(var(--ofd-s) * ' + b.w + ' * 1px)';
                    img.style.height = 'calc(var(--ofd-s) * ' + b.h + ' * 1px)';
                    layer.appendChild(img);
                }
            }
            function setScale() {
                const width = pageEl.clientWidth || stage.clientWidth || 1;
                pageEl.style.setProperty('--ofd-s', String(width / w));
            }
            setScale();
            if (!ro && typeof ResizeObserver === 'function') {
                ro = new ResizeObserver(setScale);
                ro.observe(pageEl);
            }
            pos.textContent = (cur + 1) + ' / ' + pages.length;
            ctx.setFoot('OFD · ' + pages.length + ' 页 · ' + Math.round(w) + '×' + Math.round(h)
                + ' mm · ' + formatBytes(ctx.rec.blob.size));
        }

        prev.addEventListener('click', function () { draw(cur - 1); });
        next.addEventListener('click', function () { draw(cur + 1); });
        await draw(0);
        return function () {
            if (ro) ro.disconnect();
            urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
            urls.length = 0;
        };
    },
};

export default ofd;
