import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readZip } from '../src/formats/zip.js';
import { parseEpub, inlineChapter, chapterTitles, parseChapterLayout } from '../src/formats/epub.js';
import { makeCfi, parseCfi, readCfi, saveCfi } from '../src/formats/epub_cfi.js';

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

test('EPUB：固定布局/CFI 元数据', async () => {
    assert.equal(book.meta.layout, 'pre-paginated');
    assert.equal(book.meta.pageDirection, 'ltr');
    assert.equal(book.chapters[2].layoutExplicit, true);
    const raw = await zip.text(book.chapters[2].path);
    const info = parseChapterLayout(raw, book.chapters[2].layout);
    assert.equal(info.layout, 'pre-paginated');
    assert.equal(info.viewport, null);
    assert.equal(info.fixedHint, true);
    const doc = await inlineChapter(zip, book.chapters[2], { fixed: { width: 600, height: 800 } });
    assert.match(doc, /width:600px!important/);
    assert.match(doc, /height:800px!important/);
});

test('EPUB：CFI 生成/解析/保存', () => {
    const cfi = makeCfi(2, 'fixed', '/4/2/3', 7);
    assert.equal(cfi, 'epubcfi(/6/6[fixed]!/4/2/3:7)');
    assert.deepEqual(parseCfi(cfi), { index: 2, idref: 'fixed', path: '/4/2/3', offset: 7, cfi });
    assert.equal(parseCfi('epubcfi(/6/3[x]!/4)'), null);
    const store = { data: {}, getItem(k) { return this.data[k]; }, setItem(k, v) { this.data[k] = v; } };
    const rec = { name: 'a.epub', size: 123 };
    saveCfi(rec, cfi, store, 'test:');
    assert.equal(readCfi(rec, store, 'test:').cfi, cfi);
});

test('EPUB：非法容器', async () => {
    await assert.rejects(() => parseEpub({ text: async () => '<container/>' }), /container/);
});
