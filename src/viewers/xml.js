import { el, MAX_TREE_NODES } from '../dom.js';

function attrText(node) {
    if (!node.attributes || !node.attributes.length) return '';
    return Array.from(node.attributes).map(a => ` ${a.name}="${a.value}"`).join('');
}

function elementNode(node, stats, depth) {
    stats.n++;
    if (stats.n > MAX_TREE_NODES) { stats.truncated = true; return el('span', 'hpv-xml-text', '…'); }
    const kids = Array.from(node.childNodes).filter(function (n) {
        return n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim());
    });
    const details = document.createElement('details');
    details.className = 'hpv-xml-node';
    details.open = depth < 3;
    const summary = document.createElement('summary');
    summary.className = 'hpv-xml-head';
    summary.textContent = '<' + node.nodeName + attrText(node) + '>' + (kids.length ? '' : ' *');
    details.appendChild(summary);
    if (kids.length) {
        const box = el('div', 'hpv-xml-children');
        kids.forEach(function (k) {
            if (k.nodeType === 1) box.appendChild(elementNode(k, stats, depth + 1));
            else box.appendChild(el('div', 'hpv-xml-text', k.nodeValue.trim().slice(0, 2000)));
        });
        details.appendChild(box);
    }
    return details;
}

export const xml = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const text = await ctx.rec.blob.text();
        let doc;
        try { doc = new DOMParser().parseFromString(text, 'application/xml'); }
        catch (e) { doc = null; }
        const err = doc && doc.querySelector('parsererror');
        if (!doc || err || !doc.documentElement) {
            ctx.root.appendChild(el('div', 'hpv-error', 'XML 解析失败'));
            const pre = el('pre', 'hpv-text');
            pre.textContent = text.slice(0, 200000);
            ctx.root.appendChild(pre);
            return;
        }
        const stats = { n: 0, truncated: false };
        ctx.root.appendChild(elementNode(doc.documentElement, stats, 0));
        ctx.setFoot('XML 树 · ' + stats.n + ' 个元素' + (stats.truncated ? ' · 已截断' : ''));
    },
};

export default xml;
