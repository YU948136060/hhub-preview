import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { buildSheetModel, LIMITS } from '../formats/sheet_data.js';

const MAX_BYTES = 30 * 1024 * 1024;
const XLSX_URL = new URL('../vendor/sheetjs/xlsx.full.min.js', import.meta.url).href;

function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = XLSX_URL;
        s.async = true;
        s.onload = function () { window.XLSX ? resolve(window.XLSX) : reject(new Error('SheetJS 未挂到 window')); };
        s.onerror = function () { reject(new Error('SheetJS 加载失败')); };
        document.head.appendChild(s);
    });
}

export const sheet = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('表格超过 30MB，不预览');
        const XLSX = await loadXlsx();
        const ext = String(ctx.rec.name || '').toLowerCase().split('.').pop();
        const textMode = ext === 'csv' || ext === 'tsv';
        let wb;
        try {
            if (textMode) wb = XLSX.read(await ctx.rec.blob.text(), { type: 'string' });
            else wb = XLSX.read(new Uint8Array(await ctx.rec.blob.arrayBuffer()), { type: 'array' });
        } catch (e) { throw new Error('表格解析失败：' + (e && e.message || e)); }
        const names = wb.SheetNames || [];
        if (!names.length) throw new Error('表格里没有工作表');

        const wrap = el('div', 'hpv-sheet');
        const head = el('div', 'hpv-sheet-head');
        head.appendChild(el('strong', '', ctx.rec.name || '表格'));
        head.appendChild(el('span', 'hpv-sheet-meta', names.length + ' 个工作表 · ' + formatBytes(ctx.rec.blob.size)));
        wrap.appendChild(head);
        const tabs = el('div', 'hpv-sheet-tabs');
        const view = el('div', 'hpv-sheet-view');
        const note = el('div', 'hpv-sheet-note', 'SheetJS ' + (XLSX.version || '') + ' · 只读 · 公式不计算 · 图表/图片不显示');
        wrap.append(tabs, view, note);
        ctx.root.appendChild(wrap);

        let active = names[0];
        function show(name) {
            active = name;
            tabs.querySelectorAll('.hpv-sheet-tab').forEach(b => b.classList.toggle('is-active', b.textContent === name));
            const model = buildSheetModel(wb.Sheets[name]);
            view.textContent = '';
            if (!model.rows || !model.cols) {
                view.appendChild(el('div', 'hpv-sheet-empty', '（空工作表）'));
                ctx.setFoot('表格 · ' + name + ' · 空');
                return;
            }
            const scroll = el('div', 'hpv-sheet-scroll');
            const table = el('table', 'hpv-sheet-grid');
            const colgroup = document.createElement('colgroup');
            model.widths.forEach(function (w) {
                const col = document.createElement('col');
                if (w) col.style.width = w + 'px';
                colgroup.appendChild(col);
            });
            table.appendChild(colgroup);
            const tbody = document.createElement('tbody');
            const byPos = new Map();
            model.cells.forEach(cell => byPos.set(cell.r + ':' + cell.c, cell));
            for (let r = 0; r < model.rows; r++) {
                const tr = document.createElement('tr');
                if (model.heights[r]) tr.style.height = model.heights[r] + 'px';
                for (let c = 0; c < model.cols; c++) {
                    const ar = model.start.r + r, ac = model.start.c + c;
                    if (model.covered.has(ar + ':' + ac)) continue;
                    const cell = byPos.get(ar + ':' + ac);
                    const td = document.createElement('td');
                    if (cell) {
                        td.textContent = cell.text;
                        if (cell.text) td.title = cell.text;
                        if (cell.rowspan > 1) td.rowSpan = cell.rowspan;
                        if (cell.colspan > 1) td.colSpan = cell.colspan;
                        if (cell.isNumber) td.classList.add('is-num');
                        Object.keys(cell.style).forEach(k => { td.style[k] = cell.style[k]; });
                    }
                    tr.appendChild(td);
                }
                tbody.appendChild(tr);
            }
            table.appendChild(tbody);
            scroll.appendChild(table);
            view.appendChild(scroll);
            const total = model.totalRows + '×' + model.totalCols;
            ctx.setFoot('表格 · ' + name + ' · ' + (model.truncated
                ? '显示 ' + model.rows + '×' + model.cols + '（原 ' + total + '，已截断）'
                : total));
        }
        names.forEach(function (n) {
            const b = el('button', 'hpv-sheet-tab' + (n === active ? ' is-active' : ''), n);
            b.type = 'button';
            b.addEventListener('click', function () { show(n); });
            tabs.appendChild(b);
        });
        show(active);
    },
};

export default sheet;
