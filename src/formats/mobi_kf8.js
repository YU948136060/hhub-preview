// formats/mobi_kf8.js — AZW3/KF8 文本重建（FDST + SKEL + FRAG）
//
// KF8 的文本记录是一整条拼接流：`[skel_0][frag_0...][skel_1][frag_1...]`，
// FDST 把流切成若干 flow（flow 0 是正文，其余多为 CSS/SVG）；SKEL/FRAG 索引
// 告诉每段正文的骨架、片段数据位置和插入点。这里按这个结构还原每节 XHTML。
// 纯逻辑，无 DOM。
import { u32, magic, decodeText } from './mobi_parse.js';
import { readIndex, readNcx } from './mobi_index.js';

function concat(a, b, c) {
    const out = new Uint8Array(a.length + b.length + (c ? c.length : 0));
    out.set(a, 0);
    out.set(b, a.length);
    if (c) out.set(c, a.length + b.length);
    return out;
}

function first(tagMap, tag) {
    const a = tagMap && tagMap[tag];
    return a && a.length ? a[0] : 0;
}

/** 把锚点插进片段字节；从后往前插，前面的偏移不受影响。 */
export function injectAnchors(bytes, anchors) {
    if (!anchors || !anchors.length) return bytes;
    const list = anchors.slice().sort(function (a, b) { return b.off - a.off; });
    let out = bytes;
    for (const a of list) {
        let at = Math.min(a.off, out.length);
        // 不要切进 UTF-8 多字节字符
        while (at < out.length && (out[at] & 0xc0) === 0x80) at++;
        // 不要切进标签内部；在标签结束后插入
        let lt = -1, gt = -1;
        for (let i = at - 1; i >= 0 && i >= at - 500; i--) {
            if (out[i] === 0x3e) { gt = i; break; }
            if (out[i] === 0x3c) { lt = i; break; }
        }
        if (lt >= 0 && gt < 0) {
            let j = at;
            while (j < out.length && out[j] !== 0x3e) j++;
            at = Math.min(j + 1, out.length);
        }
        const tag = '<a id="' + a.id + '"></a>';
        const head = out.subarray(0, at);
        const tail = out.subarray(at);
        out = concat(head, new Uint8Array(tag.length).map(function (_, i) { return tag.charCodeAt(i); }), tail);
    }
    return out;
}

/**
 * @param {object} pdb readPdb 结果
 * @param {object} mobi parseMobiHeader 结果（KF8 段）
 * @param {Uint8Array} text readText 结果
 */
export function parseKf8(pdb, mobi, text, start) {
    const k = mobi.kf8;
    if (!k) throw new Error('缺少 KF8 扩展头');
    const records = pdb.records;
    start = start || 0;
    const fdst = records[start + k.fdst];
    if (!fdst || magic(fdst, 0) !== 'FDST' || fdst.length < 12) throw new Error('FDST 记录缺失');
    const numFlows = u32(fdst, 8);
    if (numFlows < 1 || numFlows > 512) throw new Error('FDST flow 数异常');
    const flows = [];
    for (let i = 0; i < numFlows; i++) {
        const start = u32(fdst, 12 + i * 8);
        const end = u32(fdst, 16 + i * 8);
        if (start > end || end > text.length) throw new Error('FDST 范围越界');
        flows.push({ start, end });
    }
    if (!flows.length || flows[0].start !== 0) throw new Error('FDST 主 flow 异常');

    const skelData = readIndex(records, start + k.skel, mobi.encoding);
    const fragData = readIndex(records, start + k.frag, mobi.encoding);
    const skels = [];
    for (const row of skelData.rows) {
        const n = first(row.tagMap, 1);
        const offset = first(row.tagMap, 6);
        const length = row.tagMap[6] && row.tagMap[6][1] || 0;
        if (!length) continue;
        skels.push({ name: row.name, numFrag: n, offset, length, frags: [] });
    }
    if (!skels.length) throw new Error('KF8 没有骨架');

    const frags = fragData.rows.map(function (row) {
        const t = row.tagMap;
        const insertOffset = parseInt(row.name, 10);
        return {
            insertOffset: Number.isFinite(insertOffset) ? insertOffset : 0,
            skel: first(t, 3),
            fid: first(t, 4),
            payload: first(t, 6),
            length: (t[6] && t[6][1]) || 0,
            selectorIndex: first(t, 2),
        };
    }).filter(function (f) { return f.length > 0; });

    let cursor = 0;
    for (const skel of skels) {
        const n = Math.max(0, skel.numFrag);
        skel.frags = frags.slice(cursor, cursor + n);
        cursor += n;
    }
    // 少量书 numFrag 与实际不符：把剩下的按 skel 字段兜底分组
    if (cursor < frags.length) {
        for (const f of frags.slice(cursor)) {
            const skel = skels[Math.min(f.skel, skels.length - 1)];
            if (skel) skel.frags.push(f);
        }
    }

    const fragByFid = new Map();
    for (const f of frags) if (!fragByFid.has(f.fid)) fragByFid.set(f.fid, f);

    const ncx = readNcx(records, start + mobi.indx, mobi.encoding);

    let cssText = '';
    for (let i = 1; i < flows.length; i++) {
        const raw = text.subarray(flows[i].start, flows[i].end);
        const s = decodeText(raw, mobi.encoding).trim();
        if (!s || s.charAt(0) === '<') continue;
        if (!/[{}]/.test(s)) continue;
        cssText += s + '\n';
        if (cssText.length > 2 * 1024 * 1024) break;
    }

    return { text, flows, skels, frags, fragByFid, ncx, cssText };
}

export function anchorId(fid, off) {
    return 'kf8-' + fid + '-' + off;
}

/** 还原第 i 节；anchorsByFid: Map<number, Array<{off,id}>> */
export function buildKf8Section(layout, i, anchorsByFid) {
    const skel = layout.skels[i];
    if (!skel) return new Uint8Array(0);
    const text = layout.text;
    const end = Math.min(text.length, skel.offset + skel.length);
    if (skel.offset >= text.length || end <= skel.offset) return new Uint8Array(0);
    let out = text.subarray(skel.offset, end);
    let delta = 0;
    for (const f of skel.frags) {
        const base = skel.offset + skel.length + f.payload;
        const fEnd = Math.min(text.length, base + f.length);
        if (base >= text.length || fEnd <= base) continue;
        let frag = text.subarray(base, fEnd);
        if (anchorsByFid && anchorsByFid.has(f.fid)) frag = injectAnchors(frag, anchorsByFid.get(f.fid));
        let at = f.insertOffset - skel.offset + delta;
        at = Math.max(0, Math.min(at, out.length));
        out = concat(out.subarray(0, at), frag, out.subarray(at));
        delta += frag.length - f.length;
    }
    return out;
}

export const api = { parseKf8, buildKf8Section, injectAnchors, anchorId };
