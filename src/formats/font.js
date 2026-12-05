// formats/font.js — 字体元数据纯逻辑（无 DOM）
// 从 HHub core/font_meta.js 迁入；Apache-2.0。
export function fontBySlug(list, slug) {
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i];
    return null;
}

export function cssEscape(s) {
    return String(s || '').replace(/["\\]/g, '');
}

export function faceCss(font) {
    var out = [];
    (font.files || []).forEach(function (f) {
        var fmt = f.format === 'otf' ? 'opentype' : (f.format || 'truetype');
        var weight = font.variable ? '100 900' : (/bold/i.test(f.weight || '') ? '700' : '400');
        out.push('@font-face{font-family:"' + cssEscape(font.family || font.name_en) + '";' +
            'src:url("' + f.url + '") format("' + fmt + '");' +
            'font-weight:' + weight + ';font-style:normal;font-display:swap;}');
    });
    return out.join('\n');
}

export function parseSfnt(buf) {
    var dv = new DataView(buf);
    if (buf.byteLength < 12) return { error: '文件太小' };
    var tag = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (tag === 'wOF2' || tag === 'wOFF') {
        return { container: tag === 'wOF2' ? 'woff2' : 'woff', unsupported: true };
    }
    if (tag !== '\u0000\u0001\u0000\u0000' && tag !== 'OTTO' && tag !== 'true' && tag !== 'ttcf') {
        return { error: '不是 ttf/otf（前四字节 ' + JSON.stringify(tag) + '）' };
    }
    var numTables = dv.getUint16(4);
    var tables = {};
    for (var i = 0; i < numTables; i++) {
        var e = 12 + 16 * i;
        if (e + 16 > buf.byteLength) break;
        var t = String.fromCharCode(dv.getUint8(e), dv.getUint8(e + 1), dv.getUint8(e + 2), dv.getUint8(e + 3));
        tables[t] = { off: dv.getUint32(e + 8), len: dv.getUint32(e + 12) };
    }
    var out = { container: tag === 'OTTO' ? 'otf' : (tag === 'ttcf' ? 'ttc' : 'ttf'), tables: numTables };
    if (tables.name) {
        var o = tables.name.off;
        var count = dv.getUint16(o + 2), strOff = dv.getUint16(o + 4);
        var names = {};
        for (var j = 0; j < count; j++) {
            var p = o + 6 + 12 * j;
            var pid = dv.getUint16(p), nid = dv.getUint16(p + 6), len = dv.getUint16(p + 8), off = dv.getUint16(p + 10);
            var bytes = new Uint8Array(buf, o + strOff + off, len);
            var s;
            if (pid === 3 || pid === 0) {
                s = '';
                for (var k = 0; k + 1 < bytes.length; k += 2) s += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]);
            } else {
                s = '';
                for (var k2 = 0; k2 < bytes.length; k2++) s += String.fromCharCode(bytes[k2]);
            }
            if (nid === 1 || nid === 2 || nid === 4 || nid === 5 || nid === 6 || nid === 16 || nid === 17) {
                var key = nid + ':' + (pid === 3 ? 'w' : 'm');
                if (!names[nid] || (pid === 3 && !names[key])) names[nid] = s;
                names[key] = names[key] || s;
            }
        }
        out.family = names[1] || names['16:w'] || '';
        out.subfamily = names[2] || names['17:w'] || '';
        out.fullName = names[4] || '';
        out.version = names[5] || '';
        out.postScript = names[6] || '';
        out.typographicFamily = names['16:w'] || '';
    }
    if (tables.head && tables.head.off + 54 <= buf.byteLength) out.unitsPerEm = dv.getUint16(tables.head.off + 18);
    if (tables.maxp && tables.maxp.off + 6 <= buf.byteLength) out.numGlyphs = dv.getUint16(tables.maxp.off + 4);
    return out;
}

/**
 * 字体文件元数据（文件预览用；ttf/otf/woff1 解析 name/head/maxp/cmap，woff2 只认容器）。
 *
 * 为什么 woff2 不解析：WOFF2 的表是 **Brotli** 压缩的，浏览器没有原生 Brotli
 * `DecompressionStream`（只有 deflate/gzip），要解就得引第三方 wasm/JS——按项目口径
 * 不为"显示家族名"引依赖。woff2 的**渲染**完全交给 FontFace，预览照常。
 */
function bytesOf(buf) {
    return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
}
function tagAt(b, off) {
    return String.fromCharCode(b[off], b[off + 1], b[off + 2], b[off + 3]);
}
function viewOf(b) {
    return new DataView(b.buffer, b.byteOffset, b.byteLength);
}
function isCjk(cp) {
    return (cp >= 0x3400 && cp <= 0x4DBF) || (cp >= 0x4E00 && cp <= 0x9FFF)
        || (cp >= 0xF900 && cp <= 0xFAFF) || (cp >= 0x20000 && cp <= 0x2FA1F)
        || (cp >= 0x30000 && cp <= 0x323AF);
}

export function readNameTable(b) {
    if (!b || b.byteLength < 6) return {};
    const dv = viewOf(b);
    const count = dv.getUint16(2), strOff = dv.getUint16(4);
    const names = {};
    for (let i = 0; i < count; i++) {
        const p = 6 + 12 * i;
        if (p + 12 > b.byteLength) break;
        const pid = dv.getUint16(p), nid = dv.getUint16(p + 6);
        const len = dv.getUint16(p + 8), off = dv.getUint16(p + 10);
        const start = strOff + off;
        if (start + len > b.byteLength) continue;
        let s = '';
        if (pid === 3 || pid === 0) {
            for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode((b[start + k] << 8) | b[start + k + 1]);
        } else {
            for (let k = 0; k < len; k++) s += String.fromCharCode(b[start + k]);
        }
        if (nid === 1 || nid === 2 || nid === 4 || nid === 5 || nid === 6 || nid === 16 || nid === 17) {
            const key = nid + ':' + (pid === 3 ? 'w' : 'm');
            if (!names[nid] || (pid === 3 && !names[key])) names[nid] = s;
            names[key] = names[key] || s;
        }
    }
    return {
        family: names[1] || names['16:w'] || '',
        subfamily: names[2] || names['17:w'] || '',
        fullName: names[4] || '',
        version: names[5] || '',
        postScript: names[6] || '',
        typographicFamily: names['16:w'] || '',
    };
}

/** cmap 覆盖（精确到 glyph≠0；format 4/12）。返回 {codepoints,cjk}，失败时 {} */
export function cmapStats(b) {
    if (!b || b.byteLength < 4) return {};
    const dv = viewOf(b);
    const n = dv.getUint16(2);
    let best = null;
    for (let i = 0; i < n; i++) {
        const p = 4 + 8 * i;
        if (p + 8 > b.byteLength) break;
        const pid = dv.getUint16(p), eid = dv.getUint16(p + 2);
        const off = dv.getUint32(p + 4);
        if (off + 2 > b.byteLength) continue;
        const fmt = dv.getUint16(off);
        if (fmt !== 4 && fmt !== 12) continue;
        const score = (fmt === 12 ? 10 : 0)
            + (pid === 3 && (eid === 10 || eid === 1) ? 3 : 0) + (pid === 0 ? 1 : 0);
        if (!best || score > best.score) best = { off: off, fmt: fmt, score: score };
    }
    if (!best) return {};
    let codepoints = 0, cjk = 0;
    if (best.fmt === 12) {
        const groups = dv.getUint32(best.off + 12);
        for (let i = 0; i < groups; i++) {
            const p = best.off + 16 + 12 * i;
            if (p + 12 > b.byteLength) break;
            const s = dv.getUint32(p), e = dv.getUint32(p + 4);
            if (e < s) continue;
            codepoints += e - s + 1;
            for (let cp = s; cp <= e; cp++) if (isCjk(cp)) cjk++;
        }
    } else {
        const seg = dv.getUint16(best.off + 6) / 2;
        const endOff = best.off + 14;
        const startOff = endOff + 2 * seg + 2;
        const deltaOff = startOff + 2 * seg;
        const rangeOff = deltaOff + 2 * seg;
        for (let i = 0; i < seg; i++) {
            const e = dv.getUint16(endOff + 2 * i);
            const s = dv.getUint16(startOff + 2 * i);
            if (e === 0xFFFF && s === 0xFFFF) continue;
            const delta = dv.getInt16(deltaOff + 2 * i);
            const ro = dv.getUint16(rangeOff + 2 * i);
            for (let cp = s; cp <= e; cp++) {
                let gid;
                if (ro === 0) {
                    gid = (cp + delta) & 0xFFFF;
                } else {
                    const p = rangeOff + 2 * i + ro + 2 * (cp - s);
                    gid = p + 2 <= b.byteLength ? dv.getUint16(p) : 0;
                    if (gid !== 0) gid = (gid + delta) & 0xFFFF;
                }
                if (gid !== 0) { codepoints++; if (isCjk(cp)) cjk++; }
            }
        }
    }
    return { codepoints: codepoints, cjk: cjk };
}

function sfntTables(b) {
    if (b.byteLength < 12) return null;
    const tag = tagAt(b, 0);
    const container = tag === 'OTTO' ? 'otf'
        : (tag === '\u0000\u0001\u0000\u0000' || tag === 'true') ? 'ttf'
            : (tag === 'ttcf' ? 'ttc' : '');
    if (!container) return null;
    if (container === 'ttc') return { container: container, tables: null };
    const dv = viewOf(b);
    const n = dv.getUint16(4);
    const tables = {};
    for (let i = 0; i < n; i++) {
        const p = 12 + 16 * i;
        if (p + 16 > b.byteLength) break;
        const t = tagAt(b, p);
        const off = dv.getUint32(p + 8), len = dv.getUint32(p + 12);
        if (off + len > b.byteLength) continue;
        tables[t] = b.subarray(off, off + len);
    }
    return { container: container, tables: tables };
}

function metaFromTables(container, tables) {
    const out = { container: container, tables: Object.keys(tables).length };
    if (tables.name) Object.assign(out, readNameTable(tables.name));
    if (tables.head && tables.head.byteLength >= 20) out.unitsPerEm = viewOf(tables.head).getUint16(18);
    if (tables.maxp && tables.maxp.byteLength >= 6) out.numGlyphs = viewOf(tables.maxp).getUint16(4);
    if (tables.cmap) {
        const s = cmapStats(tables.cmap);
        if (s.codepoints) { out.codepoints = s.codepoints; out.cjk = s.cjk; }
    }
    return out;
}

async function inflateZlib(b) {
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined') return null;
    try {
        const stream = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) { return null; }
}

async function parseWoff(b) {
    if (b.byteLength < 44) return { error: 'WOFF 头不完整' };
    const dv = viewOf(b);
    const n = dv.getUint16(12);
    const wanted = ['name', 'head', 'maxp', 'cmap'];
    const tables = {};
    for (let i = 0; i < n; i++) {
        const p = 44 + 20 * i;
        if (p + 20 > b.byteLength) break;
        const t = tagAt(b, p);
        if (wanted.indexOf(t) < 0) continue;
        const off = dv.getUint32(p + 4), comp = dv.getUint32(p + 8), orig = dv.getUint32(p + 12);
        if (off + comp > b.byteLength || comp > orig) continue;
        const raw = b.subarray(off, off + comp);
        if (comp === orig) { tables[t] = raw; continue; }
        const dec = await inflateZlib(raw);
        if (dec && dec.byteLength === orig) tables[t] = dec;
    }
    const out = metaFromTables('woff', tables);
    out.note = 'WOFF1 容器：name/head/maxp/cmap 已解压解析';
    return out;
}

/**
 * 统一入口：ttf/otf/woff/woff2 → 元数据（异步：woff1 要解压）。
 * 失败返回 {error}；woff2 返回 {container:'woff2', unsupported:'woff2', note}。
 */
export async function parseFont(buf) {
    const b = bytesOf(buf);
    if (b.byteLength < 4) return { error: '文件太小' };
    const tag = tagAt(b, 0);
    if (tag === 'wOF2') {
        return {
            container: 'woff2', unsupported: 'woff2',
            note: 'WOFF2 是 Brotli 压缩容器：浏览器能原生渲染，但这里不解析 name/cmap 表（不引第三方依赖）',
        };
    }
    if (tag === 'wOFF') return await parseWoff(b);
    const sf = sfntTables(b);
    if (!sf) return { error: '不是 ttf/otf/woff/woff2（前四字节 ' + JSON.stringify(tag) + '）' };
    if (!sf.tables) return { container: 'ttc', note: 'TTC 字体集合：浏览器可能只加载第一个字体，未解析表' };
    return metaFromTables(sf.container, sf.tables);
}

export function fmtBytes(n) {
    if (!n) return '—';
    if (n > 1024 * 1024) return (n / 1048576).toFixed(1) + ' MiB';
    if (n > 1024) return (n / 1024).toFixed(0) + ' KiB';
    return n + ' B';
}
