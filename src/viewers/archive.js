import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { mount, destroy } from '../mount.js';

const MAX_ENTRIES = 2000;

// 归档预览不绑后端：宿主通过 opts.archive = { list(rec), extract(rec, path) } 提供能力。
// 点击条目后，优先交给 opts.onOpen；没有 onOpen 就递归挂载一个内嵌预览。
export const archive = {
    async render(ctx) {
        const ad = ctx.opts.archive;
        if (!ad || typeof ad.list !== 'function' || typeof ad.extract !== 'function') {
            throw new Error('archive 模块需要 opts.archive = { list, extract }');
        }
        const all = await ad.list(ctx.rec);
        const entries = (Array.isArray(all) ? all : []).slice(0, MAX_ENTRIES);
        const wrap = el('div', 'hpv-archive');
        const head = el('div', 'hpv-archive-head');
        head.appendChild(el('strong', '', ctx.rec.name || '归档'));
        head.appendChild(el('span', 'hpv-archive-meta', entries.length + ' 个条目'
            + (all.length > MAX_ENTRIES ? '（只显示前 ' + MAX_ENTRIES + ' 个）' : '')));
        wrap.appendChild(head);
        const list = el('div', 'hpv-archive-list');
        const sub = el('div', 'hpv-archive-sub');
        let nested = null;

        function closeNested() {
            if (nested) { destroy(nested); nested = null; }
            sub.textContent = '';
            sub.hidden = true;
        }

        async function openEntry(e) {
            closeNested();
            let blob;
            try { blob = await ad.extract(ctx.rec, e.path); }
            catch (err) {
                list.appendChild(el('div', 'hpv-error', '抽取失败：' + (err && err.message || err)));
                return;
            }
            if (!(blob instanceof Blob)) {
                list.appendChild(el('div', 'hpv-error', '抽取结果不是 Blob'));
                return;
            }
            const name = e.path.split('/').pop() || e.path;
            if (typeof ctx.opts.onOpen === 'function') {
                await ctx.opts.onOpen({ name: name, size: blob.size, blob: blob }, e, ctx);
                return;
            }
            sub.hidden = false;
            const back = el('button', 'hpv-btn', '← 返回列表');
            back.type = 'button';
            back.addEventListener('click', closeNested);
            const box = el('div', 'hpv-archive-preview');
            sub.append(back, box);
            nested = box;
            await mount(box, { name: name, size: blob.size, blob: blob }, ctx.opts);
        }

        entries.forEach(function (e) {
            const row = el('button', 'hpv-archive-row' + (e.dir ? ' is-dir' : ''));
            row.type = 'button';
            row.appendChild(el('span', 'hpv-archive-name', e.path + (e.dir ? '/' : '')));
            if (!e.dir) row.appendChild(el('span', 'hpv-archive-size', formatBytes(e.size)));
            if (e.dir) row.disabled = true;
            else row.addEventListener('click', function () { openEntry(e); });
            list.appendChild(row);
        });
        wrap.append(list, sub);
        sub.hidden = true;
        ctx.root.appendChild(wrap);
        ctx.setFoot('归档 · ' + entries.length + ' 个条目 · 由宿主 adapter 解包');
        return closeNested;
    },
};

export default archive;
