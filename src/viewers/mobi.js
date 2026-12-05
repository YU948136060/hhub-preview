import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { readPdb, parsePalmDoc, parseMobiHeader, readText, decodeText } from '../formats/mobi_parse.js';

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_SHOW = 2 * 1024 * 1024;

function htmlToText(s) {
    return String(s || '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n')
        .replace(/<li[^>]*>/gi, '• ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export const mobi = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('MOBI 超过 100MB，不预览');
        const bytes = new Uint8Array(await ctx.rec.blob.arrayBuffer());
        const pdb = readPdb(bytes);
        const pd = parsePalmDoc(pdb.records[0]);
        const header = parseMobiHeader(pdb.records[0]);
        if (pd.encryption) throw new Error('MOBI 有 DRM/加密，不能预览');
        let raw;
        try { raw = readText(pdb, 0, pd, header); }
        catch (e) { throw new Error('MOBI 文本解压失败：' + (e && e.message || e)); }
        const encoding = header ? header.encoding : 1252;
        const text = htmlToText(decodeText(raw, encoding));
        const title = (header && header.title) || pdb.name || ctx.rec.name || 'MOBI';
        const creator = header && header.exth && header.exth.creator && header.exth.creator[0];

        const wrap = el('div', 'hpv-mobi');
        const head = el('div', 'hpv-mobi-head');
        head.appendChild(el('h2', 'hpv-mobi-title', title));
        if (creator) head.appendChild(el('div', 'hpv-mobi-creator', creator));
        const meta = [];
        meta.push('MOBI ' + (header ? 'v' + header.version : 'PalmDOC'));
        meta.push('压缩 ' + pd.compression);
        meta.push(formatBytes(ctx.rec.blob.size));
        head.appendChild(el('div', 'hpv-mobi-meta', meta.join(' · ')));
        wrap.appendChild(head);
        if (!text) throw new Error('MOBI 里没有可显示文本');
        const shown = text.length > MAX_SHOW ? text.slice(0, MAX_SHOW) : text;
        const body = el('div', 'hpv-mobi-text', shown);
        wrap.appendChild(body);
        if (text.length > MAX_SHOW) wrap.appendChild(el('div', 'hpv-mobi-note',
            '文本超过 2MB，只显示前 2MB（完整文本 ' + text.length + ' 字符）'));
        wrap.appendChild(el('div', 'hpv-mobi-note',
            '基础文本模式：HTML 已转纯文本；KF8 版式、图片、目录、字体未还原。'));
        ctx.root.appendChild(wrap);
        ctx.setFoot('MOBI · ' + title + ' · ' + (header ? 'v' + header.version : 'PalmDOC')
            + ' · ' + formatBytes(ctx.rec.blob.size));
    },
};

export default mobi;
