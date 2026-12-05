import test from 'node:test';
import assert from 'node:assert/strict';
import { toPreviewRec, createArchiveAdapter, createHHubAdapter } from '../src/adapters/hhub.js';

test('HHub 记录映射', () => {
    const blob = new Blob(['hello']);
    const rec = toPreviewRec({ name: 'a.txt', size: 99, fileType: 'text' }, blob);
    assert.deepEqual(rec, { name: 'a.txt', size: 99, blob, fileType: 'text' });
    assert.equal(toPreviewRec({ filename: 'b.bin' }, blob).name, 'b.bin');
    assert.equal(toPreviewRec({ name: 'c' }, blob).size, 5);
    const msg = toPreviewRec({ metadata_json: JSON.stringify({ filename: 'm.txt', size: 7, file_type: 'text' }) }, blob);
    assert.equal(msg.name, 'm.txt');
    assert.equal(msg.size, 7);
    assert.equal(msg.fileType, 'text');
    assert.throws(() => toPreviewRec(null), /缺少记录/);
});

test('archive adapter 只转发宿主函数', async () => {
    const calls = [];
    const host = {
        async listArchive(rec) { calls.push(['list', rec.name]); return [{ path: 'a.txt', dir: false, size: 1 }]; },
        async extractArchive(rec, p) { calls.push(['extract', p]); return new Blob(['x']); },
    };
    const ad = createArchiveAdapter(host);
    assert.equal((await ad.list({ name: 'z.zip' }))[0].path, 'a.txt');
    assert.ok((await ad.extract({ name: 'z.zip' }, 'a.txt')) instanceof Blob);
    assert.deepEqual(calls, [['list', 'z.zip'], ['extract', 'a.txt']]);
    assert.throws(() => createArchiveAdapter({}), /listArchive/);
});

test('adapter 必须能加载 Blob', () => {
    assert.throws(() => createHHubAdapter({}), /loadBlob/);
});
