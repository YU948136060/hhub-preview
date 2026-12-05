// formats/db_data.js — SQLite 预览纯数据工具
// 从 HHub db_data.js 迁入；Apache-2.0。
//
// 前端用 sql.js（SQLite 官方 C 源码编译的 wasm）在**本机**打开数据库；
// 这里只放不依赖 wasm 的格式化 / SQL 只读判断 / BLOB 识别，方便单测。

export const MAX_ROWS = 200;
export const MAX_CELL_CHARS = 300;

export function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1048576) return (v / 1048576).toFixed(1) + ' MB';
    if (v >= 1024) return (v / 1024).toFixed(v >= 10240 ? 0 : 1) + ' KB';
    return v + ' B';
}

/** SQLite 标识符：双引号包裹，内部双引号翻倍 */
export function quoteIdent(name) {
    return '"' + String(name == null ? '' : name).replace(/"/g, '""') + '"';
}

/** 只允许只读语句进入查询框；表浏览走内部 SQL，不受此限 */
export function isReadOnlySql(sql) {
    let s = String(sql || '').replace(/^\s+/, '');
    // 去掉前导注释（-- 到行尾、/* ... */）
    for (;;) {
        if (s.startsWith('--')) {
            const i = s.indexOf('\n');
            s = i < 0 ? '' : s.slice(i + 1).replace(/^\s+/, '');
        } else if (s.startsWith('/*')) {
            const i = s.indexOf('*/');
            s = i < 0 ? '' : s.slice(i + 2).replace(/^\s+/, '');
        } else break;
    }
    const m = /^([a-zA-Z]+)/.exec(s);
    if (!m) return false;
    return ['select', 'with', 'pragma', 'explain', 'values'].indexOf(m[1].toLowerCase()) >= 0;
}

function clipText(s) {
    const t = String(s == null ? '' : s);
    return t.length > MAX_CELL_CHARS ? t.slice(0, MAX_CELL_CHARS) + '…' : t;
}

/**
 * 单元格 → { text, kind }。
 * kind: null | blob | num | str | other；BLOB 保留原始字节供点击查看。
 */
export function formatCell(v) {
    if (v == null) return { text: 'NULL', kind: 'null' };
    if (v instanceof Uint8Array) return { text: 'BLOB ' + fmtBytes(v.byteLength), kind: 'blob', bytes: v };
    if (v instanceof ArrayBuffer) return { text: 'BLOB ' + fmtBytes(v.byteLength), kind: 'blob', bytes: new Uint8Array(v) };
    if (typeof v === 'number') return { text: String(v), kind: 'num' };
    if (typeof v === 'bigint') return { text: String(v), kind: 'num' };
    if (typeof v === 'string') return { text: clipText(v), kind: 'str' };
    return { text: clipText(String(v)), kind: 'other' };
}

/** 常见图片魔数：PNG / JPEG / GIF / WebP / BMP */
export function imageMime(bytes) {
    const b = bytes || [];
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
    if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
        && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
    if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
    return '';
}

/** 十六进制 + ASCII 预览（默认前 512 字节） */
export function hexDump(bytes, limit) {
    const n = Math.min((bytes && bytes.length) || 0, limit || 512);
    const lines = [];
    for (let i = 0; i < n; i += 16) {
        const row = [];
        let ascii = '';
        for (let j = 0; j < 16 && i + j < n; j++) {
            const b = bytes[i + j];
            row.push(b.toString(16).padStart(2, '0'));
            ascii += b >= 32 && b < 127 ? String.fromCharCode(b) : '.';
        }
        lines.push(i.toString(16).padStart(6, '0') + '  ' + row.join(' ').padEnd(47) + '  ' + ascii);
    }
    return lines.join('\n');
}
