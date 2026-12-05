import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMusicXml } from '../src/formats/musicxml.js';
import { parseXml, textOf, childOf } from '../src/formats/xml.js';

const xml = readFileSync(new URL('./fixtures/musicxml/sample.musicxml', import.meta.url), 'utf8');
const score = parseMusicXml(xml);

test('MusicXML 标题/作曲/声部/小节/音符统计', () => {
    assert.equal(score.title, 'MusicXML 测试');
    assert.equal(score.composer, '测试作曲');
    assert.equal(score.parts.length, 1);
    assert.equal(score.parts[0].name, '钢琴');
    assert.equal(score.measures, 2);
    assert.equal(score.totalNotes, 6);
});

test('音高/时值/歌词/休止/和弦', () => {
    const n1 = score.parts[0].measures[0].notes;
    assert.deepEqual(n1.map(n => n.pitch), ['C4', 'D4', 'E4']);
    assert.equal(n1[0].lyric, '你');
    assert.equal(n1[1].lyric, '好');
    assert.equal(n1[2].duration, 4);
    const n2 = score.parts[0].measures[1].notes;
    assert.equal(n2[0].rest, true);
    assert.equal(n2[0].pitch, 'Rest');
    assert.equal(n2[1].pitch, 'F#4');
    assert.equal(n2[2].chord, true);
    assert.equal(n2[2].pitch, 'A4');
});

test('XML 子集：命名空间 localName / 实体 / CDATA', () => {
    const root = parseXml('<?xml version="1.0"?><a:x xmlns:a="u"><a:name>A&amp;B</a:name><![CDATA[<raw>]]></a:x>');
    assert.equal(root.name, 'x');
    assert.equal(textOf(childOf(root, 'name'), 'name') || '', '');
    assert.equal(childOf(root, 'name').text, 'A&B');
    assert.match(root.text, /<raw>/);
});

test('非法 MusicXML 明确报错', () => {
    assert.throws(() => parseMusicXml(''), /为空/);
    assert.throws(() => parseMusicXml('<foo/>'), /不是 MusicXML/);
    assert.throws(() => parseMusicXml('<score-partwise></score-partwise>'), /没有 part/);
});
