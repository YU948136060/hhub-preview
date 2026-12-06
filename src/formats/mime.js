// formats/mime.js — 自研 EML/MHTML MIME 解析（纯逻辑，Node 可测）
//
// 只做 RFC 5322 头 + MIME 多部分（text/plain、text/html、附件、内联图）的常用子集：
//   · 头展开 / RFC 2047 编码字（=?UTF-8?B?...?=）；
//   · base64 / quoted-printable / 7bit / 8bit；
//   · multipart/* 递归、Content-Disposition 文件名、Content-ID（cid: 内联图）；
//   · 字符集解码（utf-8/gbk/big5/latin-1…，未知回退 utf-8）。
// 不做：DKIM 验证、TNEF winmail.dat、S/MIME 解密、极端 malformed 修复。
const CHARSET_ALIASES = {
    'utf8': 'utf-8', 'utf-8': 'utf-8', 'us-ascii': 'utf-8', 'ascii': 'utf-8',
    'gb2312': 'gbk', 'gb18030': 'gb18030', 'gbk': 'gbk', 'big5': 'big5',
    'iso-8859-1': 'iso-8859-1', 'latin1': 'iso-8859-1', 'windows-1252': 'windows-1252',
    'ks_c_5601-1987': 'euc-kr', 'euc-kr': 'euc-kr', 'shift_jis': 'shift_jis', 'sjis': 'shift_jis',
};

function bytesOf(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    return new TextEncoder().encode(String(input));
}
function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return s;
}
function bytesFromLatin1(s) {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
}
export function normalizeCharset(cs) {
    const k = String(cs || '').trim().toLowerCase().replace(/^["']|["']$/g, '');
    return CHARSET_ALIASES[k] || k || 'utf-8';
}
export function decodeBytes(bytes, charset) {
    const cs = normalizeCharset(charset);
    try { return new TextDecoder(cs, { fatal: false }).decode(bytes); }
    catch (e) { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); }
}
export function decodeBase64(s) {
    const clean = String(s || '').replace(/[^A-Za-z0-9+/=]/g, '');
    try {
        const bin = atob(clean);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    } catch (e) { return bytesFromLatin1(String(s || '')); }
}
export function decodeQuotedPrintable(s) {
    const src = String(s || '');
    const out = [];
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (c !== '=') { out.push(src.charCodeAt(i) & 255); continue; }
        if (src[i + 1] === '\r' && src[i + 2] === '\n') { i += 2; continue; }
        if (src[i + 1] === '\n') { i += 1; continue; }
        const hex = src.slice(i + 1, i + 3);
        if (/^[0-9A-Fa-f]{2}$/.test(hex)) { out.push(parseInt(hex, 16)); i += 2; }
        else out.push(61);
    }
    return new Uint8Array(out);
}
export function decodeHeaderWords(s) {
    let t = String(s || '');
    // 相邻编码字之间的空白按 RFC 2047 应忽略
    t = t.replace(/(\?=)\s+(=\?)/g, '$1$2');
    return t.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, function (m, cs, enc, data) {
        let bytes;
        if (enc === 'B' || enc === 'b') bytes = decodeBase64(data);
        else bytes = decodeQuotedPrintable(data.replace(/_/g, ' '));
        return decodeBytes(bytes, cs);
    });
}
function splitOutside(text, sep) {
    const out = [];
    let cur = '', quote = false, depth = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"') quote = !quote;
        else if (!quote && c === '(') depth++;
        else if (!quote && c === ')' && depth) depth--;
        if (c === sep && !quote && !depth) { out.push(cur); cur = ''; continue; }
        cur += c;
    }
    out.push(cur);
    return out;
}
export function parseParams(value) {
    const parts = splitOutside(String(value || ''), ';');
    const out = { type: (parts.shift() || '').trim().toLowerCase(), params: {} };
    parts.forEach(function (p) {
        const i = p.indexOf('=');
        if (i < 0) return;
        let k = p.slice(0, i).trim().toLowerCase();
        let v = p.slice(i + 1).trim();
        if (v.charAt(0) === '"' && v.charAt(v.length - 1) === '"') v = v.slice(1, -1).replace(/\\(.)/g, '$1');
        const star = /\*$/.test(k);
        if (star) {
            k = k.slice(0, -1);
            const m = /^([^']*)'[^']*'(.*)$/.exec(v);
            if (m) v = decodeBytes(percentBytes(m[2]), m[1] || 'utf-8');
        }
        if (k) out.params[k] = v;
    });
    return out;
}
function percentBytes(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '%' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
            out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2;
        } else out.push(s.charCodeAt(i) & 255);
    }
    return new Uint8Array(out);
}
export function parseHeaders(headerText) {
    const text = String(headerText || '').replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    const list = [];
    let cur = null;
    lines.forEach(function (line) {
        if ((line.charAt(0) === ' ' || line.charAt(0) === '\t') && cur) {
            cur.value += ' ' + line.trim();
            return;
        }
        const i = line.indexOf(':');
        if (i <= 0) return;
        cur = { name: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
        list.push(cur);
    });
    const map = {};
    list.forEach(function (h) {
        const k = h.name.toLowerCase();
        map[k] = map[k] == null ? h.value : map[k] + ', ' + h.value;
    });
    return { list: list, map: map };
}
export function parseAddressList(value) {
    const decoded = decodeHeaderWords(value);
    return splitOutside(decoded, ',').map(function (s) {
        return s.trim();
    }).filter(Boolean).map(function (s) {
        const m = /^(.*)<([^>]+)>$/.exec(s);
        if (m) {
            return { name: m[1].trim().replace(/^"|"$/g, ''), email: m[2].trim() };
        }
        if (s.indexOf('@') >= 0) return { name: '', email: s };
        return { name: s, email: '' };
    });
}
function splitHeaderBody(raw) {
    const m = /\r?\n\r?\n/.exec(raw);
    if (!m) return { header: raw, body: '' };
    return { header: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
}
function splitMultipart(body, boundary) {
    const esc = String(boundary).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('^--' + esc + '(--)?[ \\t]*$', 'gm');
    const marks = [];
    let m;
    while ((m = re.exec(body))) marks.push({ start: m.index, end: re.lastIndex, close: !!m[1] });
    if (!marks.length) return [body];
    const parts = [];
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].close) break;
        const start = marks[i].end;
        const end = i + 1 < marks.length ? marks[i + 1].start : body.length;
        let p = body.slice(start, end);
        p = p.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
        parts.push(p);
    }
    return parts;
}
function decodeTransfer(body, cte, rawBytes) {
    const enc = String(cte || '').toLowerCase().trim();
    if (enc === 'base64') return decodeBase64(body);
    if (enc === 'quoted-printable') return decodeQuotedPrintable(body);
    return rawBytes;
}
function addAttachment(acc, name, ctype, bytes, inline, contentId, location) {
    acc.attachments.push({
        filename: decodeHeaderWords(name || ('attachment-' + (acc.attachments.length + 1))),
        contentType: ctype || 'application/octet-stream',
        bytes: bytes, inline: !!inline, contentId: contentId || '',
        location: location || '',
    });
}
function parsePart(headers, body, depth, acc) {
    const map = headers.map;
    const ct = parseParams(map['content-type'] || 'text/plain');
    const disp = parseParams(map['content-disposition'] || '');
    const rawBytes = bytesFromLatin1(body);
    const bytes = decodeTransfer(body, map['content-transfer-encoding'], rawBytes);
    const filename = disp.params.filename || ct.params.name || '';
    const cid = String(map['content-id'] || '').replace(/^<|>$/g, '');
    const inline = disp.type === 'inline' || (!filename && !!cid);

    if (/^multipart\//.test(ct.type)) {
        const boundary = ct.params.boundary;
        if (!boundary) return;
        splitMultipart(body, boundary).forEach(function (p) {
            const sb = splitHeaderBody(p);
            const hs = parseHeaders(decodeBytes(bytesFromLatin1(sb.header), 'utf-8'));
            parsePart(hs, sb.body, depth + 1, acc);
        });
        return;
    }
    if (ct.type === 'message/rfc822') {
        addAttachment(acc, filename || 'message.eml', 'message/rfc822', bytes, false, cid, map['content-location'] || '');
        return;
    }
    if (disp.type === 'attachment' || (filename && !inline)) {
        addAttachment(acc, filename, ct.type || 'application/octet-stream', bytes, inline, cid, map['content-location'] || '');
        return;
    }
    if (ct.type === 'text/plain' || !ct.type) {
        if (filename) { addAttachment(acc, filename, ct.type || 'text/plain', bytes, inline, cid, map['content-location'] || ''); return; }
        if (!acc.text) acc.text = decodeBytes(bytes, ct.params.charset);
        return;
    }
    if (ct.type === 'text/html') {
        if (!acc.html) { acc.html = decodeBytes(bytes, ct.params.charset); acc.htmlLocation = map['content-location'] || ''; }
        return;
    }
    // 其它 image/*、application/*：内联图也当附件（HTML 里用 cid 引用）
    addAttachment(acc, filename, ct.type || 'application/octet-stream', bytes, inline, cid, map['content-location'] || '');
}

/** 解析 EML（Uint8Array / ArrayBuffer / 字符串） */
export function parseEml(input) {
    const bytes = bytesOf(input);
    const raw = latin1(bytes);
    const sb = splitHeaderBody(raw);
    const hs = parseHeaders(decodeBytes(bytesFromLatin1(sb.header), 'utf-8'));
    const acc = { text: '', html: '', htmlLocation: '', attachments: [] };
    parsePart(hs, sb.body, 0, acc);
    const map = hs.map;
    return {
        kind: 'eml', headers: map, headerList: hs.list,
        subject: decodeHeaderWords(map.subject || ''),
        from: parseAddressList(map.from || '')[0] || null,
        to: parseAddressList(map.to || ''),
        cc: parseAddressList(map.cc || ''),
        bcc: parseAddressList(map.bcc || ''),
        date: map.date || '',
        messageId: String(map['message-id'] || '').trim(),
        text: acc.text, html: acc.html, htmlLocation: acc.htmlLocation, attachments: acc.attachments,
        rawSize: bytes.length,
    };
}
