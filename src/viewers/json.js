import { el, MAX_TREE_NODES } from '../dom.js';

function stringNode(s) {
    const t = String(s);
    const shown = t.length > 300 ? t.slice(0, 300) + '…' : t;
    const n = el('span', 'hpv-json-string', JSON.stringify(shown));
    if (t.length > 300) n.title = t.slice(0, 2000);
    return n;
}

function valueNode(value, stats, depth) {
    stats.n++;
    if (stats.n > MAX_TREE_NODES) {
        stats.truncated = true;
        return el('span', 'hpv-json-null', '…（节点过多）');
    }
    if (value === null) return el('span', 'hpv-json-null', 'null');
    if (value === undefined) return el('span', 'hpv-json-null', 'undefined');
    if (typeof value === 'string') return stringNode(value);
    if (typeof value === 'number') return el('span', 'hpv-json-number', String(value));
    if (typeof value === 'boolean') return el('span', 'hpv-json-bool', String(value));
    if (typeof value !== 'object') return el('span', 'hpv-json-string', JSON.stringify(String(value)));

    const isArr = Array.isArray(value);
    const keys = isArr ? value.map(function (_, i) { return String(i); }) : Object.keys(value);
    const details = document.createElement('details');
    details.className = 'hpv-json-box';
    details.open = depth < 2;
    const summary = document.createElement('summary');
    summary.className = 'hpv-json-summary';
    summary.textContent = (isArr ? '[' : '{') + ' ' + keys.length + (isArr ? ' 项 ]' : ' 键 }');
    details.appendChild(summary);
    const box = el('div', 'hpv-json-children');
    keys.slice(0, MAX_TREE_NODES).forEach(function (k) {
        const row = el('div', 'hpv-json-row');
        row.appendChild(el('span', 'hpv-json-key', isArr ? k : JSON.stringify(k)));
        row.appendChild(valueNode(value[k], stats, depth + 1));
        box.appendChild(row);
    });
    details.appendChild(box);
    if (stats.truncated) details.appendChild(el('div', 'hpv-json-null', '…（节点过多，已截断）'));
    return details;
}

export const json = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const text = await ctx.rec.blob.text();
        let data;
        try { data = JSON.parse(text); }
        catch (e) {
            ctx.root.appendChild(el('div', 'hpv-error', 'JSON 解析失败：' + (e && e.message || e)));
            const pre = el('pre', 'hpv-text');
            pre.textContent = text.slice(0, 200000);
            ctx.root.appendChild(pre);
            return;
        }
        const stats = { n: 0, truncated: false };
        ctx.root.appendChild(valueNode(data, stats, 0));
        ctx.setFoot('JSON 树 · ' + stats.n + ' 个节点' + (stats.truncated ? ' · 已截断' : ''));
    },
};

export default json;
