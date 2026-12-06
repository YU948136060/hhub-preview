// formats/mobi_progress.js — MOBI 阅读进度（只存节号 + 锚点，不存正文）
//
// 键带文件名与大小，避免同名不同文件互相覆盖；宿主可传 storage 覆盖 localStorage。
const PREFIX = 'hhub-preview:mobi:pos:v1:';

export function progressKey(rec) {
    const name = String(rec && (rec.key || rec.name) || 'book');
    const size = Number(rec && rec.size) || 0;
    return PREFIX + name + ':' + size;
}

export function readProgress(rec, storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return null;
    try {
        const raw = st.getItem(progressKey(rec));
        if (!raw) return null;
        const d = JSON.parse(raw);
        const section = Number(d && d.section);
        if (!Number.isFinite(section) || section < 0) return null;
        return {
            section: Math.floor(section),
            anchor: typeof d.anchor === 'string' ? d.anchor.slice(0, 120) : '',
            updated: Number(d.updated) || 0,
        };
    } catch (e) { return null; }
}

export function saveProgress(rec, section, anchor, storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return false;
    const s = Math.max(0, Math.floor(Number(section) || 0));
    try {
        st.setItem(progressKey(rec), JSON.stringify({
            section: s,
            anchor: typeof anchor === 'string' ? anchor.slice(0, 120) : '',
            updated: Date.now(),
        }));
        return true;
    } catch (e) { return false; }
}

export function clearProgress(rec, storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return;
    try { st.removeItem(progressKey(rec)); } catch (e) { /* ignore */ }
}
