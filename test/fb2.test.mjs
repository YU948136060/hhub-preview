import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFb2 } from '../src/formats/fb2.js';

const book = parseFb2(readFileSync(new URL('./fixtures/fb2/full_demo.fb2', import.meta.url), 'utf8'));

test('FB2 元数据/封面/图片', () => {
    assert.equal(book.meta.title, 'FB2 完整能力演示');
    assert.deepEqual(book.meta.authors, ['三 丰 张', '四 李']);
    assert.deepEqual(book.meta.genres, ['sf', 'prog', 'humor']);
    assert.equal(book.meta.lang, 'zh');
    assert.equal(book.meta.date, '2026-12-03');
    assert.match(book.cover, /^data:image\/jpeg;base64,/);
    assert.equal(Object.keys(book.images).length, 2);
});

test('章节/注释与块级结构', () => {
    assert.equal(book.sections.length, 3);
    assert.deepEqual(book.sections.map(s => s.anchor), ['ch1', 'ch2', 'ch3']);
    assert.equal(book.notes.length, 1);
    const types = new Set();
    const walk = (blocks) => blocks.forEach((b) => { types.add(b.type); if (b.blocks) walk(b.blocks); });
    book.sections.forEach(s => walk(s.blocks));
    ['p', 'epigraph', 'subtitle', 'poem', 'cite', 'table', 'image', 'empty'].forEach(t => assert.ok(types.has(t), t));
});

test('行内结构：emphasis/strong/strike/sub/sup/code/a', () => {
    const types = new Set();
    const walk = (xs) => (xs || []).forEach((x) => { types.add(x.type); if (x.children) walk(x.children); });
    book.sections.forEach(s => s.blocks.forEach(b => { if (b.inlines) walk(b.inlines); if (b.blocks) b.blocks.forEach(x => x.inlines && walk(x.inlines)); }));
    ['text', 'em', 'strong', 'strike', 'sub', 'sup', 'code', 'a'].forEach(t => assert.ok(types.has(t), t));
});

test('无 section id 自动 anchor', () => {
    const b = parseFb2('<FictionBook><body><section><p>x</p></section></body></FictionBook>');
    assert.equal(b.sections.length, 1);
    assert.match(b.sections[0].anchor, /^auto-s\d+$/);
    assert.equal(b.sections[0].title, '');
});

test('非法 FB2 明确报错', () => {
    assert.throws(() => parseFb2(''), /不是 FictionBook/);
    assert.throws(() => parseFb2('<FictionBook></FictionBook>'), /没有正文 section/);
});
