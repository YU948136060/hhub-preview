import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSubtitle, timeText } from '../src/formats/subtitle.js';

const read = (n) => readFileSync(new URL(`./fixtures/subtitle/${n}`, import.meta.url), 'utf8');

test('SRT：时间轴、标签剥离、实体解码', () => {
    const d = parseSubtitle(read('sample.srt'), 'sample.srt');
    assert.equal(d.format, 'srt');
    assert.equal(d.cues.length, 2);
    assert.equal(d.cues[0].startMs, 1000);
    assert.equal(d.cues[0].endMs, 3000);
    assert.equal(d.cues[0].text, '第一句 斜体');
    assert.match(d.cues[1].text, /带换行 & 实体/);
});

test('WebVTT：cue id 与 <v> speaker', () => {
    const d = parseSubtitle(read('sample.vtt'), 'sample.vtt');
    assert.equal(d.format, 'vtt');
    assert.equal(d.cues.length, 2);
    assert.equal(d.cues[0].speaker, '旁白');
    assert.equal(d.cues[0].text, '第一句');
    assert.equal(d.cues[1].id, 'cue-2');
});

test('ASS/SSA：Dialogue、\\N 换行、样式/说话人', () => {
    const d = parseSubtitle(read('sample.ass'), 'sample.ass');
    assert.equal(d.format, 'ass');
    assert.equal(d.cues.length, 2);
    assert.equal(d.cues[0].text, '第一句\n第二行');
    assert.equal(d.cues[1].text, '强调文本');
    assert.equal(d.cues[1].speaker, '旁白');
    assert.equal(d.cues[0].style.color, 'rgba(255,255,255,1.000)');
    assert.equal(d.meta.title, '测试字幕');
});

test('LRC：offset、多时间戳、结束时间补全', () => {
    const d = parseSubtitle(read('sample.lrc'), 'sample.lrc');
    assert.equal(d.format, 'lrc');
    assert.equal(d.cues.length, 4);
    assert.equal(d.cues[0].startMs, 1500);
    assert.equal(d.cues[0].text, '第一句');
    assert.equal(d.cues[1].text, '重复句');
    assert.equal(d.cues[2].startMs, 5500);
    assert.equal(d.cues[3].startMs, 7750);
    assert.ok(d.cues[0].endMs > d.cues[0].startMs);
    assert.ok(d.cues[3].endMs >= d.cues[3].startMs + 1000);
    assert.equal(d.meta.artist, '测试歌手');
    assert.equal(d.meta.offset, 500);
});

test('格式探测与未知格式', () => {
    assert.equal(parseSubtitle('1\n00:00:01,000 --> 00:00:02,000\nx', 'x.txt').format, 'srt');
    assert.throws(() => parseSubtitle('hello', 'x.txt'), /不认识/);
    assert.equal(timeText(65000), '1:05');
});
