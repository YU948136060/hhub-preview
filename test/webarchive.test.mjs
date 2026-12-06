import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
    parseWebArchive, parseBinaryPlist, parseXmlPlist, isBinaryPlist,
    decodePlistText, decodeResourceText,
} from '../src/formats/webarchive.js';
import { previewKind } from '../src/classify.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => new Uint8Array(readFileSync(path.join(HERE, 'fixtures/webarchive', name)));

function shape(a) {
    return {
        kind: a.kind,
        main: { url: a.main.url, mimeType: a.main.mimeType, encoding: a.main.encoding, size: a.main.size, text: a.main.text },
        subs: a.subresources.map(r => ({ url: r.url, mimeType: r.mimeType, encoding: r.encoding, size: r.size })),
        frames: a.subframeArchives.map(f => f.main ? f.main.url : ('error:' + f.error)),
    };
}

test('binary plist 头与 XML plist 都能识别', () => {
    const bin = fixture('sample.webarchive');
    const xml = fixture('sample-xml.webarchive');
    assert.equal(isBinaryPlist(bin), true);
    assert.equal(isBinaryPlist(xml), false);
    assert.equal(parseBinaryPlist(bin).WebMainResource.WebResourceURL, 'https://example.com/page.html');
    assert.equal(parseXmlPlist(xml).WebMainResource.WebResourceURL, 'https://example.com/page.html');
});

test('binary/XML 解析结果一致（主资源 + 子资源 + 子框架）', () => {
    const bin = parseWebArchive(fixture('sample.webarchive'));
    const xml = parseWebArchive(fixture('sample-xml.webarchive'));
    assert.equal(bin.format, 'binary');
    assert.equal(xml.format, 'xml');
    assert.deepEqual(shape(bin), shape(xml));
    assert.equal(bin.main.text.includes('WebArchive 测试'), true);
    assert.equal(bin.subresources.length, 4);
    assert.equal(bin.subresources[0].mimeType, 'text/css');
    assert.equal(bin.subresources[1].data[0], 0x89);
    assert.equal(bin.subresources[1].data[1], 0x50);
    assert.equal(bin.subframeArchives.length, 1);
    assert.equal(bin.subframeArchives[0].main.text.includes('SUBFRAME_MARKER'), true);
});

test('文本编码：BOM 优先于声明，未知编码回退 UTF-8', () => {
    const utf8 = new TextEncoder().encode('中文');
    assert.equal(decodeResourceText(utf8, 'UTF-8'), '中文');
    const le = new Uint8Array([0xff, 0xfe, 0x2d, 0x4e, 0x87, 0x65]);
    assert.equal(decodeResourceText(le, 'UTF-8'), '中文');
    const xml16 = new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x70, 0x00, 0x6c, 0x00, 0x69, 0x00, 0x73, 0x00, 0x74, 0x00, 0x2f, 0x00, 0x3e, 0x00]);
    assert.equal(decodePlistText(xml16), '<plist/>');
});

test('畸形/空 plist 明确报错，不静默返回空对象', () => {
    assert.throws(() => parseWebArchive(new Uint8Array(0)), /为空/);
    assert.throws(() => parseWebArchive(new TextEncoder().encode('<plist><dict><key>x</key></dict></plist>')), /根值|不是 XML plist|缺少/);
    assert.throws(() => parseBinaryPlist(new Uint8Array([0x62, 0x70, 0x6c, 0x69, 0x73, 0x74, 0x30, 0x30, 0, 0, 0])), /过短/);
});

test('.webarchive 分类', () => {
    assert.equal(previewKind('a.webarchive').kind, 'webarchive');
    assert.equal(previewKind('A.WEBARCHIVE', 'binary').kind, 'webarchive');
});
