// formats/sqlite.js — sql.js（SQLite compiled to WebAssembly）加载与只读查询
// 从 HHub sqlite.js 迁入；Apache-2.0。
//
// 为什么用 wasm：浏览器没有内置 SQLite；sql.js 是 SQLite 官方 C 源码的 wasm 构建，
// 单文件 JS + wasm，无需 npm/构建，也不发网络请求（除本站静态文件）。
// 数据库整包进内存，所有 SQL 在内存副本上执行，**不会写回原文件**。
import { quoteIdent, isReadOnlySql, MAX_ROWS } from './db_data.js';

const SCRIPT = new URL('../vendor/sqljs/sql-wasm.js', import.meta.url).href;
const WASM = new URL('../vendor/sqljs/sql-wasm.wasm', import.meta.url).href;
const MAGIC = 'SQLite format 3\u0000';

let _sql = null;
let _sqlP = null;

function initSql(initFn) {
    return Promise.resolve(initFn({
        locateFile: function () { return WASM; },
    })).then(function (SQL) { _sql = SQL; return SQL; });
}

export function loadSql() {
    if (_sql) return Promise.resolve(_sql);
    if (_sqlP) return _sqlP;
    if (typeof window !== 'undefined' && window.initSqlJs) {
        _sqlP = initSql(window.initSqlJs).catch(function (e) { _sqlP = null; throw e; });
        return _sqlP;
    }
    _sqlP = new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = SCRIPT;
        s.async = true;
        s.onload = function () {
            if (!window.initSqlJs) { reject(new Error('sql.js 未挂到 window')); return; }
            initSql(window.initSqlJs).then(resolve, reject);
        };
        s.onerror = function () { _sqlP = null; reject(new Error('sql.js 加载失败')); };
        document.head.appendChild(s);
    }).catch(function (e) { _sqlP = null; throw e; });
    return _sqlP;
}

export function isSqliteHeader(bytes) {
    if (!bytes || bytes.length < 16) return false;
    for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC.charCodeAt(i)) return false;
    return true;
}

export async function openDatabase(bytes) {
    if (!isSqliteHeader(bytes)) throw new Error('不是 SQLite 数据库（或文件已加密/损坏）');
    const SQL = await loadSql();
    const db = new SQL.Database(bytes);
    // SQLite 级只读：即使查询框绕过 SQL 文本判断，写操作也会被引擎拒绝
    try { db.run('PRAGMA query_only = ON'); } catch (e) { /* 旧版 sql.js 忽略 */ }
    return db;
}

function stmtRows(stmt, limit) {
    const columns = stmt.getColumnNames ? stmt.getColumnNames() : [];
    const rows = [];
    let truncated = false;
    while (stmt.step()) {
        if (rows.length >= limit) { truncated = true; break; }
        rows.push(stmt.get());
    }
    return { columns: columns, rows: rows, truncated: truncated };
}

export function listTables(db) {
    const stmt = db.prepare("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
    const out = [];
    try {
        while (stmt.step()) {
            const v = stmt.get();
            out.push({ name: String(v[0]), type: String(v[1] || 'table'), sql: String(v[2] || '') });
        }
    } finally { stmt.free(); }
    return out;
}

export function tableInfo(db, name) {
    const stmt = db.prepare('PRAGMA table_info(' + quoteIdent(name) + ')');
    const out = [];
    try {
        while (stmt.step()) {
            const v = stmt.get(); // cid, name, type, notnull, dflt_value, pk
            out.push({ name: String(v[1]), type: String(v[2] || ''), notnull: !!v[3], pk: !!v[5] });
        }
    } finally { stmt.free(); }
    return out;
}

export function countRows(db, name) {
    const stmt = db.prepare('SELECT COUNT(*) FROM ' + quoteIdent(name));
    try {
        return stmt.step() ? Number(stmt.get()[0]) || 0 : 0;
    } finally { stmt.free(); }
}

export function readRows(db, name, limit) {
    const max = Math.max(1, Math.min(MAX_ROWS, Number(limit) || MAX_ROWS));
    const stmt = db.prepare('SELECT * FROM ' + quoteIdent(name) + ' LIMIT ' + max);
    try {
        return stmtRows(stmt, max);
    } finally { stmt.free(); }
}

/** 查询框入口：只读语句，最多 MAX_ROWS 行；不写回 */
export function runQuery(db, sql, limit) {
    if (!isReadOnlySql(sql)) throw new Error('只读预览：只允许 SELECT / WITH / PRAGMA / EXPLAIN / VALUES');
    const max = Math.max(1, Math.min(MAX_ROWS, Number(limit) || MAX_ROWS));
    const stmt = db.prepare(String(sql));
    try {
        return stmtRows(stmt, max);
    } finally { stmt.free(); }
}

export function metadata(db) {
    function one(sql) {
        const stmt = db.prepare(sql);
        try { return stmt.step() ? stmt.get()[0] : null; } finally { stmt.free(); }
    }
    return {
        pageSize: Number(one('PRAGMA page_size')) || 0,
        pageCount: Number(one('PRAGMA page_count')) || 0,
        encoding: String(one('PRAGMA encoding') || ''),
    };
}
