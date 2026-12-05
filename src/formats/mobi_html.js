// formats/mobi_html.js — 把一节 MOBI/KF8 字节变成 sandbox iframe 的 srcdoc
//
// 安全口径和 EPUB 一致：iframe 只给 `allow-same-origin`（禁脚本），
// 但这还不够——外部图片会泄露阅读行为，所以这里统一：
//   · 只允许 data: 图片/字体；外部 http(s) 资源一律移除；
//   · 删除 script/iframe/object/form 等可执行或有网络能力的元素；
//   · 链接里的 filepos / kindle:pos 改成阅读器内部导航，外链交给父页确认。
import { decodeText } from './mobi_parse.js';
import { injectAnchors } from './mobi_kf8.js';
import { base64 } from './mobi_b64.js';
import { fontMime } from './mobi_font.js';

const MAX_SECTION_BYTES = 12 * 1024 * 1024;
const MAX_INLINE = 8 * 1024 * 1024;
const BAD_TAGS = 'script,iframe,frame,object,embed,applet,form,input,button,textarea,select,option,link,meta,base,video,audio,source,track';

const FIXED_CSS = `
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#10141a;color:#e6e6e6;
font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
#hhub-fixed-page,.fp-mobi-fixed-page{position:absolute;overflow:hidden;background:#fff;color:#000;
transform-origin:top left;box-shadow:0 0 0 1px rgba(127,127,127,.25)}
#hhub-fixed-page img,.fp-mobi-fixed-page img{max-width:100%;height:auto}
#hhub-fixed-page a,.fp-mobi-fixed-page a{color:#7fc4ff}
#hhub-fixed-page table,.fp-mobi-fixed-page table{border-collapse:collapse}
#hhub-fixed-page td,#hhub-fixed-page th,.fp-mobi-fixed-page td,.fp-mobi-fixed-page th{border:1px solid #3a4454;padding:2px 4px}
.fp-mobi-spread{position:absolute;inset:0;overflow:hidden;background:#10141a}
`;

const BASE_CSS = `
html,body{margin:0;padding:18px;background:#10141a;color:#e6e6e6;
font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:16px;line-height:1.75;
word-break:break-word;overflow-wrap:anywhere}
body{max-width:760px;margin:0 auto}
img{max-width:100%;height:auto}
a{color:#7fc4ff}
h1,h2,h3,h4{line-height:1.3;margin:1.2em 0 .5em}
blockquote{margin:1em 1.5em;padding-left:1em;border-left:3px solid #3a4454;color:#c8ced8}
pre{overflow-x:auto;background:rgba(0,0,0,.35);padding:10px;border-radius:6px}
code{font-family:ui-monospace,Consolas,monospace}
table{border-collapse:collapse;max-width:100%;display:block;overflow-x:auto}
td,th{border:1px solid #3a4454;padding:4px 8px}
hr{border:0;border-top:1px solid #3a4454}
img[alt]:not([src]){display:none}
`;

function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
}
function mimeOf(bytes) {
    if (!bytes || bytes.length < 4) return 'application/octet-stream';
    const f = fontMime(bytes);
    if (f) return f;
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    const head = String.fromCharCode.apply(null, bytes.subarray(0, 256)).trim();
    if (/^<svg[\s>]/i.test(head) || /^<\?xml[^>]*>[\s\S]*<svg/i.test(head)) return 'image/svg+xml';
    return 'application/octet-stream';
}
function dataUri(bytes, mime) {
    if (!bytes || !bytes.length) return '';
    if (bytes.length > MAX_INLINE) return '';
    return 'data:' + (mime || mimeOf(bytes)) + ';base64,' + base64(bytes);
}

export function cleanCss(css, book) {
    if (!css) return '';
    let s = String(css);
    s = s.replace(/@import[\s\S]*?;/gi, '');
    s = s.replace(/expression\s*\(/gi, '');
    s = s.replace(/(?:behavior|-moz-binding)\s*:[^;}]*/gi, '');
    s = s.replace(/javascript\s*:/gi, '');
    s = s.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, function (m, q, u) {
        u = String(u).trim();
        if (/^data:/i.test(u)) return 'url(' + q + u + q + ')';
        let bytes = null;
        let mime = '';
        let mm = /^kindle:embed:([0-9a-z]+)/i.exec(u);
        if (mm) {
            const id = parseInt(mm[1], 32);
            const b = book.resourceByIndex(id);
            if (b) { bytes = b; mime = mimeOf(b); }
        } else if ((mm = /^kindle:flow:([0-9a-z]+)/i.exec(u)) && book.layout) {
            const id = parseInt(mm[1], 32);
            const f = book.layout.flows[id];
            if (f) {
                bytes = book.layout.text.subarray(f.start, f.end);
                mime = mimeOf(bytes);
            }
        }
        const uri = bytes ? dataUri(bytes, mime) : '';
        return uri ? 'url(' + q + uri + q + ')' : 'url("")';
    });
    s = s.replace(/<\/style/gi, '<\\/style');
    return s.slice(0, 2 * 1024 * 1024);
}

function resolveImage(book, src) {
    if (!src) return '';
    if (/^data:/i.test(src)) return src.length <= MAX_INLINE * 1.4 ? src : '';
    let m = /^kindle:embed:([0-9a-z]+)/i.exec(src);
    if (m) return dataUri(book.resourceByIndex(parseInt(m[1], 32)));
    m = /^kindle:flow:([0-9a-z]+)/i.exec(src);
    if (m && book.layout) {
        const f = book.layout.flows[parseInt(m[1], 32)];
        if (f) return dataUri(book.layout.text.subarray(f.start, f.end));
    }
    return '';
}

function fixLinks(book, doc) {
    const all = doc.querySelectorAll('*');
    for (const n of all) {
        const tag = String(n.tagName || '').toUpperCase();
        if (tag.indexOf(':') >= 0 || tag === 'GUIDE' || tag === 'REFERENCE') { n.remove(); continue; }
        for (const a of Array.from(n.attributes || [])) {
            const name = String(a.name || '').toLowerCase();
            if (name.indexOf('on') === 0 || name === 'srcdoc') n.removeAttribute(a.name);
            if (name === 'style') {
                const v = cleanCss(a.value, book);
                if (v) n.setAttribute('style', v); else n.removeAttribute('style');
            }
            if (name === 'srcset' || name === 'usemap') n.removeAttribute(a.name);
        }
        if (tag === 'IMG' || tag === 'IMAGE') {
            let src = n.getAttribute('src') || n.getAttribute('xlink:href') || n.getAttribute('href') || '';
            const rec = n.getAttribute('recindex');
            if (rec) {
                const b = book.resourceByIndex(parseInt(rec, 10));
                src = b ? dataUri(b) : '';
                n.removeAttribute('recindex');
            }
            src = resolveImage(book, src);
            if (src) n.setAttribute('src', src); else {
                n.removeAttribute('src');
                n.removeAttribute('href');
                n.removeAttribute('xlink:href');
                n.setAttribute('alt', n.getAttribute('alt') || '图片不可用');
            }
        }
        if (tag === 'A') {
            const fp = n.getAttribute('filepos');
            const href = n.getAttribute('href') || '';
            n.removeAttribute('target');
            if (fp != null && /^\d+$/.test(fp)) {
                n.setAttribute('data-filepos', fp);
                n.setAttribute('href', '#filepos' + fp);
            } else if (/^kindle:pos:/i.test(href)) {
                const m = /kindle:pos:fid:([0-9a-z]+):off:([0-9a-z]+)/i.exec(href);
                if (m) {
                    n.setAttribute('data-kf8-fid', String(parseInt(m[1], 32)));
                    n.setAttribute('data-kf8-off', String(parseInt(m[2], 32)));
                    n.setAttribute('href', '#');
                } else n.removeAttribute('href');
            } else if (/^kindle:(embed|flow):/i.test(href)) {
                n.removeAttribute('href');
            } else if (/^(https?|mailto|tel):/i.test(href)) {
                n.setAttribute('data-ext', '1');
            } else if (/^(javascript|data|blob|vbscript):/i.test(href)) {
                n.removeAttribute('href');
            } else if (href && href.charAt(0) !== '#') {
                // 书内相对路径（chapter.xhtml 等）没有资源可解析：别让 iframe 跳丢
                n.removeAttribute('href');
            }
        }
        if (tag === 'STYLE') {
            const v = cleanCss(n.textContent, book);
            if (v.trim()) n.textContent = v; else n.remove();
        }
    }
}

function prepareSection(book, section) {
    if (!book || !section) throw new Error('书籍/章节为空');
    let bytes = section.bytes || new Uint8Array(0);
    if (book.format === 'mobi' && section.targets && section.targets.length) {
        const anchors = section.targets.map(function (pos) {
            return { off: pos - section.start, id: 'filepos' + pos };
        });
        bytes = injectAnchors(bytes, anchors);
    }
    if (bytes.length > MAX_SECTION_BYTES) throw new Error('这一节超过 12MB，不渲染');
    const html = decodeText(bytes, book.encoding || 65001);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc || !doc.body) throw new Error('这一节 HTML 解析失败');
    for (const n of Array.from(doc.querySelectorAll(BAD_TAGS))) n.remove();
    fixLinks(book, doc);
    const styles = Array.from(doc.head.querySelectorAll('style')).map(function (n) {
        return '<style>' + n.textContent + '</style>';
    }).join('');
    return {
        title: stripText(doc.title || section.title || book.title),
        cls: doc.body.className || '',
        inner: doc.body.innerHTML,
        styles: styles,
    };
}

function docHead(title, css, extra) {
    return '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta name="viewport" content="width=device-width,initial-scale=1">'
        + '<title>' + escapeHtml(title) + '</title><style>' + css + '</style>'
        + (extra || '') + '</head>';
}

export function buildSectionDoc(book, section, opts) {
    const p = prepareSection(book, section);
    const css = (book.fixed ? FIXED_CSS : BASE_CSS) + '\n' + cleanCss(book.cssText, book);
    const cls = p.cls ? ' class="' + escapeHtml(p.cls) + '"' : '';
    const pageCss = book.fixed
        ? '<style>#hhub-fixed-page{width:' + book.fixed.width + 'px;height:' + book.fixed.height + 'px}</style>'
        : '';
    const inner = book.fixed ? '<div id="hhub-fixed-page">' + p.inner + '</div>' : p.inner;
    const out = docHead(p.title, css, p.styles + pageCss) + '<body' + cls + '>' + inner + '</body></html>';
    if (out.length > 16 * 1024 * 1024) throw new Error('这一节渲染后超过 16MB，不显示');
    return out;
}

/** 固定布局双页：两个独立页框放在同一个 iframe 里，阅读器只负责缩放/定位。 */
export function buildSpreadDoc(book, leftSection, rightSection) {
    if (!book.fixed) throw new Error('非固定布局不能双页');
    const a = prepareSection(book, leftSection);
    const b = prepareSection(book, rightSection);
    const w = book.fixed.width, h = book.fixed.height;
    const css = FIXED_CSS + '\n' + cleanCss(book.cssText, book);
    const pageCss = '<style>.fp-mobi-fixed-page{width:' + w + 'px;height:' + h + 'px}</style>';
    const pageA = '<div class="fp-mobi-fixed-page" data-section="' + leftSection.id + '">' + a.inner + '</div>';
    const pageB = '<div class="fp-mobi-fixed-page" data-section="' + rightSection.id + '">' + b.inner + '</div>';
    const cls = [a.cls, b.cls].filter(Boolean).join(' ');
    const bodyCls = cls ? ' class="' + escapeHtml(cls) + '"' : '';
    const inner = '<div class="fp-mobi-spread">' + pageA + pageB + '</div>';
    const out = docHead(a.title || b.title, css, a.styles + b.styles + pageCss) + '<body' + bodyCls + '>' + inner + '</body></html>';
    if (out.length > 24 * 1024 * 1024) throw new Error('双页渲染后超过 24MB，不显示');
    return out;
}

function stripText(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
}

export function coverDataUri(book) {
    return book && book.cover ? dataUri(book.cover) : '';
}

export const api = { buildSectionDoc, buildSpreadDoc, cleanCss, coverDataUri, mimeOf, dataUri };
