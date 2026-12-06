import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { clampScale, fitScale, normalizePage, zoomPercent } from '../formats/pdf_util.js';

const MAX_BYTES = 50 * 1024 * 1024;
const PDFJS_URL = new URL('../vendor/pdfjs/pdf.min.js', import.meta.url).href;
const WORKER_URL = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;

let _pdfjsP = null;
function loadPdfjs() {
    if (!_pdfjsP) {
        _pdfjsP = import(PDFJS_URL).then(function (mod) {
            mod.GlobalWorkerOptions.workerSrc = WORKER_URL;
            return mod;
        }).catch(function (e) { _pdfjsP = null; throw e; });
    }
    return _pdfjsP;
}

function makeLinkService() {
    return {
        getDestinationHash: function () { return '#'; },
        getAnchorUrl: function () { return '#'; },
        addLinkAttributes: function (link, url, newWindow) {
            if (typeof url !== 'string' || !/^(https?:|mailto:)/i.test(url)) return;
            link.href = url;
            link.rel = 'noopener noreferrer';
            if (newWindow) link.target = '_blank';
        },
        goToDestination: function () {},
        executeNamedAction: function () {},
        executeSetOCGState: function () {},
        eventBus: null,
    };
}

export const pdf = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('PDF 超过 50MB，不预览');
        const pdfjs = await loadPdfjs();
        const data = new Uint8Array(await ctx.rec.blob.arrayBuffer());
        let doc;
        try {
            doc = await pdfjs.getDocument({ data: data, isEvalSupported: false, useSystemFonts: true }).promise;
        } catch (e) {
            if (e && (e.name === 'PasswordException' || e.code === 1)) throw new Error('PDF 已加密，当前不支持密码输入');
            throw new Error('PDF 解析失败：' + (e && e.message || e));
        }
        const total = doc.numPages;

        const wrap = el('div', 'hpv-pdf');
        const bar = el('div', 'hpv-pdf-bar');
        const prev = el('button', 'hpv-btn', '上一页');
        const next = el('button', 'hpv-btn', '下一页');
        const input = document.createElement('input');
        input.type = 'number'; input.min = '1'; input.max = String(total); input.value = '1';
        input.className = 'hpv-pdf-page';
        const totalLabel = el('span', 'hpv-pdf-total', '/ ' + total);
        const minus = el('button', 'hpv-btn', '−');
        const plus = el('button', 'hpv-btn', '+');
        const fit = el('button', 'hpv-btn', '适合宽度');
        const zoom = el('span', 'hpv-pdf-zoom', '100%');
        [prev, next, minus, plus, fit].forEach(b => { b.type = 'button'; });
        bar.append(prev, input, totalLabel, next, minus, zoom, plus, fit);
        const stage = el('div', 'hpv-pdf-stage');
        const pageBox = el('div', 'hpv-pdf-page-box');
        const canvas = document.createElement('canvas');
        canvas.className = 'hpv-pdf-canvas';
        pageBox.appendChild(canvas);
        stage.appendChild(pageBox);
        wrap.append(bar, stage);
        ctx.root.appendChild(wrap);

        let pageNo = 1;
        let scale = 1.25;
        let task = null;
        let destroyed = false;

        function setNav() {
            input.value = String(pageNo);
            prev.disabled = pageNo <= 1;
            next.disabled = pageNo >= total;
            zoom.textContent = zoomPercent(scale);
        }

        async function renderPage(n) {
            if (destroyed) return;
            pageNo = normalizePage(n, total);
            setNav();
            if (task) { try { task.cancel(); } catch (e) {} task = null; }
            const page = await doc.getPage(pageNo);
            if (destroyed) return;
            const base = page.getViewport({ scale: 1 });
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const view = page.getViewport({ scale: scale });
            const rv = page.getViewport({ scale: scale * dpr });
            canvas.width = Math.max(1, Math.floor(rv.width));
            canvas.height = Math.max(1, Math.floor(rv.height));
            canvas.style.width = Math.floor(view.width) + 'px';
            canvas.style.height = Math.floor(view.height) + 'px';
            pageBox.style.width = Math.floor(view.width) + 'px';
            pageBox.style.height = Math.floor(view.height) + 'px';
            const oldText = pageBox.querySelector('.hpv-pdf-text');
            if (oldText) oldText.remove();
            const c2d = canvas.getContext('2d', { alpha: false });
            c2d.fillStyle = '#fff';
            c2d.fillRect(0, 0, canvas.width, canvas.height);
            task = page.render({ canvasContext: c2d, viewport: rv });
            try {
                await task.promise;
            } catch (e) {
                if (e && e.name === 'RenderingCancelledException') return;
                throw e;
            }
            if (destroyed) return;
            task = null;
            try {
                if (typeof pdfjs.TextLayer === 'function') {
                    const layerDiv = el('div', 'hpv-pdf-text');
                    pageBox.appendChild(layerDiv);
                    const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layerDiv, viewport: view });
                    await layer.render();
                }
            } catch (e) { /* 文本层失败保留 Canvas */ }
            // 注释层：链接 / AcroForm。表单修改只存在 PDF.js 内存里，不写回文件。
            try {
                const oldAnnot = pageBox.querySelector('.hpv-pdf-annotations');
                if (oldAnnot) oldAnnot.remove();
                const annotations = await page.getAnnotations({ intent: 'display' });
                const annotDiv = el('div', 'annotationLayer hpv-pdf-annotations');
                pageBox.appendChild(annotDiv);
                if (typeof pdfjs.AnnotationLayer === 'function' && annotations.length) {
                    const layer = new pdfjs.AnnotationLayer({ div: annotDiv, page, viewport: view });
                    await layer.render({
                        annotations,
                        linkService: makeLinkService(),
                        renderForms: true,
                        imageResourcesPath: '',
                    });
                }
            } catch (e) { /* 注释层失败不影响页面 */ }
            ctx.setFoot('PDF · 第 ' + pageNo + ' / ' + total + ' 页 · ' + zoomPercent(scale)
                + ' · ' + formatBytes(ctx.rec.blob.size));
        }

        prev.addEventListener('click', function () { if (pageNo > 1) renderPage(pageNo - 1); });
        next.addEventListener('click', function () { if (pageNo < total) renderPage(pageNo + 1); });
        input.addEventListener('change', function () { renderPage(normalizePage(input.value, total)); });
        minus.addEventListener('click', function () { scale = clampScale(scale - 0.25); renderPage(pageNo); });
        plus.addEventListener('click', function () { scale = clampScale(scale + 0.25); renderPage(pageNo); });
        fit.addEventListener('click', async function () {
            const page = await doc.getPage(pageNo);
            scale = fitScale(stage.clientWidth, page.getViewport({ scale: 1 }).width, 24);
            renderPage(pageNo);
        });
        setNav();
        await renderPage(1);
        return function () {
            destroyed = true;
            if (task) { try { task.cancel(); } catch (e) {} }
            try { doc.destroy(); } catch (e) {}
            canvas.width = canvas.height = 0;
        };
    },
};

export default pdf;
