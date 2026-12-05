import { el, MAX_TEXT_BYTES } from '../dom.js';
import { formatBytes } from '../classify.js';

/** 校验大小并读取 UTF-8 文本；text/code/markdown 共用。 */
export async function readText(ctx) {
    const blob = ctx.rec.blob;
    if (!blob) throw new Error('缺少文件内容（rec.blob）');
    const max = Number(ctx.opts.maxTextBytes) || MAX_TEXT_BYTES;
    if (blob.size > max) throw new Error(`文本超过 ${formatBytes(max)}，不预览`);
    return blob.text();
}

export function textPre(text, cls) {
    const body = el('pre', cls || 'hpv-text');
    body.textContent = text;
    return body;
}

export const text = {
    async render(ctx) {
        const body = textPre(await readText(ctx));
        ctx.root.appendChild(body);
        ctx.setFoot(`${ctx.kind === 'code' ? '代码' : '文本'} · ${formatBytes(ctx.rec.blob.size)}`);
    },
};

export default text;
