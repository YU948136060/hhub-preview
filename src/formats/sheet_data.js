// formats/sheet_data.js — 表格模型（纯逻辑，Node 可测；不碰 DOM）
// 从 HHub sheet_data.js 迁入；Apache-2.0。
//
// 只做“把 SheetJS worksheet 变成可渲染的网格”：
//   · !ref 范围、行列上限（防止 XFD1048576 这种假范围把 DOM 打死）；
//   · !merges → 起始格 colspan/rowspan + covered 集合；
//   · !cols / !rows → 宽高；单元格 w/v/z/s → 文本与安全内联样式。
// 不计算公式（显示 SheetJS 缓存值/公式文本），不处理图表/图片/批注。
export const LIMITS = { rows: 500, cols: 100, cells: 20000 };

export function decodeRef(ref) {
    const m = /^([A-Za-z]+)(\d+)$/.exec(String(ref || '').trim());
    if (!m) return null;
    let c = 0;
    const letters = m[1].toUpperCase();
    for (let i = 0; i < letters.length; i++) c = c * 26 + letters.charCodeAt(i) - 64;
    return { r: Number(m[2]) - 1, c: c - 1 };
}

export function cellName(r, c) {
    let s = '';
    let n = c + 1;
    while (n > 0) {
        const x = (n - 1) % 26;
        s = String.fromCharCode(65 + x) + s;
        n = Math.floor((n - 1) / 26);
    }
    return s + (r + 1);
}

export function parseRange(ref) {
    if (typeof ref !== 'string' || !ref) return null;
    const parts = ref.split(':');
    const a = decodeRef(parts[0]);
    const b = decodeRef(parts[1] || parts[0]);
    if (!a || !b) return null;
    return {
        s: { r: Math.min(a.r, b.r), c: Math.min(a.c, b.c) },
        e: { r: Math.max(a.r, b.r), c: Math.max(a.c, b.c) },
    };
}

function safeColor(v) {
    const s = String(v || '').replace(/^#/, '');
    if (/^[0-9a-f]{8}$/i.test(s)) return '#' + s.slice(2);
    if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s;
    return '';
}

function isoDate(d) {
    return d.toISOString().slice(0, 10);
}

/** 单元格显示文本：优先 SheetJS 的格式化串 w，避免日期/百分比显示成原始浮点。 */
export function displayCell(cell) {
    if (!cell) return '';
    if (cell.w != null && String(cell.w) !== '') return String(cell.w);
    if (cell.v == null) return cell.f ? '=' + String(cell.f) : '';
    if (cell.v instanceof Date) return isoDate(cell.v);
    if (typeof cell.v === 'boolean') return cell.v ? 'TRUE' : 'FALSE';
    if (typeof cell.v === 'number') return String(cell.v);
    return String(cell.v);
}

/** 只返回白名单内联样式；颜色严格校验，绝不把文件里的任意 CSS 塞进 style。 */
export function styleOf(cell) {
    const s = cell && cell.s;
    if (!s || typeof s !== 'object') return {};
    const out = {};
    const font = s.font || {};
    if (font.bold) out.fontWeight = '700';
    if (font.italic) out.fontStyle = 'italic';
    if (font.underline) out.textDecoration = 'underline';
    const fg = safeColor(font.color && (font.color.rgb || font.color.argb));
    if (fg) out.color = fg;
    const size = Number(font.sz);
    if (Number.isFinite(size) && size > 0) out.fontSize = Math.max(9, Math.min(18, Math.round(size))) + 'px';
    const fill = s.fill || {};
    if (fill.patternType && fill.patternType !== 'none') {
        const bg = safeColor(fill.fgColor && (fill.fgColor.rgb || fill.fgColor.argb));
        if (bg) out.background = bg;
    }
    const al = s.alignment || {};
    if (['left', 'center', 'right'].includes(al.horizontal)) out.textAlign = al.horizontal;
    if (['top', 'middle', 'bottom'].includes(al.vertical)) out.verticalAlign = al.vertical;
    if (al.wrapText) out.whiteSpace = 'pre-wrap';
    return out;
}

function colWidth(col) {
    if (!col) return 0;
    const px = Number(col.wpx || (col.wch ? col.wch * 7 + 5 : 0));
    return Number.isFinite(px) && px > 0 ? Math.max(36, Math.min(480, Math.round(px))) : 0;
}

function rowHeight(row) {
    if (!row) return 0;
    const px = Number(row.hpx || (row.hpt ? row.hpt * 1.333 : 0));
    return Number.isFinite(px) && px > 0 ? Math.max(16, Math.min(240, Math.round(px))) : 0;
}

/**
 * 构建网格模型。
 * @returns {{
 *   start:{r,c}, rows:number, cols:number, totalRows:number, totalCols:number,
 *   cells:Array<{r,c,text,style,rowspan,colspan,isNumber,isDate}>,
 *   widths:number[], heights:number[], truncated:boolean
 * }}
 */
export function buildSheetModel(ws, limits) {
    const lim = Object.assign({}, LIMITS, limits || {});
    const range = parseRange(ws && ws['!ref']);
    if (!range) return { start: { r: 0, c: 0 }, rows: 0, cols: 0, totalRows: 0, totalCols: 0, cells: [], widths: [], heights: [], truncated: false };
    const totalRows = range.e.r - range.s.r + 1;
    const totalCols = range.e.c - range.s.c + 1;
    let rows = Math.min(totalRows, lim.rows);
    let cols = Math.min(totalCols, lim.cols);
    if (rows * cols > lim.cells) rows = Math.max(1, Math.floor(lim.cells / cols));
    const endR = range.s.r + rows - 1;
    const endC = range.s.c + cols - 1;
    const covered = new Set();
    const spans = new Map();
    (ws['!merges'] || []).forEach(function (m) {
        if (!m || !m.s || !m.e) return;
        const sr = Math.max(range.s.r, m.s.r), sc = Math.max(range.s.c, m.s.c);
        const er = Math.min(endR, m.e.r), ec = Math.min(endC, m.e.c);
        if (er < sr || ec < sc) return;
        spans.set(sr + ':' + sc, { rowspan: er - sr + 1, colspan: ec - sc + 1 });
        for (let r = sr; r <= er; r++) for (let c = sc; c <= ec; c++) {
            if (r !== sr || c !== sc) covered.add(r + ':' + c);
        }
    });
    const cells = [];
    for (let r = range.s.r; r <= endR; r++) {
        for (let c = range.s.c; c <= endC; c++) {
            if (covered.has(r + ':' + c)) continue;
            const ref = cellName(r, c);
            const cell = ws[ref] || {};
            const span = spans.get(r + ':' + c) || { rowspan: 1, colspan: 1 };
            const style = styleOf(cell);
            const text = displayCell(cell);
            cells.push({
                r: r, c: c, text: text, style: style,
                rowspan: span.rowspan, colspan: span.colspan,
                isNumber: typeof cell.v === 'number', isDate: cell.v instanceof Date,
            });
        }
    }
    const widths = [];
    for (let c = 0; c < cols; c++) widths.push(colWidth((ws['!cols'] || [])[range.s.c + c]));
    const heights = [];
    for (let r = 0; r < rows; r++) heights.push(rowHeight((ws['!rows'] || [])[range.s.r + r]));
    return {
        start: range.s, rows: rows, cols: cols,
        totalRows: totalRows, totalCols: totalCols,
        cells: cells, covered: covered, widths: widths, heights: heights,
        truncated: rows < totalRows || cols < totalCols,
    };
}
