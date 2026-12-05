// formats/mobi_b64.js — 二进制转 base64（图片/封面 data: URI 用）
export function base64(bytes) {
    if (!bytes || !bytes.length) return '';
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    if (typeof btoa === 'function') return btoa(s);
    /* Node 兜底（自测不走这里，但保持可 import） */
    return Buffer.from(s, 'binary').toString('base64');
}
export const api = { base64 };
