import { el } from '../dom.js';
import { formatBytes } from '../classify.js';

export const image = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const url = URL.createObjectURL(ctx.rec.blob);
        const img = el('img', 'hpv-image');
        img.alt = ctx.rec.name || '图片';
        img.decoding = 'async';
        img.src = url;
        img.addEventListener('error', () => {
            ctx.root.textContent = '';
            ctx.root.appendChild(el('div', 'hpv-error', '图片解码失败'));
        }, { once: true });
        ctx.root.appendChild(img);
        if (ctx.rec.size) ctx.setFoot(`图片 · ${formatBytes(ctx.rec.size)}`);
        return () => URL.revokeObjectURL(url);
    },
};

export default image;
