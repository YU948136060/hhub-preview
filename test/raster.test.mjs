import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseIcns } from '../src/formats/icns.js';

// UTIF 是 CJS/浏览器双形态；本仓库是 type:module，直接 require 会走 ESM 分支拿不到导出。
// 测试里用 vm 给它 CJS 的 module/exports，等价于浏览器 script 加载。
const utifCode = readFileSync(new URL('../src/vendor/UTIF.js', import.meta.url), 'utf8');
const sandbox = { module: { exports: {} }, exports: {}, process: { env: { NODE_ENV: 'test' } }, console: { log() {} } };
vm.runInNewContext(utifCode, sandbox);
const UTIF = sandbox.module.exports;
const icns = parseIcns(new Uint8Array(readFileSync(new URL('./fixtures/raster/sample.icns', import.meta.url))));
const tiff = readFileSync(new URL('./fixtures/raster/sample.tiff', import.meta.url));

test('ICNS：PNG/JPEG chunk、尺寸、同尺寸去重', () => {
    assert.equal(icns.images.length, 6);
    assert.equal(icns.images[0].width, 1024);
    assert.equal(icns.images[0].mime, 'image/png');
    assert.ok(icns.images.some(x => x.width === 32));
    assert.ok(icns.images.some(x => x.width === 512));
    assert.equal(new Set(icns.images.map(x => x.width + 'x' + x.height)).size, icns.images.length);
    assert.throws(() => parseIcns(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), /magic/);
});

test('TIFF：UTIF 解码多页 + RGBA', () => {
    const buf = tiff.buffer.slice(tiff.byteOffset, tiff.byteOffset + tiff.byteLength);
    const ifds = UTIF.decode(buf);
    assert.equal(ifds.length, 2);
    UTIF.decodeImage(buf, ifds[0]);
    assert.equal(ifds[0].width, 96);
    assert.equal(ifds[0].height, 64);
    const rgba = UTIF.toRGBA8(ifds[0]);
    assert.equal(rgba.length, 96 * 64 * 4);
    assert.ok(rgba.some((v, i) => i % 4 !== 3 && v > 0));
});
