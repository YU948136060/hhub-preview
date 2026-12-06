import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSmilTime, parseSmil } from '../src/formats/epub_media.js';

test('SMIL 时间：s/ms/clock', () => {
    assert.equal(parseSmilTime('1.5s'), 1.5);
    assert.equal(parseSmilTime('250ms'), 0.25);
    assert.equal(parseSmilTime('00:00:02.000'), 2);
    assert.equal(parseSmilTime('01:02:03'), 3723);
    assert.equal(parseSmilTime(''), 0);
});

test('SMIL 解析：fragment/时间/音频相对路径', () => {
    const xml = `<?xml version="1.0"?>
<smil xmlns="http://www.w3.org/ns/SMIL"><body><seq>
<par><text src="chapter.xhtml#s1"/><audio src="../audio/a.mp3" clipBegin="0s" clipEnd="2.5s"/></par>
<par><text src="chapter.xhtml#s2"/><audio src="../audio/a.mp3" clipBegin="2.5s" clipEnd="5s"/></par>
</seq></body></smil>`;
    const pairs = parseSmil(xml, 'OEBPS/smil');
    assert.equal(pairs.length, 2);
    assert.deepEqual(pairs.map(p => p.frag), ['s1', 's2']);
    assert.deepEqual(pairs.map(p => p.begin), [0, 2.5]);
    assert.equal(pairs[0].audio, 'OEBPS/audio/a.mp3');
});

test('SMIL：没有 text 的 par 跳过，坏 XML 返回空', () => {
    assert.deepEqual(parseSmil('<smil><body><par><audio src="a.mp3"/></par></body></smil>', 'x'), []);
    assert.deepEqual(parseSmil('not xml', 'x'), []);
});
