// formats/mobi_index.js — INDX / TAGX / CNCX 读取（NCX、SKEL、FRAG 共用）
//
// MOBI 的索引不是 XML：INDX 头 + 每条记录一个 INDX + IDXT 偏移表 + TAGX 标签表，
// 字符串放在 CNCX 记录里。这里实现通用读取器，KF8 的骨架/片段和目录都用它。
// 纯逻辑，无 DOM。
import { u16, u32, magic, decodeText } from './mobi_parse.js';

const MAX_ROWS = 5000;

function varlen(b, pos) {
    let value = 0;
    let n = 0;
    while (pos + n < b.length && n < 4) {
        const x = b[pos + n++];
        value = (value << 7) | (x & 0x7f);
        if (x & 0x80) break;
    }
    return { value: value >>> 0, length: n };
}
function popcount(v) {
    let n = 0;
    while (v) { n += v & 1; v >>>= 1; }
    return n;
}
function trailingZero(v) {
    let n = 0;
    while (v && !(v & 1)) { v >>>= 1; n++; }
    return n;
}

/** @returns {{rows:Array<{name:string,tagMap:Object}>, cncx:Map<number,string>}} */
export function readIndex(records, index, encodingHint) {
    const first = records[index];
    if (!first || first.length < 56 || magic(first, 0) !== 'INDX') throw new Error('INDX 记录缺失');
    const hlen = u32(first, 4);
    const idxt = u32(first, 20);
    const numRecords = u32(first, 24);
    const encoding = encodingHint || u32(first, 28);
    const numCncx = u32(first, 52);
    if (hlen < 56 || hlen > first.length || idxt + 4 > first.length) throw new Error('INDX 头损坏');
    if (numRecords > 512 || numCncx > 512) throw new Error('INDX 记录数异常');
    const tagx = first.subarray(hlen);
    if (tagx.length < 12 || magic(tagx, 0) !== 'TAGX') throw new Error('TAGX 缺失');
    const tagxLen = u32(tagx, 4);
    const numControl = u32(tagx, 8);
    if (tagxLen < 12 || tagxLen > tagx.length) throw new Error('TAGX 长度异常');
    const tags = [];
    for (let p = 12; p + 4 <= tagxLen; p += 4) {
        tags.push({
            tag: tagx[p],
            numValues: tagx[p + 1] || 1,
            mask: tagx[p + 2],
            end: tagx[p + 3],
        });
    }

    const cncx = new Map();
    let cncxBase = 0;
    for (let i = 0; i < numCncx; i++) {
        const rec = records[index + numRecords + i + 1];
        if (!rec) break;
        let pos = 0;
        let guard = 0;
        while (pos < rec.length && guard++ < 100000) {
            const key = pos;
            const l = varlen(rec, pos);
            pos += l.length;
            if (!l.value || pos + l.value > rec.length) break;
            cncx.set(cncxBase + key, decodeText(rec.subarray(pos, pos + l.value), encoding));
            pos += l.value;
        }
        cncxBase += 0x10000;
    }

    const rows = [];
    for (let j = 0; j < numRecords && rows.length < MAX_ROWS; j++) {
        const rec = records[index + 1 + j];
        if (!rec || magic(rec, 0) !== 'INDX') continue;
        const ridxt = u32(rec, 20);
        const count = u32(rec, 24);
        if (ridxt + 4 > rec.length || count > MAX_ROWS) continue;
        for (let k = 0; k < count && rows.length < MAX_ROWS; k++) {
            const off = u16(rec, ridxt + 4 + k * 2);
            if (off >= rec.length) continue;
            const nameLen = rec[off];
            const start = off + 1 + nameLen;
            if (start + numControl > rec.length) continue;
            const name = decodeText(rec.subarray(off + 1, off + 1 + nameLen), encoding);
            let pos = start + numControl;
            const tagMap = {};
            let controlIndex = 0;
            for (const t of tags) {
                if (t.end & 1) { controlIndex++; continue; }
                if (!t.mask || t.tag === 0) continue;
                const ctl = rec[start + controlIndex] || 0;
                const value = ctl & t.mask;
                let count = 0;
                let bytesLeft = -1;
                if (value === t.mask) {
                    if (popcount(t.mask) > 1) {
                        const v = varlen(rec, pos);
                        pos += v.length;
                        bytesLeft = v.value;
                    } else {
                        count = 1;
                    }
                } else {
                    count = value >> trailingZero(t.mask);
                }
                const vals = [];
                if (bytesLeft >= 0) {
                    let used = 0;
                    while (used < bytesLeft && pos < rec.length) {
                        const v = varlen(rec, pos);
                        pos += v.length;
                        used += v.length;
                        vals.push(v.value);
                    }
                } else {
                    for (let n = 0; n < count * t.numValues && pos < rec.length; n++) {
                        const v = varlen(rec, pos);
                        pos += v.length;
                        vals.push(v.value);
                    }
                }
                tagMap[t.tag] = vals;
            }
            rows.push({ name, tagMap });
        }
    }
    return { rows, cncx, encoding };
}

/** NCX 目录：标签在 CNCX，tag6 = [fid, off]（KF8）或 [filepos]（MOBI 7）。 */
export function readNcx(records, index, encodingHint) {
    if (!index || index < 0 || index === 0xffffffff || index >= records.length) return null;
    try {
        const data = readIndex(records, index, encodingHint);
        const rows = [];
        for (const row of data.rows) {
            const t = row.tagMap;
            const label = t[3] && data.cncx.get(t[3][0]);
            if (!label) continue;
            const pos = t[6] || [];
            rows.push({
                label: label.replace(/\s+/g, ' ').trim(),
                fid: pos[0] || 0,
                off: pos.length > 1 ? pos[1] : 0,
                level: (t[4] && t[4][0]) || 0,
                parent: t[21] && t[21][0],
                firstChild: t[22] && t[22][0],
                lastChild: t[23] && t[23][0],
                name: row.name,
            });
        }
        return rows.length ? rows : null;
    } catch (e) {
        return null;
    }
}

export const api = { readIndex, readNcx };
