// formats/mobi_huff.js — HUFF/CDIC 解压（MOBI 压缩类型 17480）
// 从 HHub mobi_huff.js 迁入；Apache-2.0。
//
// 算法来自 MOBI 格式本身（HUFF 码表 + CDIC 短语字典），实现是自研的：
//   · HUFF 记录：256 项首字节索引表 + 32 组按码长的 mincode/maxcode；
//   · CDIC 记录：短语字典，0x8000 标记"原样"，否则本身也是 HUFF 压缩；
//   · 码值到短语下标的映射是 `maxcode - code`，不是常见的"顺序码表"。
// 纯逻辑，无 DOM，Node 可直接测。
const MAX_PHRASES = 1 << 16;
const MAX_RECORD_OUT = 16 * 1024 * 1024;

function u16(b, o) {
    return (b[o] << 8) | b[o + 1];
}
function u32(b, o) {
    return b[o] * 0x1000000 + b[o + 1] * 0x10000 + b[o + 2] * 0x100 + b[o + 3];
}


/** 从数据流当前位开始取 32 位（不足补 0）；用于查 HUFF 首字节索引表。 */
function peek32(data, bitPos) {
    const i = bitPos >> 3;
    const sh = bitPos & 7;
    const b0 = data[i] || 0, b1 = data[i + 1] || 0, b2 = data[i + 2] || 0;
    const b3 = data[i + 3] || 0, b4 = data[i + 4] || 0;
    const v = b0 * 0x100000000 + b1 * 0x1000000 + b2 * 0x10000 + b3 * 0x100 + b4;
    return Math.floor(v / Math.pow(2, 8 - sh)) % 0x100000000;
}

/**
 * @param {Uint8Array[]} records 整个 PalmDB 的记录数组
 * @param {number} first HUFF 记录号
 * @param {number} count HUFF + CDIC 记录数
 */
export function makeHuffcdic(records, first, count) {
    if (!(count >= 2) || first < 0 || first + count > records.length) {
        throw new Error('HUFF/CDIC 记录不完整');
    }
    const huff = records[first];
    if (!huff || huff.length < 24 || String.fromCharCode(huff[0], huff[1], huff[2], huff[3]) !== 'HUFF') {
        throw new Error('HUFF 记录缺失');
    }
    const off1 = u32(huff, 8);
    const off2 = u32(huff, 12);
    if (off1 + 1024 > huff.length || off2 + 256 > huff.length) throw new Error('HUFF 码表越界');

    const table1 = new Array(256);
    for (let i = 0; i < 256; i++) {
        const v = u32(huff, off1 + i * 4);
        const codelen = v & 31;
        const term = !!(v & 0x80);
        if (!codelen) throw new Error('HUFF 码长为 0');
        table1[i] = {
            codelen,
            term,
            maxcode: ((v >>> 8) + 1) * Math.pow(2, 32 - codelen) - 1,
        };
    }
    const mincode = new Array(33).fill(0);
    const maxcode = new Array(33).fill(0);
    mincode[0] = 0;
    maxcode[0] = 0xffffffff;
    for (let len = 1; len <= 32; len++) {
        const lo = u32(huff, off2 + (len - 1) * 8);
        const hi = u32(huff, off2 + (len - 1) * 8 + 4);
        const shift = 32 - len;
        mincode[len] = lo * Math.pow(2, shift);
        maxcode[len] = (hi + 1) * Math.pow(2, shift) - 1;
    }

    const phrases = [];
    for (let r = 1; r < count; r++) {
        const cdic = records[first + r];
        if (!cdic || cdic.length < 16 || String.fromCharCode(cdic[0], cdic[1], cdic[2], cdic[3]) !== 'CDIC') {
            throw new Error('CDIC 记录缺失');
        }
        const declared = u32(cdic, 8);
        const bits = u32(cdic, 12);
        if (bits > 16) throw new Error('CDIC 字典位宽异常');
        const n = Math.min(1 << bits, Math.max(0, declared - phrases.length), MAX_PHRASES - phrases.length);
        for (let i = 0; i < n; i++) {
            const off = u16(cdic, 16 + i * 2);
            const at = 16 + off;
            if (at + 2 > cdic.length) throw new Error('CDIC 短语偏移越界');
            const blen = u16(cdic, at);
            const start = at + 2;
            const end = start + (blen & 0x7fff);
            if (end > cdic.length) throw new Error('CDIC 短语越界');
            phrases.push({ bytes: cdic.subarray(start, end), plain: !!(blen & 0x8000) });
        }
    }
    if (!phrases.length) throw new Error('HUFF/CDIC 字典为空');

    function appendPhrase(index, out, depth, seen) {
        const p = phrases[index];
        if (!p) throw new Error('HUFF 码指向不存在的短语');
        if (depth > 32) throw new Error('HUFF/CDIC 递归过深');
        if (p.plain) { out.push(p.bytes); return; }
        if (seen.has(index)) throw new Error('HUFF/CDIC 短语循环引用');
        seen.add(index);
        const sub = decode(p.bytes, depth + 1, seen);
        seen.delete(index);
        p.bytes = sub;      // 首次展开后缓存，后续直接命中
        p.plain = true;
        out.push(sub);
    }

    function decode(data, depth, seen) {
        const ownSeen = seen || new Set();
        const out = [];
        let total = 0;
        let bitPos = 0;
        let bitsleft = data.length * 8;
        while (bitsleft > 0) {
            const code = peek32(data, bitPos);
            const entry = table1[code >>> 24];
            let codelen = entry.codelen;
            let mc = entry.maxcode;
            if (!entry.term) {
                while (codelen <= 32 && code < mincode[codelen]) codelen++;
                if (codelen > 32) throw new Error('HUFF 码超过 32 位');
                mc = maxcode[codelen];
            }
            if (codelen > bitsleft) break;
            bitPos += codelen;
            bitsleft -= codelen;
            const index = Math.floor((mc - code) / Math.pow(2, 32 - codelen));
            const before = out.length;
            appendPhrase(index, out, depth, ownSeen);
            for (let i = before; i < out.length; i++) total += out[i].length;
            if (total > MAX_RECORD_OUT) throw new Error('HUFF 解压结果过大');
        }
        let n = 0;
        for (const x of out) n += x.length;
        const res = new Uint8Array(n);
        let at = 0;
        for (const x of out) { res.set(x, at); at += x.length; }
        return res;
    }

    return {
        phraseCount: phrases.length,
        decompress(data) { return decode(data, 0, new Set()); },
    };
}

export const api = { makeHuffcdic };
