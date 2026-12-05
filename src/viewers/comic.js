import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { readZip } from '../formats/zip.js';
import { comicPages, comicMime } from '../formats/comic.js';

const MAX_PAGES = 500;

export const comic = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const zip = await readZip(ctx.rec.blob);
        const all = comicPages(zip.names);
        if (!all.length) throw new Error('CBZ 里没有图片页面');
        const pages = all.slice(0, MAX_PAGES);

        const wrap = el('div', 'hpv-comic');
        wrap.tabIndex = 0;
        const head = el('div', 'hpv-comic-head');
        head.appendChild(el('strong', '', ctx.rec.name || 'CBZ'));
        head.appendChild(el('span', 'hpv-comic-meta', pages.length + ' 页'
            + (all.length > MAX_PAGES ? '（只显示前 ' + MAX_PAGES + ' 页）' : '')));
        wrap.appendChild(head);

        const stage = el('div', 'hpv-comic-stage');
        const img = el('img', 'hpv-comic-img');
        img.alt = '漫画页';
        stage.appendChild(img);
        wrap.appendChild(stage);

        const nav = el('div', 'hpv-comic-nav');
        const prev = el('button', 'hpv-btn', '上一页');
        const next = el('button', 'hpv-btn', '下一页');
        const pos = el('span', 'hpv-comic-pos', '1 / ' + pages.length);
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, pos, next);
        wrap.appendChild(nav);
        ctx.root.appendChild(wrap);

        let idx = 0;
        let url = '';
        async function show(i) {
            idx = Math.max(0, Math.min(pages.length - 1, i));
            const name = pages[idx];
            const bytes = await zip.bytes(name);
            const old = url;
            url = URL.createObjectURL(new Blob([bytes], { type: comicMime(name) }));
            img.src = url;
            if (old) { try { URL.revokeObjectURL(old); } catch (e) {} }
            pos.textContent = (idx + 1) + ' / ' + pages.length;
            prev.disabled = idx === 0;
            next.disabled = idx === pages.length - 1;
            ctx.setFoot('CBZ · ' + pages.length + ' 页 · ' + formatBytes(ctx.rec.blob.size));
        }
        prev.addEventListener('click', function () { show(idx - 1); });
        next.addEventListener('click', function () { show(idx + 1); });
        wrap.addEventListener('keydown', function (ev) {
            if (ev.key === 'ArrowLeft') { ev.preventDefault(); show(idx - 1); }
            else if (ev.key === 'ArrowRight' || ev.key === ' ') { ev.preventDefault(); show(idx + 1); }
        });
        await show(0);
        return function () {
            if (url) { try { URL.revokeObjectURL(url); } catch (e) {} url = ''; }
            img.removeAttribute('src');
        };
    },
};

export default comic;
