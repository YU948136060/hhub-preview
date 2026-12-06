import test from 'node:test';
import assert from 'node:assert/strict';
import { register, unregister, get, has, list } from '../src/registry.js';
import '../src/index.js';

test('内置模块已注册', () => {
    assert.deepEqual(list(), ['archive', 'audio', 'calendar', 'code', 'comic', 'db', 'epub', 'fb2', 'font', 'geojson', 'hex', 'html', 'image', 'json', 'markdown', 'mhtml', 'mobi', 'model', 'model_package', 'musicxml', 'notebook', 'ofd', 'pdf', 'raster', 'sheet', 'subtitle', 'text', 'video', 'webarchive', 'xml']);
    assert.equal(typeof get('text').render, 'function');
    assert.equal(has('markdown'), true);
    assert.equal(typeof get('markdown').render, 'function');
});

test('注册/覆盖/注销', () => {
    const custom = { render() {} };
    register('custom-test', custom);
    assert.equal(get('custom-test'), custom);
    assert.throws(() => register('custom-test', { render() {} }), /已注册/);
    register('custom-test', { render() {} }, { replace: true });
    assert.equal(unregister('custom-test'), true);
    assert.equal(has('custom-test'), false);
});

test('非法模块直接拒绝', () => {
    assert.throws(() => register('', { render() {} }), /kind/);
    assert.throws(() => register('x', {}), /render/);
});
