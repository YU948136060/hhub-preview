import test from 'node:test';
import assert from 'node:assert/strict';
import { clampScale, fitScale, normalizePage, zoomPercent } from '../src/formats/pdf_util.js';

test('PDF 缩放边界', () => {
    assert.equal(clampScale(0.1), 0.5);
    assert.equal(clampScale(9), 3);
    assert.equal(clampScale('x'), 1);
    assert.equal(fitScale(600, 300, 24), 1.92);
    assert.equal(fitScale(0, 300, 0), 1);
});

test('PDF 页码归一', () => {
    assert.equal(normalizePage(3, 10), 3);
    assert.equal(normalizePage(0, 10), 1);
    assert.equal(normalizePage(99, 10), 10);
    assert.equal(normalizePage('x', 10), 1);
    assert.equal(zoomPercent(1.25), '125%');
});
