import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseIcns } from '../formats/icns.js';

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_TIFF_PAGES = 20;
const UTIF_URL = new URL('../vendor/UTIF.js', import.meta.url).href;

function loadUtif() {
    if (window.UTIF) return Promise.resolve(window.UTIF);
    return new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = UTIF_URL;
        s.async = true;
        s.onload = function () { window.UTIF ? resolve(window.UTIF) : reject(new Error('UTIF 未挂到 window')); };
        s.onerror = function () { reject(new Error('TIFF 解码器加载失败')); };
        document.head.appendChild(s);
    });
}

export const raster = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('图片超过 50MB，不预览');
        const ext = String(ctx.rec.name || '').toLowerCase().split('.').pop();
        const urls = [];
        const cleanup = function () { urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} }); };
        try {
            if (ext === 'icns') {
                const data = parseIcns(new Uint8Array(await ctx.rec.blob.arrayBuffer()));
                const wrap = el('div', 'hpv-raster');
                const bar = el('div', 'hpv-raster-bar');
                bar.appendChild(el('div', 'hpv-raster-title', 'ICNS 图标 · ' + data.images.length + ' 个尺寸'));
                bar.appendChild(el('div', 'hpv-raster-meta', formatBytes(ctx.rec.blob.size)));
                wrap.appendChild(bar);
                const main = el('div', 'hpv-raster-main');
                const img = el('img', 'hpv-raster-img');
                main.appendChild(img);
                wrap.appendChild(main);
                const sizes = el('div', 'hpv-raster-sizes');
                data.images.forEach(function (x, i) {
                    const u = URL.createObjectURL(new Blob([x.bytes], { type: x.mime }));
                    urls.push(u);
                    const b = el('button', 'hpv-raster-size' + (i === 0 ? ' is-active' : ''), x.width + '×' + x.height);
                    b.type = 'button';
                    b.addEventListener('click', function () {
                        img.src = u;
                        sizes.querySelectorAll('.hpv-raster-size').forEach(n => n.classList.remove('is-active'));
                        b.classList.add('is-active');
                    });
                    sizes.appendChild(b);
                });
                img.src = urls[0];
                img.alt = 'ICNS 图标';
                wrap.appendChild(sizes);
                ctx.root.appendChild(wrap);
                ctx.setFoot('ICNS · ' + data.images.length + ' 个尺寸 · 本地解析（PNG/JPEG chunk）');
            } else {
                await renderTiff(ctx);
            }
        } catch (e) {
            cleanup();
            throw e;
        }
        return cleanup;
    },
};

async function renderTiff(ctx) {
    const wrap = el('div', 'hpv-raster');
    const bar = el('div', 'hpv-raster-bar');
    bar.appendChild(el('div', 'hpv-raster-title', 'TIFF 图片'));
    const meta = el('div', 'hpv-raster-meta', '正在解码…');
    bar.appendChild(meta);
    wrap.appendChild(bar);
    const stage = el('div', 'hpv-raster-stage');
    wrap.appendChild(stage);
    const pages = el('div', 'hpv-raster-pages');
    wrap.appendChild(pages);
    ctx.root.appendChild(wrap);

    const UTIF = await loadUtif();
    const buf = await ctx.rec.blob.arrayBuffer();
    let ifds;
    try { ifds = UTIF.decode(buf); }
    catch (e) { throw new Error('TIFF 解码失败：' + (e && e.message || e)); }
    if (!ifds || !ifds.length) throw new Error('TIFF 里没有图像');
    const n = Math.min(ifds.length, MAX_TIFF_PAGES);
    meta.textContent = n + ' 页 · ' + formatBytes(ctx.rec.blob.size);
    const canvas = el('canvas', 'hpv-raster-canvas');
    stage.appendChild(canvas);
    let cur = 0;
    function draw(i) {
        try {
            UTIF.decodeImage(buf, ifds[i]);
            const rgba = UTIF.toRGBA8(ifds[i]);
            canvas.width = ifds[i].width;
            canvas.height = ifds[i].height;
            const c2d = canvas.getContext('2d');
            c2d.putImageData(new ImageData(new Uint8ClampedArray(rgba), ifds[i].width, ifds[i].height), 0, 0);
            meta.textContent = (i + 1) + ' / ' + n + ' 页 · ' + ifds[i].width + '×' + ifds[i].height
                + ' · ' + formatBytes(ctx.rec.blob.size);
        } catch (e) {
            stage.appendChild(el('div', 'hpv-error', 'TIFF 第 ' + (i + 1) + ' 页解码失败：' + (e && e.message || e)));
        }
    }
    if (n > 1) {
        const prev = el('button', 'hpv-btn', '上一页');
        const next = el('button', 'hpv-btn', '下一页');
        prev.type = 'button'; next.type = 'button';
        prev.addEventListener('click', function () { cur = (cur - 1 + n) % n; draw(cur); });
        next.addEventListener('click', function () { cur = (cur + 1) % n; draw(cur); });
        pages.append(prev, next);
    }
    draw(0);
    ctx.setFoot('TIFF · UTIF.js（MIT，本地解码）· 不上传');
}

export default raster;
