import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseNotebook, highlightNameFor } from '../formats/notebook.js';

function pre(text, cls) {
    const n = el('pre', 'hpv-nb-out ' + (cls || ''));
    n.textContent = text;
    return n;
}

function imageOut(b64, mime) {
    const img = el('img', 'hpv-nb-img');
    img.alt = 'Notebook 输出图片';
    img.src = 'data:' + mime + ';base64,' + b64;
    return img;
}

export const notebook = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const raw = await ctx.rec.blob.text();
        const nb = parseNotebook(raw);
        const lang = nb.meta.language || '';

        const wrap = el('div', 'hpv-nb');
        const head = el('div', 'hpv-nb-head');
        head.appendChild(el('strong', '', nb.meta.title || ctx.rec.name || 'Notebook'));
        const meta = [nb.meta.kernel, lang, 'v' + (nb.meta.nbformat || '?')]
            .filter(Boolean).join(' · ');
        head.appendChild(el('span', 'hpv-nb-meta', meta));
        wrap.appendChild(head);
        const counts = el('div', 'hpv-nb-counts', nb.counts.markdown + ' Markdown · '
            + nb.counts.code + ' 代码 · ' + nb.counts.raw + ' Raw · ' + nb.counts.outputs + ' 输出');
        wrap.appendChild(counts);
        if (nb.warnings.length) wrap.appendChild(el('div', 'hpv-nb-warn', nb.warnings.join('；')));

        for (const cell of nb.cells) {
            const box = el('div', 'hpv-nb-cell hpv-nb-' + cell.type);
            const bar = el('div', 'hpv-nb-bar');
            bar.appendChild(el('span', 'hpv-nb-kind', cell.type === 'code' ? '代码' : (cell.type === 'markdown' ? 'Markdown' : 'Raw')));
            if (cell.executionCount != null) bar.appendChild(el('span', 'hpv-nb-exec', 'In [' + cell.executionCount + ']'));
            box.appendChild(bar);

            if (cell.type === 'markdown' && typeof ctx.opts.renderMarkdown === 'function') {
                const md = el('div', 'hpv-nb-md');
                try {
                    const node = await ctx.opts.renderMarkdown(cell.source, ctx);
                    if (node && node.nodeType) md.appendChild(node);
                    else md.appendChild(pre(cell.source, 'hpv-nb-src'));
                } catch (e) { md.appendChild(pre(cell.source, 'hpv-nb-src')); }
                box.appendChild(md);
            } else if (cell.type === 'code' && typeof ctx.opts.highlight === 'function') {
                try {
                    const node = await ctx.opts.highlight(cell.source, highlightNameFor(lang), ctx);
                    if (node && node.nodeType) box.appendChild(node);
                    else box.appendChild(pre(cell.source, 'hpv-nb-src'));
                } catch (e) { box.appendChild(pre(cell.source, 'hpv-nb-src')); }
            } else {
                box.appendChild(pre(cell.source, 'hpv-nb-src'));
            }

            for (const out of cell.outputs) {
                if (out.kind === 'stream') box.appendChild(pre(out.text, out.name === 'stderr' ? 'is-err' : 'is-stream'));
                else if (out.kind === 'error') box.appendChild(pre(out.ename + ': ' + out.evalue
                    + (out.traceback ? '\n' + out.traceback : ''), 'is-err'));
                else if (out.kind === 'display') {
                    if (out.png) box.appendChild(imageOut(out.png, 'image/png'));
                    else if (out.jpeg) box.appendChild(imageOut(out.jpeg, 'image/jpeg'));
                    else if (out.gif) box.appendChild(imageOut(out.gif, 'image/gif'));
                    else if (out.html && typeof ctx.opts.renderHtml === 'function') {
                        try {
                            const node = await ctx.opts.renderHtml(out.html, ctx);
                            if (node && node.nodeType) box.appendChild(node);
                            else box.appendChild(pre(out.text || '（HTML 输出）', 'is-stream'));
                        } catch (e) { box.appendChild(pre(out.text || '（HTML 输出未渲染）', 'is-stream')); }
                    } else if (out.html) box.appendChild(pre(out.text || '（HTML 输出未渲染：未注入 renderHtml）', 'is-stream'));
                    else if (out.markdown && typeof ctx.opts.renderMarkdown === 'function') {
                        const md = el('div', 'hpv-nb-md');
                        try {
                            const node = await ctx.opts.renderMarkdown(out.markdown, ctx);
                            if (node && node.nodeType) md.appendChild(node);
                        } catch (e) { /* 保底 text */ }
                        if (!md.textContent) md.appendChild(pre(out.text || out.markdown, 'hpv-nb-out'));
                        box.appendChild(md);
                    } else if (out.text) box.appendChild(pre(out.text, 'hpv-nb-out'));
                    else if (out.svg) box.appendChild(pre('（SVG 输出未渲染，避免脚本）', 'hpv-nb-out'));
                    else if (out.json) box.appendChild(pre(out.json, 'hpv-nb-out'));
                    else if (out.latex) box.appendChild(pre(out.latex, 'hpv-nb-out'));
                }
            }
            wrap.appendChild(box);
        }
        ctx.root.appendChild(wrap);
        ctx.setFoot('Notebook · ' + nb.total + ' 单元格 · ' + nb.counts.outputs + ' 输出 · '
            + formatBytes(ctx.rec.blob.size));
    },
};

export default notebook;
