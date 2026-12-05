import { readText, textPre } from './text.js';
import { extOf, formatBytes } from '../classify.js';

// 代码默认是纯文本；宿主可传 opts.highlight(text, ext) → DOM 节点接高亮。
// 高亮结果由宿主负责安全（本库不把字符串当 HTML 插入）。
export const code = {
    async render(ctx) {
        const src = await readText(ctx);
        const max = ctx.rec.blob ? ctx.rec.blob.size : src.length;
        if (typeof ctx.opts.highlight === 'function') {
            try {
                const node = await ctx.opts.highlight(src, extOf(ctx.rec.name), ctx);
                if (node && node.nodeType) {
                    ctx.root.appendChild(node);
                    ctx.setFoot(`代码 · ${formatBytes(max)} · 高亮`);
                    return;
                }
            } catch (e) {
                // 高亮失败不影响阅读：回退纯文本，并在底栏说明
                ctx.root.textContent = '';
                ctx.root.appendChild(textPre(src));
                ctx.setFoot(`代码 · ${formatBytes(max)} · 高亮失败，已回退纯文本`);
                return;
            }
        }
        ctx.root.appendChild(textPre(src));
        ctx.setFoot(`代码 · ${formatBytes(max)}`);
    },
};

export default code;
