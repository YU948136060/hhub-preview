import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readZip } from '../src/formats/zip.js';
import {
    parseOfdCatalog, parseOfdDocument, parseOfdResources, parsePageInfo, abbreviatedToSvg,
} from '../src/formats/ofd.js';

const file = new Blob([readFileSync(new URL('./fixtures/ofd/capability.ofd', import.meta.url))]);

test('ZIP 只读解包：条目/文本/缺失', async () => {
    const zip = await readZip(file);
    assert.equal(zip.names.length, 10);
    assert.ok(zip.has('OFD.xml'));
    assert.ok(zip.find('Doc_0/Document.xml'));
    assert.match(await zip.text('OFD.xml'), /<ofd:OFD/);
    await assert.rejects(() => zip.bytes('nope.txt'), /找不到/);
});

test('OFD 目录/文档/资源/页面', async () => {
    const zip = await readZip(file);
    const cat = parseOfdCatalog(await zip.text('OFD.xml'));
    assert.equal(cat.docRoot, 'Doc_0/Document.xml');
    const doc = parseOfdDocument(await zip.text(cat.docRoot));
    assert.equal(doc.pages.length, 1);
    assert.ok(Math.abs(doc.width - 152.4) < 0.01);
    assert.ok(Math.abs(doc.height - 114.3) < 0.01);
    const res = parseOfdResources(await zip.text('Doc_0/DocumentRes.xml'));
    assert.equal(res.baseLoc, 'Res');
    assert.equal(res.medias['3'], 'Image_0.jpg');
    const page = parsePageInfo(await zip.text('Doc_0/Pages/Page_0/Content.xml'), { width: doc.width, height: doc.height });
    assert.equal(page.objects.length, 2);
    assert.deepEqual(page.objects.map(o => o.kind).sort(), ['image', 'path']);
});

test('AbbreviatedData → SVG path', () => {
    assert.equal(abbreviatedToSvg('M 0 0 L 10 0 L 10 10 Z'), 'M 0 0 L 10 0 L 10 10 Z');
    assert.equal(abbreviatedToSvg(''), '');
});

test('非法 OFD 明确报错', () => {
    assert.throws(() => parseOfdCatalog(''), /为空/);
    assert.throws(() => parseOfdCatalog('<foo/>'), /不是 OFD/);
    assert.throws(() => parseOfdDocument(''), /为空/);
});
