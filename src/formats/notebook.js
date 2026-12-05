// formats/notebook.js — Jupyter Notebook 纯解析（无 DOM）
// 从 HHub notebook_data.js 迁入；Apache-2.0。
//
// 只做“把 nbformat 4.x 的 cells/outputs 规范化成可渲染结构”，不执行任何代码；
// HTML/图片输出由 notebook.js 走消毒/受控 <img>。nbformat 3 的 worksheets 也兼容。
const MAX_CELLS = 1000;
const MAX_OUTPUTS = 5000;

function textOf(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.join('');
    return String(v);
}

function stripAnsi(s) {
    return String(s == null ? '' : s)
        .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
        .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
        .replace(/\x1b[@-_]/g, '');
}

function mimeText(data, key) {
    if (!data || data[key] == null) return '';
    return textOf(data[key]);
}

function jsonText(v) {
    try { return JSON.stringify(v, null, 2); }
    catch (e) { return String(v); }
}

function normalizeOutput(out) {
    if (!out || typeof out !== 'object') return null;
    const type = String(out.output_type || '');
    if (type === 'stream') {
        return { kind: 'stream', name: out.name === 'stderr' ? 'stderr' : 'stdout', text: stripAnsi(textOf(out.text)) };
    }
    if (type === 'error') {
        return {
            kind: 'error',
            ename: String(out.ename || 'Error'),
            evalue: stripAnsi(String(out.evalue || '')),
            traceback: (Array.isArray(out.traceback) ? out.traceback : []).map(stripAnsi).join('\n'),
        };
    }
    if (type === 'execute_result' || type === 'display_data' || type === 'update_display_data') {
        const data = out.data && typeof out.data === 'object' ? out.data : {};
        const d = {
            kind: 'display',
            executionCount: out.execution_count != null ? out.execution_count : null,
            mime: Object.keys(data),
            text: mimeText(data, 'text/plain'),
            html: mimeText(data, 'text/html'),
            markdown: mimeText(data, 'text/markdown'),
            latex: mimeText(data, 'text/latex'),
            svg: mimeText(data, 'image/svg+xml'),
            png: textOf(data['image/png']).replace(/\s+/g, ''),
            jpeg: textOf(data['image/jpeg']).replace(/\s+/g, ''),
            gif: textOf(data['image/gif']).replace(/\s+/g, ''),
            json: data['application/json'] != null ? jsonText(data['application/json']) : '',
            javascript: mimeText(data, 'application/javascript'),
        };
        if (type === 'update_display_data') d.update = true;
        return d;
    }
    return null;
}

function normalizeCell(cell, i) {
    if (!cell || typeof cell !== 'object') return null;
    const type = cell.cell_type === 'code' ? 'code' : (cell.cell_type === 'markdown' ? 'markdown' : (cell.cell_type === 'raw' ? 'raw' : ''));
    if (!type) return null;
    const source = textOf(cell.source != null ? cell.source : cell.input);
    const out = {
        index: i,
        type,
        id: String(cell.id || ''),
        source,
        executionCount: cell.execution_count != null ? cell.execution_count : null,
        metadata: cell.metadata || {},
        outputs: [],
    };
    if (type === 'code') {
        const raw = Array.isArray(cell.outputs) ? cell.outputs : [];
        for (const o of raw) {
            const n = normalizeOutput(o);
            if (n) out.outputs.push(n);
            if (out.outputs.length >= MAX_OUTPUTS) break;
        }
    }
    return out;
}

/**
 * @param {string|object} input JSON 文本或已解析对象
 * @returns {{meta:object, cells:Array, counts:object, total:number, warnings:string[]}}
 */
export function parseNotebook(input) {
    let nb = input;
    if (typeof input === 'string') {
        try { nb = JSON.parse(input.replace(/^\uFEFF/, '')); }
        catch (e) { throw new Error('不是合法 JSON：' + (e && e.message || e)); }
    }
    if (!nb || typeof nb !== 'object') throw new Error('不是 Jupyter Notebook（顶层不是对象）');
    const meta = nb.metadata && typeof nb.metadata === 'object' ? nb.metadata : {};
    const lang = meta.language_info || {};
    const kernel = meta.kernelspec || {};
    let rawCells = [];
    if (Array.isArray(nb.cells)) rawCells = nb.cells;
    else if (Array.isArray(nb.worksheets)) {
        for (const ws of nb.worksheets) if (ws && Array.isArray(ws.cells)) rawCells.push(...ws.cells);
    }
    if (!rawCells.length) throw new Error('Notebook 里没有 cells');
    const warnings = [];
    if (rawCells.length > MAX_CELLS) warnings.push(`单元格超过 ${MAX_CELLS}，只渲染前 ${MAX_CELLS} 个`);
    const cells = [];
    for (let i = 0; i < rawCells.length && cells.length < MAX_CELLS; i++) {
        const c = normalizeCell(rawCells[i], i);
        if (c) cells.push(c);
    }
    const counts = { markdown: 0, code: 0, raw: 0, outputs: 0 };
    for (const c of cells) {
        counts[c.type]++;
        counts.outputs += c.outputs.length;
    }
    if (counts.outputs > MAX_OUTPUTS) warnings.push(`输出超过 ${MAX_OUTPUTS} 个，部分输出可能被截断`);
    const language = String(lang.name || kernel.language || meta.language || '').toLowerCase();
    return {
        meta: {
            title: String(meta.title || ''),
            kernel: String(kernel.display_name || kernel.name || ''),
            language,
            languageVersion: String(lang.version || ''),
            fileExtension: String(lang.file_extension || ''),
            nbformat: nb.nbformat != null ? nb.nbformat : '',
            nbformatMinor: nb.nbformat_minor != null ? nb.nbformat_minor : '',
            authors: Array.isArray(meta.authors) ? meta.authors.map(a => a && a.name).filter(Boolean) : [],
        },
        cells,
        counts,
        total: cells.length,
        warnings,
    };
}

/** 代码单元高亮时用的合成文件名：避免 .ipynb 被 syntect 当成 JSON */
export function highlightNameFor(language) {
    const l = String(language || '').toLowerCase();
    const map = {
        python: 'py', python2: 'py', python3: 'py', ipython: 'py',
        javascript: 'js', node: 'js', typescript: 'ts',
        julia: 'jl', r: 'r', ruby: 'rb', rust: 'rs', go: 'go', java: 'java',
        c: 'c', 'c++': 'cpp', cpp: 'cpp', csharp: 'cs', 'c#': 'cs', fsharp: 'fs', 'f#': 'fs',
        haskell: 'hs', scala: 'scala', swift: 'swift', kotlin: 'kt', php: 'php',
        bash: 'sh', shell: 'sh', zsh: 'sh', powershell: 'ps1', sql: 'sql',
        html: 'html', css: 'css', 'c++11': 'cpp', 'objective-c': 'm', matlab: 'matlab',
    };
    if (map[l]) return 'cell.' + map[l];
    const ext = String(language || '').replace(/^\./, '');
    return /^[a-z0-9+]+$/i.test(ext) ? 'cell.' + ext : 'cell.txt';
}

export { stripAnsi };
