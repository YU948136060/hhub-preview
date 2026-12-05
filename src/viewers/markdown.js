import { readText, textPre } from './text.js';
import { formatBytes } from '../classify.js';

// 本库不捆绑 Markdown 解析器：宿主通过 opts.renderMarkdown(text, ctx) 返回 DOM 节点。
// 未注入/注入失败时退化为纯文本，绝不把文件内容当 HTML 插入。
export const markdown = {
    async render(ctx) {
        const src = await readText(ctx);
        const size = ctx.rec.blob ? ctx.rec.blob.size : src.length;
        if (typeof ctx.opts.renderMarkdown === 'function') {
            try {
                const node = await ctx.opts.renderMarkdown(src, ctx);
                if (!node || !node.nodeType) throw new Error('renderMarkdown 必须返回 DOM 节点');
                ctx.root.appendChild(node);
                ctx.setFoot('Markdown · ' + formatBytes(size));
                return;
            } catch (e) {
                ctx.root.textContent = '';
                ctx.root.appendChild(textPre(src));
                ctx.setFoot('Markdown · ' + formatBytes(size) + ' · 渲染失败，已回退纯文本');
                return;
            }
        }
        ctx.root.appendChild(textPre(src));
        ctx.setFoot('Markdown · ' + formatBytes(size) + ' · 未注入 renderMarkdown，显示纯文本');
    },
};

export default markdown;
