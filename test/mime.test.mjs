import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseEml, parseHeaders, decodeQuotedPrintable } from '../src/formats/mime.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

test('MIME 头：折行/编码字/参数', () => {
    const hs = parseHeaders('Subject: =?UTF-8?B?5rWL6K+V?=\r\n\t续行\r\nContent-Type: text/html; charset="utf-8"');
    assert.equal(hs.map.subject, '=?UTF-8?B?5rWL6K+V?= 续行');
    assert.match(hs.map['content-type'], /charset="utf-8"/);
});

test('quoted-printable 软换行', () => {
    const out = new TextDecoder().decode(decodeQuotedPrintable('a=\r\nb=3Dc'));
    assert.equal(out, 'ab=c');
});

test('MHTML multipart/related：HTML + 内嵌 PNG', () => {
    const buf = readFileSync(path.join(HERE, 'fixtures/mhtml/sample.mhtml'));
    const msg = parseEml(new Uint8Array(buf));
    assert.ok(/MHTML 测试/.test(msg.html), 'html 缺少标题');
    assert.ok(msg.attachments.length >= 1, '没有内嵌资源');
    const img = msg.attachments.find(a => /^image\//.test(a.contentType));
    assert.ok(img && img.bytes.length > 0, '没有图片附件');
    assert.ok(msg.htmlLocation, '没有 htmlLocation');
});
