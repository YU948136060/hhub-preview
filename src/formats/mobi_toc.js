// formats/mobi_toc.js — NCX 父子关系建树
//
// Kindle 的 parent/firstChild/lastChild 字段经常只写一部分。这里只在
// **所有 non-null parent 都合法且指向更早条目**时才建树；否则返回 null，
// 调用方退回扁平 `level` 缩进，避免坏父子关系导致目录丢条目。
export function treeFromParents(entries) {
    if (!Array.isArray(entries) || !entries.length) return null;
    let hasParent = false;
    for (const e of entries) if (e.parent != null) { hasParent = true; break; }
    if (!hasParent) return null;

    const roots = [];
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        e.children = [];
        const p = e.parent;
        if (p == null) { roots.push(e); continue; }
        if (!Number.isInteger(p) || p < 0 || p >= entries.length || p >= i) return null;
        entries[p].children.push(e);
    }
    // 所有节点都应能从根到达；否则说明 parent 链断了，退回扁平
    let count = 0;
    const stack = roots.slice();
    while (stack.length) {
        const n = stack.pop();
        if (!n || n.__tocVisited) return null;
        n.__tocVisited = true;
        count++;
        for (const c of n.children) stack.push(c);
    }
    for (const e of entries) delete e.__tocVisited;
    if (count !== entries.length) return null;
    return roots;
}

/** 深度优先计数，测试/调试用 */
export function countTree(roots) {
    if (!roots) return 0;
    let n = 0;
    for (const r of roots) {
        n++;
        if (r.children && r.children.length) n += countTree(r.children);
    }
    return n;
}

export const api = { treeFromParents, countTree };
