import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { readZip } from '../formats/zip.js';
import { parseEpub, inlineChapter, chapterTitles } from '../formats/epub.js';

export const epub = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const zip = await readZip(ctx.rec.blob);
        const book = await parseEpub(zip);
        await chapterTitles(zip, book.chapters);

        const wrap = el('div', 'hpv-epub');
        const head = el('div', 'hpv-epub-head');
        head.appendChild(el('h2', 'hpv-epub-title', book.meta.title));
        if (book.meta.creator) head.appendChild(el('div', 'hpv-epub-creator', book.meta.creator));
        head.appendChild(el('div', 'hpv-epub-meta', [
            'EPUB', book.chapters.length + ' 章', book.meta.language || '',
            formatBytes(ctx.rec.blob.size),
        ].filter(Boolean).join(' · ')));
        wrap.appendChild(head);

        const nav = el('div', 'hpv-epub-nav');
        const prev = el('button', 'hpv-btn', '上一章');
        const next = el('button', 'hpv-btn', '下一章');
        const select = document.createElement('select');
        select.className = 'hpv-epub-select';
        book.chapters.forEach(function (c, i) {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = c.title || ('第 ' + (i + 1) + ' 章');
            select.appendChild(o);
        });
        const pos = el('span', 'hpv-epub-pos', '1 / ' + book.chapters.length);
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, select, next, pos);
        wrap.appendChild(nav);

        const stage = el('div', 'hpv-epub-stage');
        const frame = document.createElement('iframe');
        frame.className = 'hpv-epub-frame';
        frame.setAttribute('sandbox', '');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = book.meta.title;
        stage.appendChild(frame);
        wrap.appendChild(stage);
        wrap.appendChild(el('div', 'hpv-epub-note',
            'EPUB · 章节 XHTML 在无脚本 sandbox 中渲染；图片/字体仅 data: · 不联网'));
        ctx.root.appendChild(wrap);

        let cur = 0;
        async function show(i) {
            cur = Math.max(0, Math.min(book.chapters.length - 1, i));
            select.value = String(cur);
            pos.textContent = (cur + 1) + ' / ' + book.chapters.length;
            prev.disabled = cur === 0;
            next.disabled = cur === book.chapters.length - 1;
            try {
                frame.srcdoc = await inlineChapter(zip, book.chapters[cur]);
                ctx.setFoot('EPUB · ' + book.meta.title + ' · 第 ' + (cur + 1) + ' / '
                    + book.chapters.length + ' 章 · ' + formatBytes(ctx.rec.blob.size));
            } catch (e) {
                frame.srcdoc = '';
                ctx.setFoot('EPUB · 章节渲染失败：' + (e && e.message || e));
            }
        }
        prev.addEventListener('click', function () { show(cur - 1); });
        next.addEventListener('click', function () { show(cur + 1); });
        select.addEventListener('change', function () { show(Number(select.value) || 0); });
        await show(0);
        return function () { frame.removeAttribute('srcdoc'); };
    },
};

export default epub;
