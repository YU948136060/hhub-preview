// viewers/mhtml.js — MHTML（multipart/related 归档）预览
//
// 本地 MIME 解析 → HTML 清理 → Content-Location/CID 内嵌图换成 data: → sandbox iframe。
// 远程图片/CSS 一律不加载；脚本、表单、iframe/object 全部移除。
import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseEml } from '../formats/mime.js';

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;
const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
}
function dataUri(a) {
    return 'data:' + a.contentType + ';base64,' + b64(a.bytes);
}
function norm(u) {
    try { return new URL(String(u), 'https://mhtml.invalid/').href; }
    catch (e) { return String(u || ''); }
}
function baseName(u) {
    try { return new URL(String(u), 'https://mhtml.invalid/').pathname.split('/').pop() || ''; }
    catch (e) { return String(u || '').split('/').pop() || ''; }
}
function findByUrl(atts, src) {
    const s = norm(src), b = baseName(src);
    return atts.find(function (a) {
        const loc = a.location ? norm(a.location) : '';
        return (loc && loc === s) || (a.contentId && ('cid:' + a.contentId) === src);
    }) || atts.find(function (a) { return a.location && baseName(a.location) === b; }) || null;
}

function buildDoc(msg) {
    const doc = new DOMParser().parseFromString(String(msg.html || ''), 'text/html');
    if (!doc.body) return '';
    const BAD = 'script,template,iframe,object,embed,form,input,button,textarea,select,option,base,meta,link,frame,frameset,applet,portal,fencedframe';
    doc.body.querySelectorAll(BAD).forEach(function (n) { n.remove(); });
    doc.body.querySelectorAll('*').forEach(function (n) {
        Array.prototype.slice.call(n.attributes || []).forEach(function (a) {
            const name = a.name.toLowerCase();
            if (name.indexOf('on') === 0 || name === 'srcdoc' || name === 'formaction') n.removeAttribute(a.name);
            if ((/^(href|src|xlink:href|srcset|poster|data|action|background)$/.test(name))
                && /^\s*(javascript|vbscript|data:text\/html)/i.test(a.value || '')) n.removeAttribute(a.name);
            if (name === 'style' && /(javascript|vbscript)\s*:/i.test(a.value || '')) n.removeAttribute(a.name);
        });
        if (n.tagName === 'IMG') {
            const src = n.getAttribute('src') || '';
            const a = findByUrl(msg.attachments || [], src);
            if (a && /^image\//i.test(a.contentType || '') && a.bytes.length <= MAX_IMAGE && !/svg/i.test(a.contentType)) {
                n.setAttribute('src', dataUri(a));
                n.removeAttribute('srcset');
            } else {
                n.setAttribute('src', TRANSPARENT);
                n.setAttribute('data-remote-src', src);
                n.setAttribute('alt', (n.getAttribute('alt') || '') + '（未内嵌/已拦截的图片）');
            }
        }
    });
    doc.body.querySelectorAll('a[href]').forEach(function (a) {
        const href = a.getAttribute('href') || '';
        if (!/^https?:|^mailto:|^#/i.test(href)) a.removeAttribute('href');
        if (/^https?:/i.test(href)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
    });
    const csp = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:; base-uri 'none'; form-action 'none'";
    return '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">'
        + '<style>html,body{margin:0;padding:16px;background:#fff;color:#111;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;word-break:break-word}'
        + 'img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #ddd;padding:4px 6px}a{color:#0b63ce}'
        + 'pre{white-space:pre-wrap}</style></head><body>' + doc.body.innerHTML + '</body></html>';
}

export const mhtml = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('MHTML 超过 30MB，不预览');
        let msg;
        try { msg = parseEml(new Uint8Array(await ctx.rec.blob.arrayBuffer())); }
        catch (e) { throw new Error('MHTML 解析失败：' + (e && e.message || e)); }
        if (!msg.html) throw new Error('MHTML 里没有 text/html 部分');

        const wrap = el('div', 'hpv-mhtml');
        const head = el('div', 'hpv-mhtml-head');
        head.appendChild(el('strong', 'hpv-mhtml-title', msg.subject || ctx.rec.name || 'MHTML 归档'));
        head.appendChild(el('span', 'hpv-mhtml-meta',
            (msg.attachments.length + ' 个内嵌资源') + ' · ' + formatBytes(ctx.rec.blob.size) + ' · sandbox'));
        wrap.appendChild(head);
        const frame = document.createElement('iframe');
        frame.className = 'hpv-mhtml-frame';
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = 'MHTML 正文';
        frame.srcdoc = buildDoc(msg);
        wrap.appendChild(frame);
        ctx.root.appendChild(wrap);
        ctx.setFoot('MHTML · 本地 MIME 解析 · HTML 清理 + sandbox（脚本/远程资源已禁）');
        return function () { frame.removeAttribute('srcdoc'); };
    },
};

export default mhtml;
