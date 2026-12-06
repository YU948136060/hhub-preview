import test from 'node:test';
import assert from 'node:assert/strict';
import { progressKey, readProgress, saveProgress, clearProgress } from '../src/formats/mobi_progress.js';

function memoryStorage() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
    };
}

test('进度键带文件名 + 大小，同名不同大小不互相覆盖', () => {
    const a = progressKey({ name: 'book.mobi', size: 10 });
    const b = progressKey({ name: 'book.mobi', size: 11 });
    assert.notEqual(a, b);
    assert.match(a, /book\.mobi:10$/);
});

test('保存/读取/清除进度', () => {
    const st = memoryStorage();
    const rec = { name: 'book.mobi', size: 10 };
    assert.equal(readProgress(rec, st), null);
    assert.equal(saveProgress(rec, 3, 'anchor-1', st), true);
    assert.deepEqual(readProgress(rec, st), { section: 3, anchor: 'anchor-1', updated: readProgress(rec, st).updated });
    clearProgress(rec, st);
    assert.equal(readProgress(rec, st), null);
});

test('非法 section 读取为 null，保存时钳到 >= 0', () => {
    const st = memoryStorage();
    const rec = { name: 'x', size: 1 };
    st.setItem(progressKey(rec), JSON.stringify({ section: -2 }));
    assert.equal(readProgress(rec, st), null);
    st.setItem(progressKey(rec), JSON.stringify({ section: 'abc' }));
    assert.equal(readProgress(rec, st), null);
    saveProgress(rec, -5, '', st);
    assert.equal(readProgress(rec, st).section, 0);
});

test('storage 不可用不抛异常', () => {
    const rec = { name: 'x', size: 1 };
    assert.equal(readProgress(rec, {}), null);
    assert.equal(saveProgress(rec, 1, '', {}), false);
    clearProgress(rec, {});
});
