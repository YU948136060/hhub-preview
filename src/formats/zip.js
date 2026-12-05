// formats/zip.js — 只读 ZIP（store/deflate-raw），零依赖；给 OFD 等容器用。
// 不支持加密/ZIP64/分卷；解压用浏览器原生 DecompressionStream('deflate-raw')。
const MAX_ENTRIES = 5000;
const MAX_TOTAL = 200 * 1024 * 1024;
const MAX_FILE = 30 * 1024 * 1024;

function u16(dv, off) { return dv.getUint16(off, true); }
function u32(dv, off) { return dv.getUint32(off, true); }
function u64(dv, off) {
    const lo = u32(dv, off), hi = u32(dv, off + 4);
    return hi * 0x100000000 + lo;
}

async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZip(blob) {
    if (!blob || !blob.size) throw new Error('ZIP 内容为空');
    if (blob.size > MAX_TOTAL) throw new Error('ZIP 超过 200MB');
    const buf = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
        if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是 ZIP（找不到 EOCD）');
    const count = u16(dv, eocd + 10);
    const cdSize = u32(dv, eocd + 12);
    const cdOff = u32(dv, eocd + 16);
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw new Error('ZIP64 暂不支持');
    if (count > MAX_ENTRIES) throw new Error('ZIP 条目超过 ' + MAX_ENTRIES);
    if (cdOff + cdSize > buf.length) throw new Error('ZIP 中央目录越界');

    const entries = new Map();
    let p = cdOff;
    for (let n = 0; n < count; n++) {
        if (u32(dv, p) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
        const flags = u16(dv, p + 8);
        const method = u16(dv, p + 10);
        const csize = u32(dv, p + 20);
        const usize = u32(dv, p + 24);
        const nlen = u16(dv, p + 28);
        const elen = u16(dv, p + 30);
        const clen = u16(dv, p + 32);
        const local = u32(dv, p + 42);
        const nameBytes = buf.subarray(p + 46, p + 46 + nlen);
        const name = new TextDecoder((flags & 0x800) ? 'utf-8' : 'utf-8').decode(nameBytes).replace(/\\/g, '/');
        const next = p + 46 + nlen + elen + clen;
        if (next > cdOff + cdSize) throw new Error('ZIP 中央目录越界');
        if (!(flags & 1)) {
            if (method !== 0 && method !== 8) throw new Error('ZIP 压缩方式不支持：' + method);
            if (usize > MAX_FILE) throw new Error('ZIP 单条超过 30MB：' + name);
            entries.set(name, { name, method, csize, usize, local });
        }
        p = next;
    }

    function find(raw) {
        const s = String(raw == null ? '' : raw).replace(/\\/g, '/').replace(/^\.?\//, '');
        if (entries.has(s)) return s;
        const base = s.split('/').pop();
        let hit = '';
        for (const n of entries.keys()) {
            if (n.split('/').pop() === base) {
                if (hit) return '';
                hit = n;
            }
        }
        return hit;
    }

    async function bytes(raw) {
        const name = find(raw);
        if (!name) throw new Error('ZIP 里找不到：' + raw);
        const e = entries.get(name);
        const lh = e.local;
        if (u32(dv, lh) !== 0x04034b50) throw new Error('ZIP 本地头损坏：' + name);
        const nlen = u16(dv, lh + 26);
        const elen = u16(dv, lh + 28);
        const start = lh + 30 + nlen + elen;
        if (start + e.csize > buf.length) throw new Error('ZIP 数据越界：' + name);
        const data = buf.subarray(start, start + e.csize);
        const out = e.method === 0 ? data : await inflateRaw(data);
        if (out.length > MAX_FILE) throw new Error('ZIP 单条解压超过 30MB：' + name);
        return out;
    }

    async function text(raw) {
        return new TextDecoder('utf-8').decode(await bytes(raw));
    }

    async function blobOf(raw, type) {
        return new Blob([await bytes(raw)], { type: type || 'application/octet-stream' });
    }

    return {
        names: Array.from(entries.keys()),
        has: (n) => !!find(n),
        find: find,
        bytes: bytes,
        text: text,
        blob: blobOf,
    };
}
