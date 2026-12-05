import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readZip } from '../src/formats/zip.js';
import { parseEpub, inlineChapter, chapterTitles } from '../src/formats/epub.js';

const zip = await readZip(new Blob([readFileSync(new URL('./fixtures/ebooks/full-capability.epub', import.meta.url))]));
const book = await parseEpub(zip);
await chapterTitles(zip, book.chapters);

test('EPUB：OPF 元数据/spine', () => {
    assert.equal(book.meta.title, 'EPUB 3 完整能力测试书');
    assert.equal(book.meta.creator, '测试脚本');
    assert.equal(book.meta.language, 'zh-CN');
    assert.equal(book.chapters.length, 4);
    assert.equal(book.chapters[0].path, 'OEBPS/chapter1.xhtml');
    assert.ok(book.chapters.every(c => c.title));
});

test('EPUB：章节内联图片/移除脚本', async () => {
    const doc = await inlineChapter(zip, book.chapters[2]);
    assert.match(doc, /<meta http-equiv="Content-Security-Policy"/);
    assert.match(doc, /data:image\/png;base64,/);
    assert.ok(doc.indexOf('<script') < 0);
    assert.ok(!/src=["']https?:/i.test(doc));
    assert.ok(doc.length > 500);
});

test('EPUB：非法容器', async () => {
    await assert.rejects(() => parseEpub({ text: async () => '<container/>' }), /container/);
});
