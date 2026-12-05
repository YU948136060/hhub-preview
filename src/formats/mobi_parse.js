// formats/mobi_parse.js — PalmDB / MOBI 头 / EXTH / PalmDOC 解压
// 从 HHub mobi_parse.js 迁入；Apache-2.0。
//
// 只做字节层：PDB 记录表、PalmDOC 头、MOBI 头、EXTH、尾部附加数据、
// PalmDOC 压缩。HUFF/CDIC 在 `mobi_huff.js`，KF8 在 `mobi_kf8.js`。
// 纯逻辑，无 DOM；Node 自测直接 import。
import { makeHuffcdic } from './mobi_huff.js';

export const MAX_MOBI_BYTES = 100 * 1024 * 1024;
export const MAX_TEXT_BYTES = 80 * 1024 * 1024;
export const MAX_TEXT_RECORDS = 12000;

const td1252 = typeof TextDecoder !== 'undefined' ? new TextDecoder('windows-1252') : null;
const tdUtf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
const tdUtf16be = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-16be') : null;

export function u16(b, o) {
    return ((b[o] || 0) << 8) | (b[o + 1] || 0);
}
export function u32(b, o) {
    return (b[o] || 0) * 0x1000000 + (b[o + 1] || 0) * 0x10000
        + (b[o + 2] || 0) * 0x100 + (b[o + 3] || 0);
}
export function magic(b, o) {
    return String.fromCharCode(b[o] || 0, b[o + 1] || 0, b[o + 2] || 0, b[o + 3] || 0);
}
export function encodingLabel(n) {
    return Number(n) === 65001 ? 'utf-8' : 'windows-1252';
}
export function decodeText(bytes, encoding) {
    if (!bytes || !bytes.length) return '';
    if (Number(encoding) === 65001) {
        try { return tdUtf8.decode(bytes); } catch (e) { /* 退回 1252 */ }
    }
    if (Number(encoding) === 65002 && tdUtf16be) {
        try { return tdUtf16be.decode(bytes); } catch (e) { /* 退回 1252 */ }
    }
    try { return (td1252 || tdUtf8).decode(bytes); } catch (e) {
        let s = '';
        for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return s;
    }
}
function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
}

/** PalmDB 头 + 记录表；每条记录是原文件的 subarray（不复制）。 */
export function readPdb(bytes) {
    if (!bytes || bytes.length < 78) throw new Error('不是有效的 PalmDB 文件');
    const num = u16(bytes, 76);
    if (!num || 78 + num * 8 > bytes.length) throw new Error('PalmDB 记录表损坏');
    const offsets = new Array(num);
    for (let i = 0; i < num; i++) offsets[i] = u32(bytes, 78 + i * 8);
    for (let i = 0; i < num; i++) {
        if (offsets[i] < 78 + num * 8 || offsets[i] > bytes.length) throw new Error('PalmDB 记录偏移越界');
        if (i && offsets[i] < offsets[i - 1]) throw new Error('PalmDB 记录偏移不是递增的');
    }
    const records = new Array(num);
    for (let i = 0; i < num; i++) {
        const end = i + 1 < num ? offsets[i + 1] : bytes.length;
        records[i] = bytes.subarray(offsets[i], end);
    }
    return {
        bytes,
        numRecords: num,
        name: latin1(bytes.subarray(0, 32)).replace(/\0+$/, ''),
        type: latin1(bytes.subarray(60, 64)),
        creator: latin1(bytes.subarray(64, 68)),
        offsets,
        records,
    };
}

/** EXTH：只把常用类型展开，同时保留原始 map 供调用方取 121/125/201 等。 */
export function parseExth(rec0, at, encoding) {
    if (at < 0 || at + 12 > rec0.length || magic(rec0, at) !== 'EXTH') return null;
    const len = u32(rec0, at + 4);
    const count = u32(rec0, at + 8);
    if (len < 12 || at + len > rec0.length || count > 2000) return null;
    const end = at + len;
    const raw = {};
    let p = at + 12;
    for (let i = 0; i < count && p + 8 <= end; i++) {
        const type = u32(rec0, p);
        const rlen = u32(rec0, p + 4);
        if (rlen < 8 || p + rlen > end) break;
        const data = rec0.subarray(p + 8, p + rlen);
        (raw[type] || (raw[type] = [])).push(data);
        p += rlen;
    }
    const text = function (type) {
        const a = raw[type];
        return a && a.length ? decodeText(a[0], encoding).replace(/\0+$/, '') : '';
    };
    const many = function (type) {
        return (raw[type] || []).map(function (b) { return decodeText(b, encoding).replace(/\0+$/, ''); }).filter(Boolean);
    };
    return {
        length: len,
        count: raw,
        title: text(503),
        creator: many(100),
        publisher: text(101),
        description: text(103),
        isbn: text(104),
        subject: many(105),
        date: text(106),
        rights: text(109),
        asin: text(113),
        language: text(524),
        fixedLayout: text(122),
        originalResolution: text(126),
        zeroGutter: text(127),
        zeroMargin: text(128),
        coverURI: text(129),
        regionMagnification: text(132),
        pageProgressionDirection: text(527),
        coverOffset: raw[201] && raw[201][0] && raw[201][0].length >= 4 ? u32(raw[201][0], 0) : -1,
        thumbnailOffset: raw[202] && raw[202][0] && raw[202][0].length >= 4 ? u32(raw[202][0], 0) : -1,
        boundary: raw[121] && raw[121][0] && raw[121][0].length >= 4 ? u32(raw[121][0], 0) : -1,
        numResources: raw[125] && raw[125][0] && raw[125][0].length >= 4 ? u32(raw[125][0], 0) : -1,
        cdeType: text(501),
        updatedTitle: text(504),
        raw,
    };
}

/** MOBI 头（记录 0 偏移 16 起）；纯 PalmDOC 没有 MOBI 头时返回 null。 */
export function parseMobiHeader(rec0) {
    if (!rec0 || rec0.length < 20 || magic(rec0, 16) !== 'MOBI') return null;
    const hlen = u32(rec0, 20);
    if (hlen < 24 || 16 + hlen > rec0.length) throw new Error('MOBI 头长度异常');
    const encoding = u32(rec0, 28);
    const version = u32(rec0, 36);
    const titleOff = u32(rec0, 84);
    const titleLen = u32(rec0, 88);
    const fullName = titleOff + titleLen <= rec0.length
        ? rec0.subarray(titleOff, titleOff + titleLen) : new Uint8Array(0);
    const exth = parseExth(rec0, 16 + hlen, encoding);
    const mobi = {
        headerLength: hlen,
        type: u32(rec0, 24),
        encoding,
        uid: u32(rec0, 32),
        version,
        firstResource: u32(rec0, 108),
        huffIndex: u32(rec0, 112),
        huffCount: u32(rec0, 116),
        exthFlags: u32(rec0, 128),
        trailingFlags: u32(rec0, 240),
        indx: u32(rec0, 244),
        fullName,
        title: exth && exth.title ? exth.title : decodeText(fullName, encoding),
        exth,
        kf8: null,
    };
    // KF8 扩展字段（只在 version>=8 / KF8 头记录里读）
    if (version >= 8 && hlen >= 264 && rec0.length >= 264) {
        mobi.kf8 = {
            fdst: u32(rec0, 192),
            numFdst: u32(rec0, 196),
            frag: u32(rec0, 248),
            skel: u32(rec0, 252),
            guide: u32(rec0, 260),
        };
    }
    return mobi;
}

/** PalmDOC 头（记录 0 前 16 字节）。 */
export function parsePalmDoc(rec0) {
    return {
        compression: u16(rec0, 0),
        textLength: u32(rec0, 4),
        textRecords: u16(rec0, 8),
        recordSize: u16(rec0, 10),
        encryption: u16(rec0, 12),
    };
}

/** 反向变长整数（末字节最高位为起始标记）；返回长度。 */
function varLenFromEnd(rec, end) {
    let value = 0;
    const start = Math.max(0, end - 4);
    for (let i = start; i < end; i++) {
        const b = rec[i];
        if (b & 0x80) value = 0;
        value = (value << 7) | (b & 0x7f);
    }
    return value;
}

/**
 * 去掉文本记录尾部的附加数据。标志位在 MOBI 头偏移 240（u32）：
 *   bit 0 = 多字节字符跨界补齐（最后 1~4 字节）
 *   bit 1..15 = 各自一段 <data><size>，从高 bit 到低 bit 依次剥离。
 */
export function stripTrailing(rec, flags) {
    if (!rec || !flags) return rec;
    let end = rec.length;
    for (let bit = 15; bit >= 1; bit--) {
        if (!(flags & (1 << bit)) || end <= 0) continue;
        const size = varLenFromEnd(rec, end);
        end -= Math.min(size, end);
    }
    if ((flags & 1) && end > 0) end -= Math.min((rec[end - 1] & 3) + 1, end);
    return rec.subarray(0, end);
}

/** PalmDOC LZ77（压缩类型 2）。 */
export function decompressPalmDoc(data) {
    let out = new Uint8Array(Math.max(4096, data.length * 2));
    let o = 0;
    function ensure(n) {
        if (o + n <= out.length) return;
        let size = out.length * 2;
        while (size < o + n) size *= 2;
        const next = new Uint8Array(size);
        next.set(out.subarray(0, o));
        out = next;
    }
    for (let i = 0; i < data.length;) {
        const b = data[i++];
        if (b === 0) {
            ensure(1); out[o++] = 0;
        } else if (b <= 8) {
            const n = Math.min(b, data.length - i);
            ensure(n); out.set(data.subarray(i, i + n), o); o += n; i += n;
        } else if (b <= 0x7f) {
            ensure(1); out[o++] = b;
        } else if (b <= 0xbf) {
            if (i >= data.length) break;
            const pair = (b << 8) | data[i++];
            const dist = (pair & 0x3fff) >> 3;
            const len = (pair & 7) + 3;
            if (!dist || dist > o) throw new Error('PalmDOC 回溯距离越界');
            ensure(len);
            for (let j = 0; j < len; j++) {
                out[o] = out[o - dist];
                o++;
            }
        } else {
            ensure(2); out[o++] = 32; out[o++] = b ^ 0x80;
        }
    }
    return out.subarray(0, o);
}

/**
 * 读文本记录并解压；返回完整文本字节（已按 PalmDOC 头的 textLength 截断）。
 * `start` 是该 MOBI 段的记录 0 号（普通文件 0；combo 的 KF8 半段为 boundary）。
 */
export function readText(pdb, start, pd, mobi) {
    if (pd.encryption) throw new Error('MOBI 文件有 DRM/加密，不能预览');
    if (pd.textRecords > MAX_TEXT_RECORDS) throw new Error('MOBI 文本记录太多');
    if (!pd.textRecords) throw new Error('MOBI 没有文本记录');
    const compression = pd.compression;
    if (compression !== 1 && compression !== 2 && compression !== 17480) {
        throw new Error('不支持的 MOBI 压缩类型：' + compression);
    }
    let huff = null;
    if (compression === 17480) {
        const huffAt = mobi.huffIndex;
        const huffCount = mobi.huffCount;
        if (!huffAt || huffAt === 0xffffffff) throw new Error('HUFF/CDIC 索引缺失');
        huff = makeHuffcdic(pdb.records, start + huffAt, huffCount);
    }
    const parts = [];
    let total = 0;
    for (let i = 0; i < pd.textRecords; i++) {
        const rec = pdb.records[start + 1 + i];
        if (!rec) throw new Error('MOBI 文本记录缺失');
        const body = stripTrailing(rec, mobi.trailingFlags);
        const raw = compression === 1 ? body : compression === 2 ? decompressPalmDoc(body) : huff.decompress(body);
        total += raw.length;
        if (total > MAX_TEXT_BYTES) throw new Error('MOBI 文本超过 80MB，不预览');
        parts.push(raw);
    }
    const limit = Math.min(total, pd.textLength || total);
    const out = new Uint8Array(limit);
    let at = 0;
    for (const part of parts) {
        const n = Math.min(part.length, limit - at);
        if (n <= 0) break;
        out.set(part.subarray(0, n), at);
        at += n;
    }
    return out.subarray(0, at);
}

export const api = {
    MAX_MOBI_BYTES, MAX_TEXT_BYTES, MAX_TEXT_RECORDS,
    readPdb, parseExth, parseMobiHeader, parsePalmDoc, stripTrailing, decompressPalmDoc, readText,
};
