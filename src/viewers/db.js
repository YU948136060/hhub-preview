import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { openDatabase, listTables, readRows, runQuery, metadata, isSqliteHeader } from '../formats/sqlite.js';
import { formatCell, fmtBytes, hexDump, imageMime, MAX_ROWS } from '../formats/db_data.js';

const MAX_DB = 10 * 1024 * 1024;

function cellNode(cell) {
    const c = formatCell(cell);
    if (c.kind === 'blob') {
        const b = el('button', 'hpv-db-blob', c.text);
        b.type = 'button';
        b.dataset.blob = '1';
        return { node: b, cell: c };
    }
    const n = el('span', 'hpv-db-cell hpv-db-' + (c.kind || 'other'), c.text);
    if (c.kind === 'null') n.classList.add('is-null');
    return { node: n, cell: c };
}

export const db = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_DB) throw new Error('SQLite 超过 10MB，不预览');
        const bytes = new Uint8Array(await ctx.rec.blob.arrayBuffer());
        if (!isSqliteHeader(bytes)) throw new Error('不是 SQLite 数据库（或文件已加密/损坏）');
        const database = await openDatabase(bytes);
        let library = '';
        const md = metadata(database);
        const tables = listTables(database);
        if (!tables.length) throw new Error('数据库里没有表/视图');

        const wrap = el('div', 'hpv-db');
        const head = el('div', 'hpv-db-head');
        head.appendChild(el('strong', '', ctx.rec.name || 'SQLite'));
        head.appendChild(el('span', 'hpv-db-meta', tables.length + ' 个表/视图 · '
            + md.pageSize + ' B/页 · ' + md.pageCount + ' 页 · ' + md.encoding
            + ' · ' + formatBytes(ctx.rec.blob.size)));
        wrap.appendChild(head);

        const body = el('div', 'hpv-db-body');
        const side = el('div', 'hpv-db-side');
        const main = el('div', 'hpv-db-main');
        body.append(side, main);
        wrap.appendChild(body);

        const queryBox = el('div', 'hpv-db-query');
        const ta = document.createElement('textarea');
        ta.className = 'hpv-db-sql';
        ta.placeholder = 'SELECT * FROM table LIMIT 20;';
        ta.rows = 3;
        ta.spellcheck = false;
        const run = el('button', 'hpv-btn', '运行只读查询');
        run.type = 'button';
        const err = el('div', 'hpv-db-error');
        queryBox.append(ta, run, err);
        wrap.appendChild(queryBox);
        ctx.root.appendChild(wrap);

        let blobUrl = '';
        let lastRender = null;

        function showBlob(cell, label) {
            if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) {} blobUrl = ''; }
            main.textContent = '';
            const panel = el('div', 'hpv-db-blobpanel');
            const h = el('div', 'hpv-db-blobhead');
            h.appendChild(el('strong', '', 'BLOB · ' + fmtBytes(cell.bytes.length) + ' · ' + label));
            const close = el('button', 'hpv-btn', '关闭');
            close.type = 'button';
            close.addEventListener('click', function () { if (lastRender) lastRender(); });
            h.appendChild(close);
            panel.appendChild(h);
            const mime = imageMime(cell.bytes);
            if (mime) {
                blobUrl = URL.createObjectURL(new Blob([cell.bytes], { type: mime }));
                const img = el('img', 'hpv-db-blobimg');
                img.src = blobUrl;
                img.alt = label;
                panel.appendChild(img);
            }
            const pre = el('pre', 'hpv-db-hex');
            pre.textContent = hexDump(cell.bytes, 512) || '（空 BLOB）';
            panel.appendChild(pre);
            main.appendChild(panel);
            ctx.setFoot('SQLite · BLOB ' + fmtBytes(cell.bytes.length) + ' · ' + label);
        }

        function renderRows(res, title, note) {
            main.textContent = '';
            const box = el('div', 'hpv-db-tablebox');
            const bar = el('div', 'hpv-db-tablebar');
            bar.appendChild(el('strong', '', title));
            bar.appendChild(el('span', '', note || (res.rows.length + ' 行'
                + (res.truncated ? '（只显示前 ' + MAX_ROWS + ' 行）' : ''))));
            box.appendChild(bar);
            const table = el('table', 'hpv-db-grid');
            const thead = document.createElement('thead');
            const trh = document.createElement('tr');
            res.columns.forEach(c => trh.appendChild(el('th', '', c)));
            thead.appendChild(trh);
            table.appendChild(thead);
            const tbody = document.createElement('tbody');
            res.rows.forEach(function (row) {
                const tr = document.createElement('tr');
                row.forEach(function (cell, i) {
                    const td = document.createElement('td');
                    const x = cellNode(cell);
                    td.appendChild(x.node);
                    if (x.cell.kind === 'blob') {
                        x.node.addEventListener('click', function () { showBlob(x.cell, title + ' · 第 ' + (i + 1) + ' 列'); });
                    }
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
            table.appendChild(tbody);
            box.appendChild(table);
            main.appendChild(box);
            lastRender = function () { renderRows(res, title, note); };
        }

        function showTable(name) {
            const table = tables.find(t => t.name === name);
            try {
                const res = readRows(database, name, MAX_ROWS);
                renderRows(res, name, table.type + ' · ' + res.rows.length + ' 行'
                    + (res.truncated ? '（只显示前 ' + MAX_ROWS + ' 行）' : ''));
                ctx.setFoot('SQLite · ' + name + ' · ' + tables.length + ' 个表/视图');
            } catch (e) {
                main.textContent = '';
                main.appendChild(el('div', 'hpv-error', '读取失败：' + (e && e.message || e)));
            }
        }

        tables.forEach(function (t, i) {
            const b = el('button', 'hpv-db-table' + (i === 0 ? ' is-active' : ''), t.name);
            b.type = 'button';
            b.title = t.type;
            b.addEventListener('click', function () {
                side.querySelectorAll('.hpv-db-table').forEach(n => n.classList.remove('is-active'));
                b.classList.add('is-active');
                showTable(t.name);
            });
            side.appendChild(b);
        });

        run.addEventListener('click', function () {
            err.textContent = '';
            try {
                const res = runQuery(database, ta.value, MAX_ROWS);
                renderRows(res, '查询结果', res.rows.length + ' 行'
                    + (res.truncated ? '（只显示前 ' + MAX_ROWS + ' 行）' : ''));
                ctx.setFoot('SQLite · 只读查询 · ' + res.rows.length + ' 行');
            } catch (e) { err.textContent = e && e.message || String(e); }
        });

        showTable(tables[0].name);
        return function () {
            if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) {} }
            try { database.close(); } catch (e) { /* ignore */ }
        };
    },
};

export default db;
