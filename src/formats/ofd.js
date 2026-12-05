// formats/ofd.js — OFD 容器 XML 纯解析（页面/文本/路径/图片）
// 从 HHub ofd_data.js 迁入；Apache-2.0。
//
// OFD 不是“ZIP 里的 PDF”：版式由 Content.xml 的绝对坐标对象描述。这里只做
// 文件卡片需要的子集：页面尺寸、TextObject（TextCode）、PathObject（AbbreviatedData）、
// ImageObject；不执行脚本、不解析嵌入字体/签章。
import { parseXml, childOf, childrenOf, attrOf, localName } from './xml.js';

const DEFAULT_W = 210, DEFAULT_H = 297;

function box(v) {
    const a = String(v || '').trim().split(/\s+/).map(Number).filter(function (n) { return isFinite(n); });
    if (a.length >= 4) return { x: a[0], y: a[1], w: Math.max(0, a[2]), h: Math.max(0, a[3]) };
    return { x: 0, y: 0, w: DEFAULT_W, h: DEFAULT_H };
}
function color(v, fallback) {
    const s = String(v || '').trim();
    if (!s) return fallback || '';
    if (s[0] === '#') return s;
    const a = s.split(/\s+/).map(Number);
    if (a.length >= 3 && a.slice(0, 3).every(function (n) { return isFinite(n); })) {
        return 'rgb(' + a.slice(0, 3).map(function (n) { return Math.max(0, Math.min(255, Math.round(n))); }).join(',') + ')';
    }
    return fallback || '';
}
// 真实 OFD（ofdrw/数科导出）常把颜色写在子元素里：
// <FillColor Value="156 82 35" ColorSpace="5"/>，属性写法只是其中一种。
function colorOf(node, name, fallback) {
    const raw = attrOf(node, name);
    if (raw) return color(raw, fallback);
    const child = childOf(node, name);
    if (!child) return fallback || '';
    return color(attrOf(child, 'Value') || attrOf(child, 'Color') || child.text, fallback);
}
function num(v, d) { const raw = String(v == null ? '' : v).trim(); if (!raw) return d || 0; const n = Number(raw); return isFinite(n) ? n : (d || 0); }

/** AbbreviatedData → SVG path d。坐标保持在页面坐标系，渲染器用 viewBox 缩放。 */
export function abbreviatedToSvg(src) {
    const toks = String(src || '').match(/[A-Za-z]|-?\d+(?:\.\d+)?/g) || [];
    const out = [];
    let i = 0;
    while (i < toks.length) {
        const c = toks[i++].toUpperCase();
        if (c === 'M' || c === 'L' || c === 'T') {
            if (i + 1 >= toks.length) break;
            out.push(c + ' ' + toks[i++] + ' ' + toks[i++]);
        } else if (c === 'C') {
            if (i + 5 >= toks.length) break;
            out.push('C ' + toks.slice(i, i + 6).join(' ')); i += 6;
        } else if (c === 'Q' || c === 'S') {
            if (i + 3 >= toks.length) break;
            out.push('Q ' + toks.slice(i, i + 4).join(' ')); i += 4;
        } else if (c === 'A') {
            // OFD A 的参数与 SVG 不完全一致；退化成直线到终点，避免整条路径消失
            if (i + 6 >= toks.length) break;
            const end = toks.slice(i + 5, i + 7).join(' ');
            out.push('L ' + end); i += 7;
        } else if (c === 'Z') {
            out.push('Z');
        } else {
            // 未知命令：跳过紧跟的数字
            while (i < toks.length && !/^[A-Za-z]$/.test(toks[i])) i++;
        }
    }
    return out.join(' ');
}

export function parsePageInfo(xml, fallback) {
    const root = parseXml(xml);
    if (!root) throw new Error('OFD 页面 Content.xml 为空');
    const contentNode = childOf(root, 'Content');
    const area = childOf(root, 'Area') || childOf(root, 'PageArea')
        || (contentNode && (childOf(contentNode, 'PageArea') || childOf(contentNode, 'Area')));
    const pb = area ? childOf(area, 'PhysicalBox') : null;
    const b = pb ? box(pb.text) : null;
    const pageBox = b || {
        x: 0, y: 0,
        w: (fallback && fallback.width) || DEFAULT_W,
        h: (fallback && fallback.height) || DEFAULT_H,
    };
    const objects = [];
    const layers = [];
    const content = childOf(root, 'Content');
    if (content) layers.push(...childrenOf(content, 'Layer'));
    if (!layers.length) layers.push(...childrenOf(root, 'Layer'));
    const templates = childrenOf(root, 'Template').concat(content ? childrenOf(content, 'Template') : [])
        .map(function (t) { return { id: attrOf(t, 'TemplateID'), zOrder: attrOf(t, 'ZOrder') || 'Background' }; })
        .filter(function (t) { return !!t.id; });
    for (const layer of layers) {
        for (const node of layer.children || []) {
            const bd = box(attrOf(node, 'Boundary'));
            if (node.name === 'TextObject') {
                const size = num(attrOf(node, 'Size'), 5);
                const fill = colorOf(node, 'FillColor', '#000');
                const codes = childrenOf(node, 'TextCode').map(function (tc) {
                    return {
                        x: num(attrOf(tc, 'X'), 0), y: num(attrOf(tc, 'Y'), size),
                        size: num(attrOf(tc, 'Size'), size),
                        color: colorOf(tc, 'FillColor', fill),
                        text: String(tc.text || ''),
                    };
                }).filter(function (c) { return c.text; });
                if (codes.length) objects.push({ kind: 'text', box: bd, size, color: fill, font: attrOf(node, 'Font'), codes });
            } else if (node.name === 'PathObject') {
                const d = abbreviatedToSvg(attrOf(node, 'AbbreviatedData') || (childOf(node, 'AbbreviatedData') || {}).text);
                if (d) objects.push({
                    kind: 'path', box: bd, d,
                    stroke: colorOf(node, 'StrokeColor', ''),
                    fill: colorOf(node, 'FillColor', ''),
                    lineWidth: num(attrOf(node, 'LineWidth'), 0.5),
                });
            } else if (node.name === 'ImageObject') {
                const rid = attrOf(node, 'ResourceID');
                if (rid) objects.push({ kind: 'image', box: bd, resourceId: rid });
            }
        }
    }
    return { width: pageBox.w || DEFAULT_W, height: pageBox.h || DEFAULT_H, objects, templates };
}

/** OFD.xml → 标题 + DocRoot */
export function parseOfdCatalog(xml) {
    const root = parseXml(xml);
    if (!root) throw new Error('OFD.xml 为空');
    if (localName(root.name) !== 'OFD') throw new Error('不是 OFD（根元素不是 OFD）');
    const body = childOf(root, 'DocBody');
    if (!body) throw new Error('OFD 缺少 DocBody');
    return {
        title: (childOf(childOf(body, 'DocInfo') || {}, 'Title') || {}).text || '',
        docRoot: (childOf(body, 'DocRoot') || {}).text || '',
    };
}

/** Document.xml → 页面列表（BaseLoc/尺寸） */
export function parseOfdDocument(xml) {
    const root = parseXml(xml);
    if (!root) throw new Error('OFD Document.xml 为空');
    const common = childOf(root, 'CommonData');
    const pageArea = common ? childOf(common, 'PageArea') : null;
    const pb = pageArea ? childOf(pageArea, 'PhysicalBox') : null;
    const def = pb ? box(pb.text) : { w: DEFAULT_W, h: DEFAULT_H };
    const pages = [];
    const pagesNode = childOf(root, 'Pages');
    for (const p of childrenOf(pagesNode || {}, 'Page')) {
        pages.push({
            id: attrOf(p, 'ID') || '',
            baseLoc: attrOf(p, 'BaseLoc') || '',
            width: def.w || DEFAULT_W,
            height: def.h || DEFAULT_H,
        });
    }
    const templatePages = {};
    if (common) {
        for (const tp of childrenOf(common, 'TemplatePage')) {
            const id = attrOf(tp, 'ID');
            const baseLoc = attrOf(tp, 'BaseLoc');
            if (id && baseLoc) templatePages[id] = baseLoc;
        }
    }
    return {
        width: def.w || DEFAULT_W, height: def.h || DEFAULT_H,
        publicRes: common ? (childOf(common, 'PublicRes') || {}).text || '' : '',
        documentRes: common ? (childOf(common, 'DocumentRes') || {}).text || '' : '',
        templatePages,
        pages,
    };
}

/** DocumentRes/PublicRes → {baseLoc, medias:{id:file}}（图片 ResourceID 解析用） */
export function parseOfdResources(xml) {
    const root = parseXml(xml);
    if (!root) return { baseLoc: '', medias: {} };
    const baseLoc = attrOf(root, 'BaseLoc') || '';
    const medias = {};
    for (const mm of childrenOf(root, 'MultiMedias').flatMap(function (x) { return childrenOf(x, 'MultiMedia'); })) {
        const id = attrOf(mm, 'ID');
        const file = (childOf(mm, 'MediaFile') || {}).text || '';
        if (id && file) medias[id] = file;
    }
    return { baseLoc, medias };
}

export const api = { parseOfdCatalog, parseOfdDocument, parseOfdResources, parsePageInfo, abbreviatedToSvg };
