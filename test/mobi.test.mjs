import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPdb, parsePalmDoc, parseMobiHeader, readText, decodeText } from '../src/formats/mobi_parse.js';

const huff = new Uint8Array(readFileSync(new URL('./fixtures/ebooks/sample-huff.mobi', import.meta.url)));
const combo = new Uint8Array(readFileSync(new URL('./fixtures/ebooks/sample-combo.mobi', import.meta.url)));

test('HUFF/CDIC：PalmDB / MOBI 头 / 解压', () => {
    const pdb = readPdb(huff);
    const pd = parsePalmDoc(pdb.records[0]);
    const m = parseMobiHeader(pdb.records[0]);
    assert.equal(pd.compression, 17480);
    assert.equal(pd.encryption, 0);
    assert.equal(m.version, 6);
    assert.equal(m.encoding, 65001);
    assert.match(m.title, /HUFF/);
    const text = decodeText(readText(pdb, 0, pd, m), m.encoding);
    assert.match(text, /<html>/);
    assert.ok(text.length > 300);
});

test('PalmDOC：标题/文本', () => {
    const pdb = readPdb(combo);
    const pd = parsePalmDoc(pdb.records[0]);
    const m = parseMobiHeader(pdb.records[0]);
    assert.equal(pd.compression, 2);
    assert.equal(m.title, '测试电子书');
    const text = decodeText(readText(pdb, 0, pd, m), m.encoding);
    assert.match(text, /第一章/);
});

test('损坏/空文件拒绝', () => {
    assert.throws(() => readPdb(new Uint8Array(10)), /PalmDB/);
    assert.throws(() => readText({ records: [] }, 0, { compression: 99, textRecords: 1 }, null), /压缩类型/);
});

test('KF8/AZW3：章节/元数据/固定布局标记', async () => {
    const { buildMobiBook } = await import('../src/formats/mobi_book.js');
    const min = buildMobiBook(new Uint8Array(readFileSync(new URL('./fixtures/ebooks/sample-kf8-minimal.azw3', import.meta.url))));
    assert.equal(min.title, 'A Small Guide to Paper Boats');
    assert.equal(min.author, 'Ada Example');
    assert.equal(min.sections.length, 2);
    assert.ok(!min.fixed);
    assert.equal(min.sections[0].title, 'Contents');
    const fixed = buildMobiBook(new Uint8Array(readFileSync(new URL('./fixtures/ebooks/sample-kf8-fixed.azw3', import.meta.url))));
    assert.ok(fixed.fixed && fixed.fixed.width > 0);
    assert.equal(fixed.sections.length, 3);
    assert.ok(fixed.fixed.height > 0);
});

test('固定布局双页配对', async () => {
    const { buildPairs, pairOf, pairText } = await import('../src/formats/mobi_spread.js');
    const book = { fixed: { width: 600, height: 800 }, sections: [{}, {}, {}, {}], pageDirection: 'ltr' };
    assert.deepEqual(buildPairs(book, true), [[0], [1, 2], [3]]);
    const rtl = { ...book, pageDirection: 'rtl' };
    assert.deepEqual(buildPairs(rtl, true), [[0], [2, 1], [3]]);
    const explicit = { ...book, pageSpreads: ['left', 'right', 'center', 'center'] };
    assert.deepEqual(buildPairs(explicit, true), [[0, 1], [2], [3]]);
    assert.equal(pairOf(buildPairs(book, false), 2), 2);
    assert.equal(pairText([1, 2], 4), '2–3 / 4');
});
