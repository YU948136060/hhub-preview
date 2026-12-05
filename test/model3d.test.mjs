import test from 'node:test';
import assert from 'node:assert/strict';
import { fitDistance } from '../src/viewers/model3d.js';

test('相机距离覆盖垂直与水平视场', () => {
    const d = fitDistance(1, 45, 1);
    assert.ok(d > 2 && d < 4);
    const wide = fitDistance(1, 45, 2);
    assert.ok(Math.abs(wide - d) < 1e-9);
    const narrow = fitDistance(1, 45, 0.5);
    assert.ok(narrow > d);
    assert.ok(fitDistance(0, 45, 1) > 0);
});
