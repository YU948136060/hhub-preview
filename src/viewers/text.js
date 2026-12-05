import { el, MAX_TEXT_BYTES } from '../dom.js';
import { formatBytes } from '../classify.js';

export const text = {
    async render(ctx) {
        const blob = ctx.rec.blob;
        if (!blob) throw new Error('缺少文件内容（rec.blob）');
        const max = Number(ctx.opts.maxTextBytes) || MAX_TEXT_BYTES;
        if (blob.size > max) throw new Error(`文本超过 ${formatBytes(max)}，不预览`);
        const body = el('pre', 'hpv-text');
        body.textContent = await blob.text();
        ctx.root.appendChild(body);
        ctx.setFoot(`${ctx.kind === 'code' ? '代码' : '文本'} · ${formatBytes(blob.size)}`);
    },
};

export default text;
