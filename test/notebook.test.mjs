import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNotebook, highlightNameFor } from '../src/formats/notebook.js';

const nb = parseNotebook(readFileSync(new URL('./fixtures/notebook/sample.ipynb', import.meta.url), 'utf8'));

test('Notebook 元数据与单元格计数', () => {
    assert.equal(nb.total, 6);
    assert.deepEqual(nb.counts, { markdown: 1, code: 4, raw: 1, outputs: 4 });
    assert.equal(nb.meta.title, '示例 Notebook');
    assert.equal(nb.meta.kernel, 'Python 3');
    assert.equal(nb.meta.language, 'python');
    assert.equal(nb.meta.nbformat, 4);
});

test('代码/流/错误/显示输出', () => {
    const code1 = nb.cells.find(c => c.id === 'code1');
    assert.match(code1.source, /print\('hello/);
    assert.equal(code1.outputs[0].kind, 'stream');
    assert.match(code1.outputs[0].text, /hello from notebook\n第二行/);
    const code4 = nb.cells.find(c => c.id === 'code4');
    assert.equal(code4.outputs[0].kind, 'error');
    assert.equal(code4.outputs[0].ename, 'ValueError');
    const code3 = nb.cells.find(c => c.id === 'code3');
    assert.equal(code3.outputs[0].kind, 'display');
    assert.ok(code3.outputs[0].png.length > 20);
});

test('HTML 输出保留原文交给宿主，不在解析层执行/消毒', () => {
    const code2 = nb.cells.find(c => c.id === 'code2');
    assert.match(code2.outputs[0].html, /<script>/);
    assert.equal(code2.outputs[0].text, '2');
});

test('nbformat 3 worksheets 兼容', () => {
    const old = parseNotebook(JSON.stringify({
        nbformat: 3,
        worksheets: [{ cells: [{ cell_type: 'markdown', source: 'old' }] }],
    }));
    assert.equal(old.total, 1);
    assert.equal(old.cells[0].type, 'markdown');
});

test('非法输入与高亮名', () => {
    assert.throws(() => parseNotebook('not json'), /不是合法 JSON/);
    assert.throws(() => parseNotebook('{}'), /没有 cells/);
    assert.equal(highlightNameFor('python'), 'cell.py');
    assert.equal(highlightNameFor('javascript'), 'cell.js');
    assert.equal(highlightNameFor('weird'), 'cell.weird');
});
