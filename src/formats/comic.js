// formats/comic.js — CBZ 页面列表纯逻辑（无 DOM）
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'];

export function comicPages(names) {
    const out = [];
    const seen = new Set();
    for (const n of names || []) {
        const s = String(n || '').replace(/\\/g, '/');
        if (!s || s.endsWith('/')) continue;
        const i = s.lastIndexOf('.');
        if (i < 0) continue;
        const ext = s.slice(i + 1).toLowerCase();
        if (IMAGE_EXTS.indexOf(ext) < 0) continue;
        if (seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    out.sort(function (a, b) {
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
    return out;
}

export function comicMime(name) {
    const e = String(name || '').toLowerCase().split('.').pop();
    if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
    if (e === 'gif') return 'image/gif';
    if (e === 'webp') return 'image/webp';
    if (e === 'avif') return 'image/avif';
    return 'image/png';
}
