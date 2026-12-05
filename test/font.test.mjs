import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFont, fmtBytes } from '../src/formats/font.js';

const ttf = readFileSync(new URL('./fixtures/font/sample.ttf', import.meta.url));

test('TTF：name/head/maxp/cmap', async () => {
    const m = await parseFont(ttf);
    assert.equal(m.container, 'ttf');
    assert.equal(m.family, 'JetBrains Mono');
    assert.equal(m.subfamily, 'Regular');
    assert.equal(m.unitsPerEm, 1000);
    assert.equal(m.numGlyphs, 1754);
    assert.ok(m.codepoints > 1000);
    assert.equal(m.cjk, 0);
    assert.ok(m.tables >= 10);
});

test('非法字体与 WOFF2 容器', async () => {
    const bad = await parseFont(new Uint8Array([1, 2, 3, 4]));
    assert.match(bad.error, /不是 ttf/);
    const w2 = await parseFont(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0]));
    assert.equal(w2.container, 'woff2');
    assert.equal(w2.unsupported, 'woff2');
});

test('fmtBytes', () => {
    assert.equal(fmtBytes(0), '—');
    assert.equal(fmtBytes(2048), '2 KiB');
    assert.match(fmtBytes(2 * 1024 * 1024), /MiB/);
});
