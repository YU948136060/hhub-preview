// viewers/webarchive.js — Safari .webarchive 预览
//
// plist 资源模型 → 主 HTML 清理 → 内联 CSS/图片/字体 → sandbox iframe（无 allow-scripts）。
// 所有远程 URL 都不发请求；脚本、表单、原始 iframe/object、svg/math 与 on* 属性移除；
// WebSubframeArchives 另按 iframe src 展开为嵌套 sandbox。
import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseWebArchive, decodeResourceText } from '../formats/webarchive.js';

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_HTML = 8 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_FONT = 4 * 1024 * 1024;
const MAX_CSS = 2 * 1024 * 1024;
const MAX_CSS_TOTAL = 2 * 1024 * 1024;
const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const BAD = 'script,template,iframe,object,embed,form,input,button,textarea,select,option,base,meta,link,frame,frameset,applet,portal,fencedframe,svg,math,noscript';
const CSS_BAD = /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:/i;

function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s);
}
function dataUri(mime, bytes) {
    return 'data:' + (mime || 'application/octet-stream') + ';base64,' + b64(bytes);
}
function resolveUrl(u, base) {
    const s = String(u == null ? '' : u).trim();
    if (!s) return '';
    try { return new URL(s, base || 'https://webarchive.invalid/').href; }
    catch (e) { return s; }
}
function urlPath(u) {
    try {
        const x = new URL(u);
        return x.pathname + x.search;
    } catch (e) { return String(u || ''); }
}
function baseName(u) {
    try { return new URL(u).pathname.split('/').pop() || ''; }
    catch (e) { return String(u || '').split(/[\\/]/).pop() || ''; }
}
function stripHash(u) { return String(u || '').replace(/#.*$/, ''); }
function isImage(r) {
    return !!r && /^image\//i.test(r.mimeType || '') && !/svg/i.test(r.mimeType || '')
        && r.size > 0 && r.size <= MAX_IMAGE;
}
function isInlineImageData(u) {
    return /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);/i.test(String(u || ''));
}
function isFont(r) {
    return !!r && (/^font\//i.test(r.mimeType || '') || /^application\/(x-)?font/i.test(r.mimeType || ''))
        && r.size > 0 && r.size <= MAX_FONT;
}
function isCss(r) {
    return !!r && (/^text\/css/i.test(r.mimeType || '') || /\.css(?:[?#]|$)/i.test(r.url || ''));
}

/** 资源索引：绝对 URL → 路径 → 唯一 basename。basename 不唯一时不猜。 */
function makeIndex(archive) {
    const exact = new Map();
    const byPath = new Map();
    const byBase = new Map();
    const mainBase = archive.main.url || 'https://webarchive.invalid/page.html';
    function add(key, r) {
        if (!key) return;
        if (!exact.has(key)) exact.set(key, r);
        const p = urlPath(key);
        if (p) {
            if (!byPath.has(p)) byPath.set(p, r);
            else if (byPath.get(p) !== r) byPath.set(p, null);
        }
        const b = baseName(key);
        if (b) {
            if (!byBase.has(b)) byBase.set(b, r);
            else if (byBase.get(b) !== r) byBase.set(b, null);
        }
    }
    for (const r of archive.subresources || []) {
        const abs = resolveUrl(r.url, mainBase);
        add(abs, r);
        add(stripHash(abs), r);
        if (r.url) add(r.url, r);
    }
    return {
        find: function (u, from) {
            const s = String(u == null ? '' : u).trim();
            if (!s || /^(data|blob|javascript|vbscript):/i.test(s)) return null;
            const abs = resolveUrl(s, from || mainBase);
            return exact.get(abs) || exact.get(stripHash(abs)) || byPath.get(urlPath(abs))
                || byBase.get(baseName(abs)) || null;
        },
    };
}

function parseSrcset(v) {
    return String(v || '').split(',').map(function (s) {
        const t = s.trim();
        if (!t) return null;
        const sp = t.indexOf(' ');
        return sp < 0 ? { url: t, desc: '' } : { url: t.slice(0, sp), desc: t.slice(sp + 1).trim() };
    }).filter(Boolean);
}

function inlineAttrUrl(node, attr, archive, index, base) {
    const v = node.getAttribute(attr);
    if (!v) return;
    if (isInlineImageData(v)) return;
    const r = index.find(v, base);
    if (isImage(r)) node.setAttribute(attr, dataUri(r.mimeType, r.data));
    else node.removeAttribute(attr);
}

function sanitizeCss(css, base, index) {
    let s = String(css || '').replace(/\0/g, '');
    // 注释里可能藏 @import；先去掉注释再按语句过滤。
    s = s.replace(/\/\*[\s\S]*?\*\//g, '');
    s = s.replace(/@import[\s\S]*?;/gi, '');
    s = s.replace(/@charset[^;]*;/gi, '');
    s = s.replace(/<\/style/gi, '');
    if (CSS_BAD.test(s)) {
        s = s.replace(/expression\s*\([^)]*\)/gi, 'none');
        s = s.replace(/javascript\s*:[^;}"']*/gi, 'none');
        s = s.replace(/vbscript\s*:[^;}"']*/gi, 'none');
        s = s.replace(/-moz-binding\s*:[^;}"']*/gi, 'none');
        s = s.replace(/behavior\s*:[^;}"']*/gi, 'none');
    }
    // url(...) 只允许 data:/#；归档里的图片/字体换成 data:，其余变 none。
    s = s.replace(/url\(\s*(?:'([^']*)'|"([^"]*)"|([^)'"\s]+))\s*\)/gi, function (m, q1, q2, bare) {
        const target = String(q1 != null ? q1 : (q2 != null ? q2 : bare) || '').trim();
        if (!target) return 'none';
        if (/^#/.test(target)) return 'url("' + target.replace(/"/g, '') + '")';
        if (/^data:/i.test(target)) {
            return /^data:(?:image|font)\//i.test(target) || /^data:application\/(?:x-)?font/i.test(target)
                ? 'url("' + target.replace(/"/g, '') + '")' : 'none';
        }
        const r = index.find(target, base);
        if (isImage(r) || isFont(r)) return 'url("' + dataUri(r.mimeType, r.data) + '")';
        return 'none';
    });
    s = s.replace(/<\/style/gi, '');
    return s.length > MAX_CSS ? '' : s;
}

/** 提取 <link stylesheet> 与 <style>，并就地清掉；style 属性里的 url() 也内联。 */
function extractCss(doc, archive, index, base) {
    const chunks = [];
    doc.querySelectorAll('link[rel]').forEach(function (n) {
        const rel = String(n.getAttribute('rel') || '').toLowerCase();
        if (rel.split(/\s+/).indexOf('stylesheet') < 0) return;
        const href = n.getAttribute('href') || '';
        const r = index.find(href, base);
        if (isCss(r)) {
            const text = decodeResourceText(r.data, r.encoding);
            chunks.push(sanitizeCss(text, resolveUrl(r.url, base), index));
        }
        n.remove();
    });
    doc.querySelectorAll('style').forEach(function (n) {
        chunks.push(sanitizeCss(n.textContent || '', base, index));
        n.remove();
    });
    doc.querySelectorAll('[style]').forEach(function (n) {
        const v = sanitizeCss(n.getAttribute('style') || '', base, index);
        if (v.trim()) n.setAttribute('style', v);
        else n.removeAttribute('style');
    });
    let out = chunks.filter(Boolean).join('\n');
    if (out.length > MAX_CSS_TOTAL) out = out.slice(0, MAX_CSS_TOTAL);
    return out;
}

function cleanAttributes(doc) {
    doc.querySelectorAll('*').forEach(function (n) {
        Array.prototype.slice.call(n.attributes || []).forEach(function (a) {
            const name = a.name.toLowerCase();
            const val = a.value || '';
            if (name.indexOf('on') === 0 || name === 'srcdoc' || name === 'formaction') {
                n.removeAttribute(a.name);
                return;
            }
            if (/^(href|src|xlink:href|srcset|poster|data|action|background)$/.test(name)
                && /^\s*(javascript|vbscript|data:text\/html)/i.test(val)) {
                n.removeAttribute(a.name);
            }
            if (name === 'style' && /(javascript|vbscript)\s*:/i.test(val)) n.removeAttribute(a.name);
        });
    });
}

function inlineImages(doc, archive, index, base) {
    doc.querySelectorAll('img').forEach(function (n) {
        const src = n.getAttribute('src') || '';
        if (isInlineImageData(src)) { n.removeAttribute('srcset'); return; }
        let r = index.find(src, base);
        if (!r) {
            const ss = parseSrcset(n.getAttribute('srcset') || '');
            for (const c of ss) {
                const x = index.find(c.url, base);
                if (isImage(x)) { r = x; break; }
            }
        }
        n.removeAttribute('srcset');
        if (isImage(r)) {
            n.setAttribute('src', dataUri(r.mimeType, r.data));
        } else {
            n.setAttribute('src', TRANSPARENT);
            if (src) n.setAttribute('data-remote-src', src);
            n.setAttribute('alt', (n.getAttribute('alt') || '') + '（未内嵌/已拦截的图片）');
        }
    });
    doc.querySelectorAll('source[src],source[srcset]').forEach(function (n) {
        const src = n.getAttribute('src') || '';
        const r = index.find(src, base);
        n.removeAttribute('srcset');
        if (isImage(r)) n.setAttribute('src', dataUri(r.mimeType, r.data));
        else n.removeAttribute('src');
    });
    doc.querySelectorAll('video[poster]').forEach(function (n) {
        inlineAttrUrl(n, 'poster', archive, index, base);
    });
    doc.querySelectorAll('[background]').forEach(function (n) {
        inlineAttrUrl(n, 'background', archive, index, base);
    });
}

function cleanAnchors(doc) {
    doc.querySelectorAll('a[href]').forEach(function (a) {
        const href = a.getAttribute('href') || '';
        if (!/^https?:|^mailto:|^#/i.test(href)) a.removeAttribute('href');
        if (/^https?:/i.test(href)) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        }
    });
}

function protectDataImages(html, saved) {
    const base = 'https://webarchive.invalid/__inline_image__/';
    return String(html || '').replace(/(\ssrc\s*=\s*)(["'])(data:image\/(?:png|jpe?g|gif|webp|avif|bmp);[^"']*)\2/gi,
        function (m, pre, quote, uri) {
            const key = base + saved.length;
            saved.push(uri);
            return pre + quote + key + quote;
        });
}

function restoreDataImages(html, saved) {
    let out = String(html || '');
    for (let i = 0; i < saved.length; i++) {
        out = out.split('https://webarchive.invalid/__inline_image__/' + i).join(saved[i]);
    }
    return out;
}

function shell(title, css, bodyHtml) {
    const csp = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; "
        + "media-src data:; script-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'self'";
    return '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">'
        + '<title>' + String(title || 'WebArchive').replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        }) + '</title>'
        + '<style>html,body{margin:0;padding:16px;background:#fff;color:#111;'
        + 'font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;word-break:break-word}'
        + 'img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}'
        + 'td,th{border:1px solid #ddd;padding:4px 6px}a{color:#0b63ce}pre{white-space:pre-wrap}'
        + 'iframe.wa-frame{display:block;width:100%;height:340px;border:1px solid #ddd;border-radius:6px;background:#fff}'
        + '</style>'
        + (css ? '<style>' + css + '</style>' : '')
        + '</head><body>' + bodyHtml + '</body></html>';
}

/**
 * @param {object} archive parseWebArchive 的结果
 * @param {(html:string)=>Promise<string>|string} [sanitizeBody] 宿主后端消毒钩子
 */
export async function buildWebArchiveDoc(archive, sanitizeBody, depth) {
    const main = archive.main || {};
    if (!main.text) throw new Error('WebArchive 主资源为空');
    if (!/html/i.test(main.mimeType || '') && !/^\s*</.test(main.text)) {
        throw new Error('WebArchive 主资源不是 HTML');
    }
    if (main.text.length > MAX_HTML) throw new Error('WebArchive 主 HTML 超过 8MB，不预览');
    const base = main.url || 'https://webarchive.invalid/page.html';
    const index = makeIndex(archive);
    const doc = new DOMParser().parseFromString(main.text, 'text/html');
    if (!doc.body) throw new Error('WebArchive 主 HTML 解析失败');
    const title = (doc.title || '').trim();
    const css = extractCss(doc, archive, index, base);

    // WebSubframeArchives：按 iframe src 对齐子归档，换成可穿过消毒器的空 slot，
    // 最终再填入嵌套 sandbox。最多展开 2 层，避免递归炸弹。
    const frameByUrl = new Map();
    for (const f of archive.subframeArchives || []) {
        if (f && f.main && f.main.url) frameByUrl.set(resolveUrl(f.main.url, base), f);
    }
    const frameSlots = [];
    doc.querySelectorAll('iframe').forEach(function (n) {
        const src = n.getAttribute('src') || '';
        const slot = doc.createElement('div');
        slot.className = 'wa-frame-slot';
        slot.id = 'wa-frame-' + frameSlots.length;
        slot.setAttribute('data-wa-frame', String(frameSlots.length));
        frameSlots.push({ archive: frameByUrl.get(resolveUrl(src, base)) || null, node: slot });
        n.replaceWith(slot);
    });

    let bodyHtml = doc.body.innerHTML;
    if (sanitizeBody) {
        // 后端氨水/前端 sanitizeSystemHtml 都会删 data: 图片；先换成 https 占位，
        // 消毒后再还原，最后才由 inlineImages 决定保留还是拦截。
        const saved = [];
        const protectedHtml = protectDataImages(bodyHtml, saved);
        try { bodyHtml = restoreDataImages(await sanitizeBody(protectedHtml), saved); }
        catch (e) { /* 宿主消毒不可用时仍走下面的本地清理 */ }
    }
    const out = new DOMParser().parseFromString('<!doctype html><html><body>' + bodyHtml + '</body></html>', 'text/html');
    out.querySelectorAll(BAD).forEach(function (n) { n.remove(); });
    cleanAttributes(out);
    inlineImages(out, archive, index, base);
    cleanAnchors(out);
    for (let i = 0; i < frameSlots.length; i++) {
        const entry = frameSlots[i];
        const slot = out.getElementById('wa-frame-' + i) || out.querySelector('[data-wa-frame="' + i + '"]');
        if (!slot) continue;
        if (!entry.archive || (depth || 0) >= 2) { slot.remove(); continue; }
        try {
            const nested = await buildWebArchiveDoc(entry.archive, sanitizeBody, (depth || 0) + 1);
            const nf = out.createElement('iframe');
            nf.className = 'wa-frame';
            nf.setAttribute('sandbox', 'allow-same-origin');
            nf.setAttribute('referrerpolicy', 'no-referrer');
            nf.title = nested.title || '子框架';
            nf.srcdoc = nested.html;
            slot.replaceWith(nf);
        } catch (e) {
            slot.remove();
        }
    }
    return {
        title: title || base,
        css: css,
        html: shell(title || base, css, out.body ? out.body.innerHTML : ''),
        bodyText: out.body ? out.body.textContent || '' : '',
    };
}

export const webarchive = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('WebArchive 超过 30MB，不预览');
        let archive;
        try {
            archive = parseWebArchive(new Uint8Array(await ctx.rec.blob.arrayBuffer()));
        } catch (e) {
            throw new Error('WebArchive 解析失败：' + (e && e.message || e));
        }
        const built = await buildWebArchiveDoc(archive);

        const wrap = el('div', 'hpv-webarchive');
        const head = el('div', 'hpv-webarchive-head');
        head.appendChild(el('strong', 'hpv-webarchive-title', built.title || ctx.rec.name || 'WebArchive'));
        const bits = [
            archive.format === 'binary' ? 'binary plist' : 'XML plist',
            (archive.subresources.length || 0) + ' 个子资源',
        ];
        if (archive.subframeArchives && archive.subframeArchives.length) {
            bits.push(archive.subframeArchives.length + ' 个子框架');
        }
        bits.push(formatBytes(ctx.rec.blob.size), 'sandbox');
        head.appendChild(el('span', 'hpv-webarchive-meta', bits.join(' · ')));
        wrap.appendChild(head);

        const frame = document.createElement('iframe');
        frame.className = 'hpv-webarchive-frame';
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = built.title || 'WebArchive 正文';
        frame.srcdoc = built.html;
        wrap.appendChild(frame);
        ctx.root.appendChild(wrap);
        ctx.setFoot('WebArchive · ' + (archive.format === 'binary' ? 'binary plist' : 'XML plist')
            + ' · HTML 清理 + sandbox（脚本/远程资源已禁）');
        return function () { frame.removeAttribute('srcdoc'); };
    },
};

export default webarchive;
