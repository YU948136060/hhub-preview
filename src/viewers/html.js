import { el } from '../dom.js';
import { formatBytes } from '../classify.js';

export const MAX_HTML_BYTES = 5 * 1024 * 1024;
const CSP = "default-src 'none'; img-src data: blob:; media-src data: blob:; "
    + "style-src 'unsafe-inline'; font-src data:; script-src 'none'; "
    + "object-src 'none'; base-uri 'none'; form-action 'none'";

// HTML 一律进无脚本 sandbox iframe；CSP 再禁网络/脚本。文件内容不拼进父页 DOM。
export const html = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_HTML_BYTES) throw new Error('HTML 超过 5MB，不预览');
        const text = await ctx.rec.blob.text();
        const frame = el('iframe', 'hpv-html');
        frame.setAttribute('sandbox', '');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = ctx.rec.name || 'HTML 预览';
        frame.srcdoc = '<!doctype html><meta charset="utf-8">'
            + '<meta http-equiv="Content-Security-Policy" content="' + CSP + '">'
            + text;
        ctx.root.appendChild(frame);
        ctx.setFoot('HTML 沙箱 · 无脚本/无网络 · ' + formatBytes(ctx.rec.blob.size));
        return () => { frame.removeAttribute('srcdoc'); frame.remove(); };
    },
};

export default html;
