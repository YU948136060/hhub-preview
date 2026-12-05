// formats/pdf_util.js — PDF 缩放/页码纯计算（可 Node 测）
// 从 HHub pdf_util.js 迁入；Apache-2.0。
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 3;

export function clampScale(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 1;
    return Math.max(MIN_SCALE, Math.min(MAX_SCALE, n));
}

export function fitScale(stageWidth, pageWidth, padding) {
    const w = Number(stageWidth) - (Number(padding) || 0);
    const pw = Number(pageWidth);
    if (!(w > 0) || !(pw > 0)) return 1;
    return clampScale(w / pw);
}

export function normalizePage(value, total) {
    const n = Math.round(Number(value));
    const t = Math.max(1, Math.floor(Number(total) || 1));
    return Math.max(1, Math.min(t, Number.isFinite(n) ? n : 1));
}

export function zoomPercent(scale) {
    return Math.round(clampScale(scale) * 100) + '%';
}
