import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSheetModel, displayCell, styleOf, parseRange, cellName, LIMITS } from '../src/formats/sheet_data.js';

test('引用与范围', () => {
    assert.equal(cellName(0, 0), 'A1');
    assert.equal(cellName(2, 27), 'AB3');
    assert.deepEqual(parseRange('B2:D4'), { s: { r: 1, c: 1 }, e: { r: 3, c: 3 } });
    assert.equal(parseRange('bad'), null);
});

test('网格/合并/列宽行高', () => {
    const m = buildSheetModel({
        '!ref': 'A1:C3',
        A1: { v: '姓名', w: '姓名' }, B1: { v: '部门', w: '部门' },
        A2: { v: '张三', w: '张三' }, C2: { v: 12000, w: '12,000' },
        '!merges': [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }],
        '!cols': [{ wch: 12 }], '!rows': [{ hpt: 24 }],
    });
    assert.equal(m.rows, 3);
    assert.equal(m.cols, 3);
    const a1 = m.cells.find(c => c.r === 0 && c.c === 0);
    assert.equal(a1.colspan, 2);
    assert.ok(m.covered.has('0:1'));
    assert.equal(m.widths[0], 89);
    assert.equal(m.heights[0], 32);
    assert.equal(m.cells.find(c => c.r === 1 && c.c === 2).isNumber, true);
});

test('显示值与样式白名单', () => {
    assert.equal(displayCell({ v: 1.5, w: '1.50' }), '1.50');
    assert.equal(displayCell({ v: new Date(Date.UTC(2026, 0, 15)) }), '2026-01-15');
    assert.equal(displayCell({ f: 'SUM(A1:A2)' }), '=SUM(A1:A2)');
    const st = styleOf({ s: { font: { bold: true, color: { rgb: 'FFFF0000' } }, fill: { patternType: 'solid', fgColor: { rgb: 'FF00FF00' } }, alignment: { horizontal: 'center' } } });
    assert.equal(st.fontWeight, '700');
    assert.equal(st.color, '#FF0000');
    assert.equal(st.background, '#00FF00');
    assert.equal(st.textAlign, 'center');
    assert.deepEqual(styleOf({ s: { font: { color: { rgb: 'javascript:alert(1)' } } } }), {});
});

test('上限截断', () => {
    const bm = buildSheetModel({ '!ref': 'A1:ZZ1000' }, { rows: 10, cols: 5, cells: 30 });
    assert.equal(bm.rows, 6);
    assert.equal(bm.cols, 5);
    assert.equal(bm.truncated, true);
    assert.equal(bm.totalRows, 1000);
    assert.equal(bm.totalCols, 702);
    assert.equal(LIMITS.cells, 20000);
});
