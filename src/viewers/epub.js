import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { readZip } from '../formats/zip.js';
import { parseEpub, inlineChapter, chapterTitles, parseChapterLayout } from '../formats/epub.js';
import { createMediaOverlay } from '../formats/epub_media.js';
import { makeCfi, parseCfi, pathOfNode, findNode, readCfi, saveCfi } from '../formats/epub_cfi.js';

const CFI_PREFIX = 'hhub-preview:epub:cfi:v1:';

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
        const moBtn = el('button', 'hpv-btn hpv-epub-mo-btn', '播放');
        moBtn.type = 'button';
        moBtn.hidden = true;
        const pos = el('span', 'hpv-epub-pos', '1 / ' + book.chapters.length);
        const cfiEl = el('span', 'hpv-epub-cfi', '');
        const cfiBtn = el('button', 'hpv-btn hpv-epub-cfi-btn', 'CFI');
        cfiBtn.type = 'button';
        cfiBtn.title = '复制当前 CFI';
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, select, moBtn, next, pos, cfiEl, cfiBtn);
        wrap.appendChild(nav);

        const stage = el('div', 'hpv-epub-stage');
        const frameWrap = el('div', 'hpv-epub-framewrap');
        const frame = document.createElement('iframe');
        frame.className = 'hpv-epub-frame';
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = book.meta.title;
        frameWrap.appendChild(frame);
        stage.appendChild(frameWrap);
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.className = 'hpv-epub-audio';
        wrap.appendChild(stage);
        wrap.appendChild(audio);
        wrap.appendChild(el('div', 'hpv-epub-note',
            'EPUB · 章节 XHTML 在无脚本 sandbox 中渲染；图片/字体仅 data: · 固定布局自动缩放'));
        ctx.root.appendChild(wrap);
        const overlay = createMediaOverlay({ audio, frame, moBtn, foot: ctx.foot, zip });

        const storage = ctx.opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        const saved = readCfi(ctx.rec, storage, CFI_PREFIX);
        let cur = 0;
        let showSeq = 0;
        let baseW = 0, baseH = 0;
        let pendingPath = '';

        function applyScale() {
            if (!baseW || !baseH) return;
            const aw = Math.max(120, stage.clientWidth - 4);
            const ah = Math.max(120, stage.clientHeight - 4);
            const scale = Math.min(aw / baseW, ah / baseH);
            frame.style.transform = 'scale(' + scale + ')';
            frameWrap.style.width = Math.round(baseW * scale) + 'px';
            frameWrap.style.height = Math.round(baseH * scale) + 'px';
        }
        function updateCfi(cfi) {
            cfiEl.textContent = cfi ? ('CFI ' + cfi.slice(11, 31) + (cfi.length > 31 ? '…' : '')) : '';
            cfiEl.title = cfi || '';
            cfiEl.dataset.cfi = cfi || '';
        }
        function storeChapterCfi() {
            const ch = book.chapters[cur];
            if (!ch) return;
            const cfi = makeCfi(cur, ch.idref || ch.id || '', '/4');
            saveCfi(ctx.rec, cfi, storage, CFI_PREFIX);
            updateCfi(cfi);
        }
        function scrollToPath(path) {
            if (!path || path === '/4') return;
            try { const n = findNode(frame.contentDocument, path); if (n && n.scrollIntoView) n.scrollIntoView({ block: 'start' }); }
            catch (e) { /* ignore */ }
        }
        function bindCfi() {
            let d = null;
            try { d = frame.contentDocument; } catch (e) { d = null; }
            if (!d || d.__hpvCfiBound) return;
            d.__hpvCfiBound = true;
            d.addEventListener('click', function (ev) {
                let n = ev.target;
                while (n && n.nodeType !== 1) n = n.parentNode;
                if (!n || !n.tagName) return;
                const ch = book.chapters[cur];
                const cfi = makeCfi(cur, ch.idref || ch.id || '', pathOfNode(n));
                saveCfi(ctx.rec, cfi, storage, CFI_PREFIX);
                updateCfi(cfi);
            }, true);
        }
        cfiBtn.addEventListener('click', function () {
            const cfi = cfiEl.dataset.cfi || '';
            if (!cfi) return;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(cfi).then(function () { ctx.setFoot('EPUB · CFI 已复制'); }).catch(function () { window.prompt('复制 CFI', cfi); });
                } else window.prompt('复制 CFI', cfi);
            } catch (e) { window.prompt('复制 CFI', cfi); }
        });
        window.addEventListener('resize', applyScale);

        async function show(i, restorePath) {
            cur = Math.max(0, Math.min(book.chapters.length - 1, i));
            const my = ++showSeq;
            overlay.stop();
            select.value = String(cur);
            pos.textContent = (cur + 1) + ' / ' + book.chapters.length;
            prev.disabled = cur === 0;
            next.disabled = cur === book.chapters.length - 1;
            pendingPath = restorePath || '';
            storeChapterCfi();
            try {
                const raw = await zip.text(book.chapters[cur].path);
                const info = parseChapterLayout(raw, book.chapters[cur].layout);
                const fixed = info.layout === 'pre-paginated'
                    && (book.chapters[cur].layoutExplicit || info.layoutExplicit || info.viewport || info.fixedHint);
                const vp = info.viewport || { width: 600, height: 800 };
                if (fixed) {
                    baseW = vp.width; baseH = vp.height;
                    frame.classList.add('is-fixed');
                    frame.style.width = baseW + 'px';
                    frame.style.height = baseH + 'px';
                    frame.style.transformOrigin = 'top left';
                    frameWrap.style.width = baseW + 'px';
                    frameWrap.style.height = baseH + 'px';
                } else {
                    baseW = 0; baseH = 0;
                    frame.classList.remove('is-fixed');
                    frame.style.width = '100%';
                    frame.style.height = '100%';
                    frame.style.transform = '';
                    frameWrap.style.width = '100%';
                    frameWrap.style.height = '100%';
                }
                const html = await inlineChapter(zip, book.chapters[cur], fixed ? { fixed: vp } : null);
                if (my !== showSeq) return;
                frame.srcdoc = html;
                ctx.setFoot('EPUB · ' + book.meta.title + ' · 第 ' + (cur + 1) + ' / '
                    + book.chapters.length + ' 章' + (fixed ? ' · 固定布局 ' + vp.width + '×' + vp.height : '')
                    + ' · ' + formatBytes(ctx.rec.blob.size));
                requestAnimationFrame(applyScale);
            } catch (e) {
                frame.srcdoc = '';
                ctx.setFoot('EPUB · 章节渲染失败：' + (e && e.message || e));
            }
        }
        frame.addEventListener('load', async function () {
            const my = showSeq;
            const ch = book.chapters[cur];
            bindCfi();
            if (pendingPath) { scrollToPath(pendingPath); pendingPath = ''; }
            try { await overlay.setup(ch); } catch (e) { /* overlay 失败不影响正文 */ }
            if (my !== showSeq) return;
            bindCfi();
            const pairs = overlay.pairs();
            if (pairs.length) {
                let d = null;
                try { d = frame.contentDocument; } catch (e) { d = null; }
                if (d) {
                    pairs.forEach(function (p) {
                        const n = d.getElementById(p.frag);
                        if (n && !n.__hpvMoBound) {
                            n.__hpvMoBound = true;
                            n.addEventListener('click', function () { overlay.seekTo(p.begin); });
                        }
                    });
                    ctx.setFoot('EPUB · 媒体叠加（' + pairs.length + ' 段，点句子跳转 / 播放同步高亮）');
                }
            }
        });

        prev.addEventListener('click', function () { show(cur - 1); });
        next.addEventListener('click', function () { show(cur + 1); });
        select.addEventListener('change', function () { show(Number(select.value) || 0); });
        await show(saved && saved.index < book.chapters.length ? saved.index : 0, saved ? saved.path : '');
        return function () {
            overlay.stop();
            window.removeEventListener('resize', applyScale);
            frame.removeAttribute('srcdoc');
        };
    },
};

export default epub;
