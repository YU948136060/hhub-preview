import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { buildMobiBook } from '../formats/mobi_book.js';
import { buildSectionDoc } from '../formats/mobi_html.js';

const MAX_BYTES = 100 * 1024 * 1024;
const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

function withCsp(html) {
    const meta = '<meta http-equiv="Content-Security-Policy" content="' + CSP + '">';
    return String(html).replace(/<head(\s[^>]*)?>/i, function (m) { return m + meta; });
}

export const mobi = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('MOBI/AZW3 超过 100MB，不预览');
        const bytes = new Uint8Array(await ctx.rec.blob.arrayBuffer());
        const book = buildMobiBook(bytes);
        if (!book.sections.length) throw new Error('MOBI 里没有可显示章节');
        if (!book.fixed && !book.sections.some(s => s.bytes)) throw new Error('MOBI 里没有文本');

        const wrap = el('div', 'hpv-mobi');
        const head = el('div', 'hpv-mobi-head');
        head.appendChild(el('h2', 'hpv-mobi-title', book.title || ctx.rec.name || 'MOBI'));
        if (book.author) head.appendChild(el('div', 'hpv-mobi-creator', book.author));
        const meta = [String(book.format || 'MOBI').toUpperCase(), book.sections.length + ' 节',
            formatBytes(ctx.rec.blob.size)];
        head.appendChild(el('div', 'hpv-mobi-meta', meta.join(' · ')));
        wrap.appendChild(head);

        const nav = el('div', 'hpv-mobi-nav');
        const prev = el('button', 'hpv-btn', '上一节');
        const next = el('button', 'hpv-btn', '下一节');
        const select = document.createElement('select');
        select.className = 'hpv-mobi-select';
        book.sections.forEach(function (s, i) {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = s.title || ('第 ' + (i + 1) + ' 节');
            select.appendChild(o);
        });
        const pos = el('span', 'hpv-mobi-pos', '1 / ' + book.sections.length);
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, select, next, pos);
        wrap.appendChild(nav);

        const stage = el('div', 'hpv-mobi-stage');
        const frame = document.createElement('iframe');
        frame.className = 'hpv-mobi-frame';
        frame.setAttribute('sandbox', '');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = book.title || 'MOBI';
        stage.appendChild(frame);
        wrap.appendChild(stage);
        wrap.appendChild(el('div', 'hpv-mobi-note',
            'KF8/MOBI 6 · 章节 HTML 在无脚本 sandbox 中渲染；图片/字体仅 data: · 不联网'));
        ctx.root.appendChild(wrap);

        let cur = 0;
        function show(i) {
            cur = Math.max(0, Math.min(book.sections.length - 1, i));
            select.value = String(cur);
            pos.textContent = (cur + 1) + ' / ' + book.sections.length;
            prev.disabled = cur === 0;
            next.disabled = cur === book.sections.length - 1;
            try {
                const doc = buildSectionDoc(book, book.sections[cur], {});
                frame.srcdoc = withCsp(doc);
                ctx.setFoot('MOBI · ' + (book.title || '') + ' · 第 ' + (cur + 1) + ' / '
                    + book.sections.length + ' 节 · ' + formatBytes(ctx.rec.blob.size));
            } catch (e) {
                frame.srcdoc = '';
                ctx.setFoot('MOBI · 章节渲染失败：' + (e && e.message || e));
            }
        }
        prev.addEventListener('click', function () { show(cur - 1); });
        next.addEventListener('click', function () { show(cur + 1); });
        select.addEventListener('change', function () { show(Number(select.value) || 0); });
        show(0);
        return function () { frame.removeAttribute('srcdoc'); };
    },
};

export default mobi;
