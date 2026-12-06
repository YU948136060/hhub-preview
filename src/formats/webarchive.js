// formats/webarchive.js — Safari .webarchive（binary/XML plist）解析
//
// 只做资源模型，不碰 DOM：binary plist（bplist00）与 XML plist 都归一成
// `{main, subresources, subframeArchives}`，主资源正文按声明的文本编码解码。
// 渲染层负责 HTML 清理、CSS/图片内联和 sandbox；这里不做网络请求。
import { parseXml } from './xml.js';

const MAX_OBJECTS = 1000000;
const MAX_RESOURCES = 20000;
const MAX_FRAME_DEPTH = 3;

function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    if (typeof input === 'string') return new TextEncoder().encode(input);
    return new Uint8Array(0);
}

function readUIntBE(bytes, off, size) {
    if (off < 0 || size < 1 || off + size > bytes.length) throw new Error('plist 越界');
    let n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + bytes[off + i];
    return n;
}

function readSIntBE(bytes, off, size) {
    const u = readUIntBE(bytes, off, size);
    const bits = size * 8;
    if (size < 8 && u >= Math.pow(2, bits - 1)) return u - Math.pow(2, bits);
    if (size === 8 && u >= 9223372036854775808) return u - 18446744073709551616;
    return u;
}

function readDouble(bytes, off) {
    if (off + 8 > bytes.length) throw new Error('plist 浮点越界');
    const b = bytes.subarray(off, off + 8);
    const le = new Uint8Array(8);
    for (let i = 0; i < 8; i++) le[i] = b[7 - i];
    return new DataView(le.buffer).getFloat64(0, true);
}

function readFloat(bytes, off) {
    if (off + 4 > bytes.length) throw new Error('plist 浮点越界');
    const b = bytes.subarray(off, off + 4);
    const le = new Uint8Array(4);
    for (let i = 0; i < 4; i++) le[i] = b[3 - i];
    return new DataView(le.buffer).getFloat32(0, true);
}

function utf16be(bytes, off, units) {
    if (off + units * 2 > bytes.length) throw new Error('plist UTF-16 越界');
    let s = '';
    for (let i = 0; i < units; i++) {
        const u = (bytes[off + i * 2] << 8) | bytes[off + i * 2 + 1];
        s += String.fromCharCode(u);
    }
    return s;
}

function latin1(bytes, off, len) {
    if (off + len > bytes.length) throw new Error('plist 字符串越界');
    let s = '';
    for (let i = 0; i < len; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(off + i, off + Math.min(len, i + 0x8000)));
    }
    return s;
}

/** bplist00 头（前 8 字节）。 */
export function isBinaryPlist(bytes) {
    const b = toBytes(bytes);
    return b.length >= 8 && b[0] === 0x62 && b[1] === 0x70 && b[2] === 0x6c
        && b[3] === 0x69 && b[4] === 0x73 && b[5] === 0x74
        && b[6] === 0x30 && b[7] === 0x30;
}

/**
 * 解析 Apple binary plist。支持 null/bool/int/real/date/data/ASCII/UTF-16BE/
 * UTF-8/UID/array/set/dict；不认识的扩展类型直接报错，不静默丢资源。
 */
export function parseBinaryPlist(input) {
    const bytes = toBytes(input);
    if (!isBinaryPlist(bytes)) throw new Error('不是 binary plist');
    if (bytes.length < 8 + 32) throw new Error('binary plist 过短');
    const trailer = bytes.length - 32;
    const offsetSize = bytes[trailer + 6];
    const refSize = bytes[trailer + 7];
    const numObjects = readUIntBE(bytes, trailer + 8, 8);
    const topObject = readUIntBE(bytes, trailer + 16, 8);
    const table = readUIntBE(bytes, trailer + 24, 8);
    if (offsetSize < 1 || offsetSize > 8 || refSize < 1 || refSize > 8) {
        throw new Error('binary plist 偏移/引用宽度非法');
    }
    if (!numObjects || numObjects > MAX_OBJECTS || topObject >= numObjects) {
        throw new Error('binary plist 对象数非法');
    }
    if (table < 8 || table + numObjects * offsetSize > trailer) {
        throw new Error('binary plist 偏移表越界');
    }
    const offsets = new Array(numObjects);
    for (let i = 0; i < numObjects; i++) {
        const off = readUIntBE(bytes, table + i * offsetSize, offsetSize);
        if (off < 8 || off >= table) throw new Error('binary plist 对象偏移越界');
        offsets[i] = off;
    }

    const cache = new Map();
    const visiting = new Set();

    function readCount(off, info) {
        if (info !== 0xf) return { count: info, next: off };
        if (off + 1 > bytes.length) throw new Error('binary plist 长度越界');
        const marker = bytes[off];
        if ((marker >> 4) !== 1) throw new Error('binary plist 长度不是整数');
        const size = 1 << (marker & 0xf);
        if (size > 8) throw new Error('binary plist 长度过宽');
        return { count: readUIntBE(bytes, off + 1, size), next: off + 1 + size };
    }

    function readRefs(off, count) {
        if (off + count * refSize > table) throw new Error('binary plist 引用越界');
        const out = new Array(count);
        for (let i = 0; i < count; i++) {
            const ref = readUIntBE(bytes, off + i * refSize, refSize);
            if (ref >= numObjects) throw new Error('binary plist 引用编号越界');
            out[i] = ref;
        }
        return { refs: out, next: off + count * refSize };
    }

    function readObject(index, depth) {
        if (depth > 64) throw new Error('binary plist 嵌套过深');
        if (cache.has(index)) return cache.get(index);
        if (visiting.has(index)) throw new Error('binary plist 循环引用');
        visiting.add(index);
        const off = offsets[index];
        const marker = bytes[off];
        const type = marker >> 4;
        const info = marker & 0xf;
        let value;
        if (type === 0x0) {
            if (info === 0x0) value = null;
            else if (info === 0x8) value = false;
            else if (info === 0x9) value = true;
            else throw new Error('binary plist 不支持的空类型');
        } else if (type === 0x1) {
            let n;
            if (info === 0xf) {
                if (off + 1 > bytes.length || (bytes[off + 1] >> 4) !== 1) throw new Error('binary plist 整数长度非法');
                n = 1 << (bytes[off + 1] & 0xf);
                if (n > 8) throw new Error('binary plist 整数过宽');
                value = readSIntBE(bytes, off + 2, n);
            } else {
                n = 1 << info;
                if (n > 8) throw new Error('binary plist 整数过宽');
                value = readSIntBE(bytes, off + 1, n);
            }
        } else if (type === 0x2) {
            const n = info === 0xf
                ? 1 << (bytes[off + 1] & 0xf)
                : 1 << info;
            if (n === 4) value = readFloat(bytes, off + 1);
            else if (n === 8) value = readDouble(bytes, off + 1);
            else throw new Error('binary plist 浮点宽度非法');
        } else if (type === 0x3) {
            const sec = readDouble(bytes, off + 1);
            value = new Date(Date.UTC(2001, 0, 1) + sec * 1000).toISOString();
        } else if (type === 0x4) {
            const c = readCount(off + 1, info);
            if (c.next + c.count > table) throw new Error('binary plist data 越界');
            value = bytes.slice(c.next, c.next + c.count);
        } else if (type === 0x5) {
            const c = readCount(off + 1, info);
            value = latin1(bytes, c.next, c.count);
        } else if (type === 0x6) {
            const c = readCount(off + 1, info);
            value = utf16be(bytes, c.next, c.count);
        } else if (type === 0x7) {
            const c = readCount(off + 1, info);
            if (c.next + c.count > table) throw new Error('binary plist UTF-8 越界');
            value = new TextDecoder('utf-8').decode(bytes.subarray(c.next, c.next + c.count));
        } else if (type === 0x8) {
            const n = info + 1;
            const uid = readUIntBE(bytes, off + 1, n);
            value = { uid: uid };
        } else if (type === 0xa || type === 0xb || type === 0xc) {
            const c = readCount(off + 1, info);
            const r = readRefs(c.next, c.count);
            value = r.refs.map(function (ref) { return readObject(ref, depth + 1); });
        } else if (type === 0xd) {
            const c = readCount(off + 1, info);
            const r = readRefs(c.next, c.count * 2);
            value = {};
            for (let i = 0; i < c.count; i++) {
                const k = readObject(r.refs[i], depth + 1);
                const v = readObject(r.refs[c.count + i], depth + 1);
                if (typeof k !== 'string') throw new Error('binary plist 字典键不是字符串');
                value[k] = v;
            }
        } else {
            throw new Error('binary plist 不支持的对象类型 0x' + type.toString(16));
        }
        visiting.delete(index);
        cache.set(index, value);
        return value;
    }

    return readObject(topObject, 0);
}

/** 解码 XML plist 文本（UTF-8 / UTF-16 BOM）。 */
export function decodePlistText(input) {
    const b = toBytes(input);
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
        return new TextDecoder('utf-8').decode(b.subarray(3));
    }
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(b.subarray(2));
    }
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
        const swapped = new Uint8Array(b.length - 2);
        for (let i = 2; i + 1 < b.length; i += 2) {
            swapped[i - 2] = b[i + 1];
            swapped[i - 1] = b[i];
        }
        return new TextDecoder('utf-16le').decode(swapped);
    }
    return new TextDecoder('utf-8').decode(b);
}

function base64ToBytes(s) {
    const clean = String(s || '').replace(/[^A-Za-z0-9+/=]/g, '');
    if (!clean) return new Uint8Array(0);
    try {
        const bin = atob(clean);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
        return out;
    } catch (e) {
        // 宽松回退：忽略非法字符与缺失填充
        const out = [];
        let buf = 0, bits = 0;
        for (let i = 0; i < clean.length; i++) {
            const c = clean.charCodeAt(i);
            if (c === 61) break;
            let v = -1;
            if (c >= 65 && c <= 90) v = c - 65;
            else if (c >= 97 && c <= 122) v = c - 71;
            else if (c >= 48 && c <= 57) v = c + 4;
            else if (c === 43) v = 62;
            else if (c === 47) v = 63;
            if (v < 0) continue;
            buf = (buf << 6) | v;
            bits += 6;
            if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
        }
        return new Uint8Array(out);
    }
}

function xmlValue(node) {
    if (!node) return null;
    const tag = String(node.name || '').toLowerCase();
    if (tag === 'dict') {
        const out = {};
        const kids = node.children || [];
        for (let i = 0; i + 1 < kids.length; i += 2) {
            if (String(kids[i].name).toLowerCase() !== 'key') continue;
            out[kids[i].text] = xmlValue(kids[i + 1]);
        }
        return out;
    }
    if (tag === 'array') return (node.children || []).map(xmlValue);
    if (tag === 'data') return base64ToBytes(node.text || '');
    if (tag === 'string') return node.text || '';
    if (tag === 'key') return node.text || '';
    if (tag === 'integer') {
        const n = parseInt(String(node.text || '').trim(), 10);
        return Number.isFinite(n) ? n : 0;
    }
    if (tag === 'real') {
        const n = parseFloat(String(node.text || '').trim());
        return Number.isFinite(n) ? n : 0;
    }
    if (tag === 'true') return true;
    if (tag === 'false') return false;
    if (tag === 'date') return String(node.text || '').trim();
    if (tag === 'uid') {
        const n = parseInt(String(node.text || '').trim(), 10);
        return { uid: Number.isFinite(n) ? n : 0 };
    }
    return node.text || '';
}

/** 解析 XML plist；根不是 `<plist>` 时也接受直接的 dict/array。 */
export function parseXmlPlist(input) {
    const root = parseXml(decodePlistText(input));
    if (!root) throw new Error('XML plist 为空');
    const tag = String(root.name || '').toLowerCase();
    if (tag === 'plist') {
        const first = (root.children || [])[0];
        if (!first) throw new Error('XML plist 没有根值');
        return xmlValue(first);
    }
    if (tag === 'dict' || tag === 'array') return xmlValue(root);
    throw new Error('不是 XML plist');
}

const MIME_BY_EXT = {
    html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml',
    css: 'text/css', js: 'application/javascript', mjs: 'application/javascript',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
    json: 'application/json', xml: 'application/xml', txt: 'text/plain',
};

function inferMime(url) {
    const m = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(String(url || ''));
    return m ? (MIME_BY_EXT[m[1].toLowerCase()] || '') : '';
}

const ENCODING_ALIASES = {
    'utf8': 'utf-8', 'utf-8': 'utf-8', 'unicode-1-1-utf-8': 'utf-8',
    'utf16': 'utf-16le', 'utf-16': 'utf-16le', 'utf-16le': 'utf-16le', 'utf-16be': 'utf-16be',
    'iso-8859-1': 'iso-8859-1', 'latin1': 'iso-8859-1', 'windows-1252': 'windows-1252',
    'gb2312': 'gbk', 'gb18030': 'gb18030', 'gbk': 'gbk', 'big5': 'big5',
};

/** 按 BOM / 声明编码解码资源正文；未知编码回退 UTF-8。 */
export function decodeResourceText(data, encoding) {
    const b = data instanceof Uint8Array ? data : toBytes(data);
    let enc = String(encoding || '').trim().toLowerCase().replace(/^["']|["']$/g, '');
    enc = ENCODING_ALIASES[enc] || enc;
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
        return new TextDecoder('utf-8').decode(b.subarray(3));
    }
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(b.subarray(2));
    }
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
        const swapped = new Uint8Array(b.length - 2);
        for (let i = 2; i + 1 < b.length; i += 2) {
            swapped[i - 2] = b[i + 1];
            swapped[i - 1] = b[i];
        }
        return new TextDecoder('utf-16le').decode(swapped);
    }
    try { return new TextDecoder(enc || 'utf-8').decode(b); }
    catch (e) { return new TextDecoder('utf-8').decode(b); }
}

function resource(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('WebArchive 资源不是字典');
    }
    const data = raw.WebResourceData instanceof Uint8Array ? raw.WebResourceData : toBytes(raw.WebResourceData);
    const url = String(raw.WebResourceURL || '');
    const mimeType = String(raw.WebResourceMIMEType || inferMime(url) || 'application/octet-stream');
    const encoding = String(raw.WebResourceTextEncodingName || '');
    return {
        url: url,
        mimeType: mimeType,
        encoding: encoding,
        data: data,
        size: data.length,
    };
}

/**
 * @param {Uint8Array|ArrayBuffer|string} input
 * @returns {{kind:'webarchive', format:'binary'|'xml', main:object, subresources:object[], subframeArchives:object[]}}
 */
export function parseWebArchive(input, depth) {
    const bytes = toBytes(input);
    if (!bytes.length) throw new Error('WebArchive 为空');
    const d = depth || 0;
    let root, format;
    if (isBinaryPlist(bytes)) {
        format = 'binary';
        root = parseBinaryPlist(bytes);
    } else {
        format = 'xml';
        root = parseXmlPlist(bytes);
    }
    if (!root || typeof root !== 'object' || Array.isArray(root)) {
        throw new Error('WebArchive 根不是字典');
    }
    if (!root.WebMainResource) throw new Error('WebArchive 缺少 WebMainResource');
    const main = resource(root.WebMainResource);
    main.text = decodeResourceText(main.data, main.encoding);
    const rawSubs = root.WebSubresources == null ? [] : root.WebSubresources;
    if (!Array.isArray(rawSubs)) throw new Error('WebSubresources 不是数组');
    if (rawSubs.length > MAX_RESOURCES) throw new Error('WebArchive 子资源过多');
    const subresources = rawSubs.map(resource);
    const rawFrames = root.WebSubframeArchives == null ? [] : root.WebSubframeArchives;
    const subframeArchives = [];
    if (Array.isArray(rawFrames) && d < MAX_FRAME_DEPTH) {
        for (const f of rawFrames.slice(0, 32)) {
            try {
                if (f && typeof f === 'object' && !(f instanceof Uint8Array) && f.WebMainResource) {
                    subframeArchives.push(parseWebArchive(f, d + 1));
                } else {
                    subframeArchives.push(parseWebArchive(toBytes(f), d + 1));
                }
            } catch (e) {
                subframeArchives.push({ kind: 'webarchive', error: String(e && e.message || e), main: null, subresources: [], subframeArchives: [] });
            }
        }
    }
    return {
        kind: 'webarchive',
        format: format,
        main: main,
        subresources: subresources,
        subframeArchives: subframeArchives,
    };
}

export const api = {
    parseWebArchive, parseBinaryPlist, parseXmlPlist,
    isBinaryPlist, decodePlistText, decodeResourceText,
};
