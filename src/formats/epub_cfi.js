// formats/epub_cfi.js — EPUB CFI 子集：生成/解析章节 + 元素路径，并持久化阅读位置
//
// 支持本库自己生成的形式：
//   epubcfi(/6/4[chap01]!/4/2/2:0)
//     /6  package > spine；/4 = spine itemref（偶数步，index=step/2-1）
//     !   进入 content document；/4 = body；后续步为子元素路径；:0 为文本偏移（可省）
// 不实现完整 EPUB CFI 的文本偏移/范围/断言，只用于“记住并回到上一次阅读位置”。
const MAX_CFI = 500;

function cleanId(id) {
    return String(id || '').replace(/[\[\]()]/g, '');
}

export function makeCfi(chapterIndex, idref, path, offset) {
    const index = Math.max(0, Number(chapterIndex) || 0);
    const step = 2 * (index + 1);
    let p = String(path || '/4');
    if (p.charAt(0) !== '/') p = '/' + p;
    let s = 'epubcfi(/6/' + step;
    if (idref) s += '[' + cleanId(idref) + ']';
    s += '!' + p;
    if (offset != null) s += ':' + Math.max(0, Number(offset) || 0);
    return s + ')';
}

/** @returns {{index:number,idref:string,path:string,offset:number,cfi:string}|null} */
export function parseCfi(cfi) {
    const s = String(cfi || '').trim();
    if (s.length > MAX_CFI) return null;
    const m = /^epubcfi\(\s*\/6\/(\d+)(?:\[([^\]]*)\])?\s*(?:!\s*(\/[^():]*?))?(?::(\d+))?\s*\)$/i.exec(s);
    if (!m) return null;
    const step = Number(m[1]);
    if (!step || step % 2) return null;
    const index = step / 2 - 1;
    if (index < 0) return null;
    return {
        index: index,
        idref: m[2] || '',
        path: m[3] || '/4',
        offset: m[4] == null ? 0 : Number(m[4]),
        cfi: s,
    };
}

/** 元素在 content document 里的 CFI 子路径（body=/4，子元素按偶数步）。 */
export function pathOfNode(node) {
    let n = node;
    let path = '';
    while (n && n.nodeType === 1 && n.tagName !== 'BODY') {
        const parent = n.parentElement;
        if (!parent) break;
        const idx = Array.prototype.indexOf.call(parent.children, n);
        path = '/' + (2 * (idx + 1)) + path;
        n = parent;
    }
    return '/4' + path;
}

/** 按 CFI 子路径找回元素；找不到返回 null。只处理元素路径，不处理文本偏移。 */
export function findNode(doc, path) {
    if (!doc || !doc.body) return null;
    const parts = String(path || '').split('/').filter(Boolean);
    if (!parts.length || parts[0] !== '4') return null;
    let n = doc.body;
    for (let i = 1; i < parts.length; i++) {
        const step = Number(parts[i]);
        if (!step || step % 2) return null;
        n = n.children[step / 2 - 1];
        if (!n) return null;
    }
    return n;
}

export function progressKey(rec, prefix) {
    const key = (rec && (rec.key || (String(rec.name || '') + '|' + (Number(rec.size) || 0)))) || '';
    return (prefix || 'hhub-preview:epub:cfi:v1:') + key;
}
export function readCfi(rec, storage, prefix) {
    try {
        if (!storage || !storage.getItem) return null;
        return parseCfi(storage.getItem(progressKey(rec, prefix)));
    } catch (e) { return null; }
}
export function saveCfi(rec, cfi, storage, prefix) {
    try {
        if (storage && storage.setItem) storage.setItem(progressKey(rec, prefix), String(cfi));
    } catch (e) { /* 隐私模式/配额满：不阻断阅读 */ }
}

export const api = { makeCfi, parseCfi, pathOfNode, findNode, progressKey, readCfi, saveCfi };
