import test from 'node:test';
import assert from 'node:assert/strict';
import { previewKind, extOf, baseName, isCodeName, formatBytes } from '../src/classify.js';

test('扩展名/文件名基础', () => {
    assert.equal(extOf('a/b/README.MD'), 'md');
    assert.equal(extOf('noext'), '');
    assert.equal(baseName('a/b/c.txt'), 'c.txt');
    assert.equal(isCodeName('.env'), true);
    assert.equal(isCodeName('CMakeLists.txt'), true);
    assert.equal(isCodeName('requirements-dev.txt'), true);
    assert.equal(isCodeName('photo.png'), false);
    assert.match(formatBytes(1536), /1\.5 KB/);
});

test('图片/音视频/压缩包分类', () => {
    assert.equal(previewKind('a.PNG').kind, 'image');
    assert.equal(previewKind('a.svg').kind, 'image');
    assert.equal(previewKind('a.mp4').kind, 'video');
    assert.equal(previewKind('a.mp3').kind, 'audio');
    assert.equal(previewKind('a.tar.gz').kind, 'archive');
    assert.equal(previewKind('a.cbz').kind, 'comic');
    assert.equal(previewKind('a.pdf').kind, 'pdf');
    assert.equal(previewKind('a.glb').kind, 'model');
    assert.equal(previewKind('a.stl').kind, 'model');
    assert.equal(previewKind('a.ply').kind, 'model');
    assert.equal(previewKind('a.fbx').kind, 'model');
    assert.equal(previewKind('a.3mf').kind, 'model');
    assert.equal(previewKind('a.mobi').kind, 'mobi');
    assert.equal(previewKind('a.azw3').kind, 'mobi');
    assert.equal(previewKind('a.epub').kind, 'epub');
    assert.equal(previewKind('a.webarchive').kind, 'webarchive');
});

test('文档/结构化/代码分类', () => {
    assert.equal(previewKind('README.md').kind, 'markdown');
    assert.equal(previewKind('data.json').kind, 'json');
    assert.equal(previewKind('data.yaml', 'text').kind, 'code');
    assert.equal(previewKind('a.rs').kind, 'code');
    assert.equal(previewKind('.env').kind, 'code');
    assert.equal(previewKind('notes.txt').kind, 'text');
    assert.equal(previewKind('a.geojson').kind, 'geojson');
    assert.equal(previewKind('a.ipynb').kind, 'notebook');
    assert.equal(previewKind('a.fb2').kind, 'fb2');
    assert.equal(previewKind('a.ofd').kind, 'ofd');
    assert.equal(previewKind('a.ttf').kind, 'font');
    assert.equal(previewKind('a.woff2').kind, 'font');
    assert.equal(previewKind('a.tiff').kind, 'raster');
    assert.equal(previewKind('a.icns').kind, 'raster');
    assert.equal(previewKind('a.sqlite').kind, 'db');
    assert.equal(previewKind('a.pdf').kind, 'pdf');
    assert.equal(previewKind('a.glb').kind, 'model');
    assert.equal(previewKind('a.stl').kind, 'model');
    assert.equal(previewKind('a.ply').kind, 'model');
    assert.equal(previewKind('a.fbx').kind, 'model');
    assert.equal(previewKind('a.3mf').kind, 'model');
    assert.equal(previewKind('a.mobi').kind, 'mobi');
    assert.equal(previewKind('a.azw3').kind, 'mobi');
    assert.equal(previewKind('a.epub').kind, 'epub');
    assert.equal(previewKind('a.db').kind, 'db');
    assert.equal(previewKind('a.xlsx').kind, 'sheet');
    assert.equal(previewKind('a.csv').kind, 'sheet');
    assert.equal(previewKind('a.musicxml').kind, 'musicxml');
    assert.equal(previewKind('a.mxl').kind, 'musicxml');
    assert.equal(previewKind('a.ics').kind, 'calendar');
    assert.equal(previewKind('a.vcf').kind, 'calendar');
    assert.equal(previewKind('a.srt').kind, 'subtitle');
    assert.equal(previewKind('a.lrc').kind, 'subtitle');
    assert.equal(previewKind('a.ass').kind, 'subtitle');
    assert.equal(previewKind('mystery.bin').kind, 'hex');
});

test('服务端 fileType 兜底', () => {
    assert.equal(previewKind('blob', 'image').kind, 'image');
    assert.equal(previewKind('blob', 'video').kind, 'video');
    assert.equal(previewKind('blob', 'audio').kind, 'audio');
    assert.equal(previewKind('blob', 'archive').kind, 'archive');
    assert.equal(previewKind('blob', 'text').kind, 'text');
});
