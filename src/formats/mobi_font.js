// formats/mobi_font.js — KF8 FONT 记录解混淆（XOR + zlib）
//
// FONT 记录头（大端）：
//   0  "FONT"
//   8  flags（bit0=zlib 压缩，bit1=XOR 混淆）
//   12 dataStart
//   16 keyLength（16/20；16 时只 XOR 前 1024 字节，否则 1040）
//   20 keyStart
// 先 XOR 再解压。纯逻辑 + 浏览器/Node 都有的 DecompressionStream。
import { u32, magic } from './mobi_parse.js';

function copy(bytes) {
    return new Uint8Array(bytes.length).map(function (_, i) { return bytes[i]; });
}

async function inflateZlib(data) {
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') {
        return null;
    }
    for (const fmt of ['deflate', 'deflate-raw']) {
        try {
            const ds = new DecompressionStream(fmt);
            const stream = new Blob([data]).stream().pipeThrough(ds);
            const buf = await new Response(stream).arrayBuffer();
            return new Uint8Array(buf);
        } catch (e) { /* 换下一种包装 */ }
    }
    return null;
}

export function isFontRecord(bytes) {
    return !!bytes && bytes.length >= 24 && magic(bytes, 0) === 'FONT';
}

export function fontMime(bytes) {
    if (!bytes || bytes.length < 4) return '';
    if (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) return 'font/ttf';
    if (magic(bytes, 0) === 'OTTO') return 'font/otf';
    if (magic(bytes, 0) === 'wOFF') return 'font/woff';
    if (magic(bytes, 0) === 'wOF2') return 'font/woff2';
    if (magic(bytes, 0) === 'true' || magic(bytes, 0) === 'ttcf') return 'font/ttf';
    return '';
}

/** @returns {Promise<Uint8Array|null>} 失败返回 null（调用方保留原始资源/回退系统字体） */
export async function deobfuscateFont(record) {
    if (!isFontRecord(record)) return null;
    const flags = u32(record, 8);
    const dataStart = u32(record, 12);
    const keyLength = u32(record, 16);
    const keyStart = u32(record, 20);
    if (dataStart < 24 || dataStart >= record.length) return null;
    let dataEnd = record.length;
    // 常见布局：字体数据在 dataStart..keyStart，密钥在 keyStart..keyStart+keyLength。
    // 不 trim 会把密钥尾巴带进字体；TTF 多数能忍，zlib 也可能忍，但语义上应切掉。
    if ((flags & 2) && keyStart >= dataStart && keyStart + keyLength <= record.length) dataEnd = keyStart;
    let data = copy(record.subarray(dataStart, dataEnd));
    if (flags & 2) {
        if (!keyLength || keyStart + keyLength > record.length) return null;
        const key = record.subarray(keyStart, keyStart + keyLength);
        const n = Math.min(data.length, keyLength === 16 ? 1024 : 1040);
        for (let i = 0; i < n; i++) data[i] ^= key[i % keyLength];
    }
    if (flags & 1) {
        const out = await inflateZlib(data);
        if (out) data = out;
    }
    return data;
}

/**
 * 预先把书籍资源里的 FONT 记录解出来，并替换 `book.resourceByIndex`。
 * CSS 里的 `kindle:embed` 字体随后会拿到真正的 TTF/OTF，而不是混淆字节。
 */
export async function prepareFonts(book) {
    if (!book || typeof book.resourceByIndex !== 'function') return 0;
    const raw = book.resourceByIndex.bind(book);
    const map = new Map();
    const count = Math.max(0, Number(book.resourceCount) || 0);
    for (let i = 1; i <= count; i++) {
        const rec = raw(i);
        if (!isFontRecord(rec)) continue;
        try {
            const font = await deobfuscateFont(rec);
            if (font && font.length > 4 && fontMime(font)) map.set(i, font);
        } catch (e) { /* 单个字体失败不影响正文 */ }
    }
    if (map.size) {
        book.resourceByIndex = function (n) {
            const i = Number(n);
            return map.has(i) ? map.get(i) : raw(i);
        };
        book.fontCount = map.size;
    }
    return map.size;
}

export const api = { isFontRecord, fontMime, deobfuscateFont, prepareFonts };
