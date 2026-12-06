import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { buildMobiBook } from '../formats/mobi_book.js';
import { buildSectionDoc, buildSpreadDoc } from '../formats/mobi_html.js';
import { buildPairs, pairOf, pairText } from '../formats/mobi_spread.js';
import { readProgress, saveProgress } from '../formats/mobi_progress.js';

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

        const wrap = el('div', 'hpv-mobi');
        const head = el('div', 'hpv-mobi-head');
        head.appendChild(el('h2', 'hpv-mobi-title', book.title || ctx.rec.name || 'MOBI'));
        if (book.author) head.appendChild(el('div', 'hpv-mobi-creator', book.author));
        const meta = [String(book.format || 'MOBI').toUpperCase(), book.sections.length + ' 节',
            formatBytes(ctx.rec.blob.size)];
        if (book.fixed) meta.push('固定布局 ' + book.fixed.width + '×' + book.fixed.height);
        head.appendChild(el('div', 'hpv-mobi-meta', meta.join(' · ')));
        wrap.appendChild(head);

        const nav = el('div', 'hpv-mobi-nav');
        const prev = el('button', 'hpv-btn', '上一页');
        const next = el('button', 'hpv-btn', '下一页');
        const select = document.createElement('select');
        select.className = 'hpv-mobi-select';
        book.sections.forEach(function (s, i) {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = s.title || ('第 ' + (i + 1) + ' 节');
            select.appendChild(o);
        });
        const pos = el('span', 'hpv-mobi-pos', '1 / ' + book.sections.length);
        const spread = el('button', 'hpv-btn', '双页');
        spread.type = 'button';
        spread.hidden = !book.fixed;
        prev.type = 'button'; next.type = 'button';
        nav.append(prev, select, next, pos, spread);
        wrap.appendChild(nav);

        const stage = el('div', 'hpv-mobi-stage');
        const frameWrap = el('div', 'hpv-mobi-framewrap');
        const frame = document.createElement('iframe');
        frame.className = 'hpv-mobi-frame';
        // 需要 allow-same-origin 才能读 iframe contentDocument 做固定布局缩放/区域放大；
        // 章节 HTML 已消毒且 CSP default-src 'none'，无脚本。
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = book.title || 'MOBI';
        frameWrap.appendChild(frame);
        stage.appendChild(frameWrap);
        wrap.appendChild(stage);
        wrap.appendChild(el('div', 'hpv-mobi-note',
            'MOBI 6 / KF8 · 章节 HTML 在无脚本 sandbox 中渲染；图片/字体仅 data: · 固定布局自动缩放'));

        const mag = el('div', 'hpv-mobi-magnify');
        mag.hidden = true;
        const magBar = el('div', 'hpv-mobi-magnify-bar');
        magBar.appendChild(el('span', 'hpv-mobi-magnify-title', '区域放大'));
        const magClose = el('button', 'hpv-btn hpv-mobi-magnify-close', '关闭');
        magClose.type = 'button';
        magBar.appendChild(magClose);
        const magBody = el('div', 'hpv-mobi-magnify-body');
        mag.append(magBar, magBody);
        wrap.appendChild(mag);

        ctx.root.appendChild(wrap);

        let spreadOn = !!book.spreadDefault;
        let pairs = buildPairs(book, spreadOn);
        if (!pairs.some(p => p.length > 1)) { spreadOn = false; pairs = buildPairs(book, false); }
        const storage = ctx.opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        const saved = readProgress(ctx.rec, storage);
        const restored = saved && saved.section < book.sections.length ? saved.section : -1;
        let cur = 0;
        let baseW = 0, baseH = 0;

        function applyScale() {
            if (!book.fixed || !baseW || !baseH) { frame.style.transform = ''; return; }
            const aw = Math.max(120, stage.clientWidth - 20);
            const ah = Math.max(120, stage.clientHeight - 20);
            const scale = Math.min(aw / baseW, ah / baseH);
            frame.style.transform = 'scale(' + scale + ')';
            frameWrap.style.width = Math.round(baseW * scale) + 'px';
            frameWrap.style.height = Math.round(baseH * scale) + 'px';
        }

        function show(pairIndex) {
            cur = Math.max(0, Math.min(pairs.length - 1, pairIndex));
            const pair = pairs[cur];
            const left = pair[0];
            const right = pair.length > 1 ? pair[1] : -1;
            saveProgress(ctx.rec, left, '', storage);
            select.value = String(left);
            pos.textContent = pairText(pair, book.sections.length);
            prev.disabled = cur === 0;
            next.disabled = cur === pairs.length - 1;
            try {
                let html;
                if (book.fixed) {
                    baseW = book.fixed.width * (pair.length > 1 ? 2 : 1) + (pair.length > 1 ? 8 : 0);
                    baseH = book.fixed.height;
                    frame.classList.add('is-fixed');
                    frame.style.width = baseW + 'px';
                    frame.style.height = baseH + 'px';
                    frame.style.transformOrigin = 'top left';
                    html = pair.length > 1
                        ? buildSpreadDoc(book, book.sections[left], book.sections[right])
                        : buildSectionDoc(book, book.sections[left], {});
                } else {
                    baseW = 0; baseH = 0;
                    frame.classList.remove('is-fixed');
                    frame.style.width = '100%';
                    frame.style.height = '100%';
                    frame.style.transform = '';
                    frameWrap.style.width = '100%';
                    frameWrap.style.height = '100%';
                    html = buildSectionDoc(book, book.sections[left], {});
                }
                frame.srcdoc = withCsp(html);
                requestAnimationFrame(applyScale);
                ctx.setFoot('MOBI · ' + (book.title || '') + ' · ' + pairText(pair, book.sections.length)
                    + ' · ' + formatBytes(ctx.rec.blob.size));
            } catch (e) {
                frame.srcdoc = '';
                ctx.setFoot('MOBI · 章节渲染失败：' + (e && e.message || e));
            }
        }

        function closeMagnify() {
            mag.hidden = true;
            magBody.textContent = '';
        }
        function openMagnify(targetId, sourceNode) {
            let d = null;
            try { d = frame.contentDocument; } catch (e) { d = null; }
            if (!d) return;
            const target = targetId ? d.getElementById(targetId) : null;
            const node = target || sourceNode;
            if (!node) return;
            const clone = node.cloneNode(true);
            clone.removeAttribute('id');
            clone.style.display = 'block';
            clone.style.position = 'relative';
            clone.style.left = '0';
            clone.style.top = '0';
            magBody.textContent = '';
            magBody.appendChild(clone);
            mag.hidden = false;
        }
        function openPanelZoom(panelNode) {
            let d = null;
            try { d = frame.contentDocument; } catch (e) { d = null; }
            if (!d) return;
            const page = panelNode.closest('.fp-mobi-fixed-page, #hhub-fixed-page');
            if (!page) return;
            const w = book.fixed ? book.fixed.width : page.offsetWidth;
            const h = book.fixed ? book.fixed.height : page.offsetHeight;
            const left = panelNode.offsetLeft || 0, top = panelNode.offsetTop || 0;
            const clone = page.cloneNode(true);
            clone.style.position = 'absolute';
            clone.style.left = '0';
            clone.style.top = '0';
            clone.style.width = w + 'px';
            clone.style.height = h + 'px';
            const box = el('div', 'hpv-mobi-magnify-zoom');
            box.style.width = (w * 2) + 'px';
            box.style.height = (h * 2) + 'px';
            box.appendChild(clone);
            magBody.textContent = '';
            magBody.appendChild(box);
            mag.hidden = false;
            box.scrollLeft = Math.max(0, left * 2 - 40);
            box.scrollTop = Math.max(0, top * 2 - 40);
        }
        function bindMagnify() {
            let d = null;
            try { d = frame.contentDocument; } catch (e) { d = null; }
            if (!d || !d.body) return;
            d.querySelectorAll('[data-app-amzn-magnify]').forEach(function (a) {
                if (a.__hpvMagBound) return;
                a.__hpvMagBound = true;
                a.addEventListener('click', function (ev) {
                    ev.preventDefault();
                    let data = null;
                    try { data = JSON.parse(a.getAttribute('data-app-amzn-magnify') || '{}'); } catch (e) { data = null; }
                    if (data && data.targetId) openMagnify(data.targetId, a);
                    else openMagnify('', a);
                });
            });
            d.querySelectorAll('.panel').forEach(function (p) {
                if (p.__hpvMagBound) return;
                p.__hpvMagBound = true;
                p.addEventListener('click', function (ev) { ev.preventDefault(); openPanelZoom(p); });
            });
        }
        frame.addEventListener('load', bindMagnify);
        magClose.addEventListener('click', closeMagnify);

        prev.addEventListener('click', function () { show(cur - 1); });
        next.addEventListener('click', function () { show(cur + 1); });
        select.addEventListener('change', function () { show(pairOf(pairs, Number(select.value) || 0)); });
        spread.addEventListener('click', function () {
            const section = pairs[cur][0];
            spreadOn = !spreadOn;
            pairs = buildPairs(book, spreadOn);
            spread.textContent = spreadOn ? '单页' : '双页';
            show(pairOf(pairs, section));
        });
        if (book.fixed && spreadOn) spread.textContent = '单页';
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () { applyScale(); }) : null;
        if (ro) ro.observe(stage);
        show(restored >= 0 ? pairOf(pairs, restored) : 0);
        return function () {
            if (ro) ro.disconnect();
            frame.removeAttribute('srcdoc');
        };
    },
};

export default mobi;
