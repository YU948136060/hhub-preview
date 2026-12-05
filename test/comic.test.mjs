import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readZip } from '../src/formats/zip.js';
import { comicPages, comicMime } from '../src/formats/comic.js';

test('页面过滤/自然排序/去重', () => {
    const pages = comicPages(['page10.jpg', 'page2.png', 'cover.PNG', 'info.xml', 'dir/', 'x.webp', 'page2.png']);
    assert.deepEqual(pages, ['cover.PNG', 'page2.png', 'page10.jpg', 'x.webp']);
    assert.equal(comicMime('a.JPG'), 'image/jpeg');
    assert.equal(comicMime('a.webp'), 'image/webp');
    assert.equal(comicMime('a.png'), 'image/png');
});

test('CBZ 夹具：3 张页面 + ComicInfo 被忽略', async () => {
    const zip = await readZip(new Blob([readFileSync(new URL('./fixtures/comic/sample.cbz', import.meta.url))]));
    assert.deepEqual(zip.names.sort(), ['ComicInfo.xml', 'page01.png', 'page02.png', 'page03.png']);
    const pages = comicPages(zip.names);
    assert.deepEqual(pages, ['page01.png', 'page02.png', 'page03.png']);
    assert.ok((await zip.bytes('page01.png')).length > 10);
});
