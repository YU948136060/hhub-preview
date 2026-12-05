import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quoteIdent, isReadOnlySql, formatCell, imageMime, hexDump, MAX_ROWS } from '../src/formats/db_data.js';
import { isSqliteHeader } from '../src/formats/sqlite.js';

test('SQL 标识符与只读判断', () => {
    assert.equal(quoteIdent('a"b'), '"a""b"');
    assert.equal(isReadOnlySql('SELECT 1'), true);
    assert.equal(isReadOnlySql('  -- x\n /* y */ WITH t AS (SELECT 1) SELECT * FROM t'), true);
    assert.equal(isReadOnlySql('PRAGMA page_count'), true);
    assert.equal(isReadOnlySql('INSERT INTO t VALUES (1)'), false);
    assert.equal(isReadOnlySql(''), false);
    assert.equal(MAX_ROWS, 200);
});

test('单元格格式化 / BLOB', () => {
    assert.equal(formatCell(null).kind, 'null');
    assert.equal(formatCell(42).text, '42');
    assert.equal(formatCell('x'.repeat(400)).text.endsWith('…'), true);
    const b = new Uint8Array([1, 2, 3]);
    const c = formatCell(b);
    assert.equal(c.kind, 'blob');
    assert.equal(c.bytes, b);
    assert.match(c.text, /BLOB 3 B/);
});

test('图片魔数与十六进制', () => {
    assert.equal(imageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
    assert.equal(imageMime(new Uint8Array([0xff, 0xd8, 0xff])), 'image/jpeg');
    assert.equal(imageMime(new Uint8Array([1, 2])), '');
    assert.match(hexDump(new Uint8Array([0x41, 0x42]), 16), /41 42/);
});

test('SQLite 文件头', () => {
    const fixture = new Uint8Array(readFileSync(new URL('./fixtures/db/demo.sqlite', import.meta.url)));
    assert.equal(isSqliteHeader(fixture), true);
    assert.equal(isSqliteHeader(new Uint8Array([1, 2, 3])), false);
});
