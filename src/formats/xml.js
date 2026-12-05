// formats/xml.js — 极简 XML 解析（纯逻辑，Node 可测）
// 从 HHub geoxml/xml.js 迁入；Apache-2.0。
//
// 只覆盖预览需要的子集：元素、属性、文本、CDATA、注释、PI、实体。
// 命名空间一律按 localName 处理（`gx:Track` → `Track`）。不做 DTD/外部实体，
// 因此也不会被 XXE 利用；KML/GPX 正常文件不需要 DTD。
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
    return String(s).replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, function (m, x) {
        const k = x.toLowerCase();
        if (k.charAt(0) === '#') {
            const n = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
            try { return String.fromCodePoint(n); } catch (e) { return m; }
        }
        return ENT[k] != null ? ENT[k] : m;
    });
}

export function localName(name) {
    const s = String(name || '');
    const i = s.indexOf(':');
    return i >= 0 ? s.slice(i + 1) : s;
}

function addText(stack, text) {
    if (!stack.length || !text) return;
    const node = stack[stack.length - 1];
    node.text += text;
    // `content` 保留文本/子元素的**原始顺序**（FB2 的 emphasis/a 混排需要；
    // 既有 KML/GPX 仍用 children/text，不受影响）。
    if (!node.content) node.content = [];
    node.content.push({ text: text });
}

function parseAttrs(src) {
    const out = {};
    const re = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let m;
    while ((m = re.exec(src))) {
        const name = localName(m[1]);
        const v = m[3] != null ? m[3] : (m[4] != null ? m[4] : (m[5] != null ? m[5] : ''));
        out[name] = decodeEntities(v);
    }
    return out;
}

/** @returns {{name:string, attrs:Object, text:string, children:Array}|null} */
export function parseXml(input) {
    const s = String(input || '').replace(/^\uFEFF/, '');
    let i = 0, root = null;
    const stack = [];
    while (i < s.length) {
        const lt = s.indexOf('<', i);
        if (lt < 0) { addText(stack, decodeEntities(s.slice(i))); break; }
        if (lt > i) addText(stack, decodeEntities(s.slice(i, lt)));
        i = lt;
        if (s.startsWith('<!--', i)) {
            const e = s.indexOf('-->', i + 4);
            i = e < 0 ? s.length : e + 3;
            continue;
        }
        if (s.startsWith('<![CDATA[', i)) {
            const e = s.indexOf(']]>', i + 9);
            addText(stack, e < 0 ? s.slice(i + 9) : s.slice(i + 9, e));
            i = e < 0 ? s.length : e + 3;
            continue;
        }
        if (s.startsWith('<?', i)) {
            const e = s.indexOf('?>', i + 2);
            i = e < 0 ? s.length : e + 2;
            continue;
        }
        if (s.startsWith('<!', i)) {
            // DOCTYPE/实体声明：跳过（不展开）
            const e = s.indexOf('>', i + 2);
            i = e < 0 ? s.length : e + 1;
            continue;
        }
        if (s.startsWith('</', i)) {
            const e = s.indexOf('>', i + 2);
            const name = localName(s.slice(i + 2, e < 0 ? s.length : e).trim());
            for (let k = stack.length - 1; k >= 0; k--) {
                if (stack[k].name === name) { stack.length = k; break; }
            }
            i = e < 0 ? s.length : e + 1;
            continue;
        }
        // start tag：找 >，属性值里的 > 不算
        let j = i + 1, quote = '';
        for (; j < s.length; j++) {
            const c = s[j];
            if (quote) { if (c === quote) quote = ''; continue; }
            if (c === '"' || c === "'") { quote = c; continue; }
            if (c === '>') break;
        }
        let body = s.slice(i + 1, j);
        const self = /\/\s*$/.test(body);
        if (self) body = body.replace(/\/\s*$/, '');
        const sp = body.search(/\s/);
        const name = localName(sp < 0 ? body : body.slice(0, sp));
        if (!name) { i = j + 1; continue; }
        const node = {
            name: name,
            attrs: sp < 0 ? {} : parseAttrs(body.slice(sp + 1)),
            text: '',
            children: [],
            content: [],
        };
        if (stack.length) {
            stack[stack.length - 1].children.push(node);
            if (!stack[stack.length - 1].content) stack[stack.length - 1].content = [];
            stack[stack.length - 1].content.push(node);
        } else if (!root) root = node;
        if (!self) stack.push(node);
        i = j + 1;
    }
    return root;
}

export function childrenOf(node, name) {
    if (!node) return [];
    const n = localName(name);
    return (node.children || []).filter(function (c) { return c.name === n; });
}
export function childOf(node, name) {
    return childrenOf(node, name)[0] || null;
}
export function textOf(node, name) {
    const c = childOf(node, name);
    return c ? c.text.trim() : '';
}
export function attrOf(node, name) {
    if (!node || !node.attrs) return '';
    if (node.attrs[name] != null) return node.attrs[name];
    const n = localName(name);
    return node.attrs[n] != null ? node.attrs[n] : '';
}
export function walk(node, fn) {
    if (!node) return;
    fn(node);
    for (const c of node.children || []) walk(c, fn);
}
export function findAll(node, name) {
    const out = [];
    walk(node, function (n) { if (n.name === localName(name)) out.push(n); });
    return out;
}

export const api = {
    parseXml, decodeEntities, localName, childrenOf, childOf, textOf, attrOf, walk, findAll,
};
