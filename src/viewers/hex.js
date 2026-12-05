import { el, MAX_HEX_BYTES } from '../dom.js';
import { formatBytes } from '../classify.js';

function hexLine(bytes, off, len) {
    let hex = '';
    let ascii = '';
    for (let i = 0; i < 16; i++) {
        if (i < len) {
            const b = bytes[off + i];
            hex += b.toString(16).padStart(2, '0') + ' ';
            ascii += b >= 32 && b < 127 ? String.fromCharCode(b) : '.';
        } else {
            hex += '   ';
        }
        if (i === 7) hex += ' ';
    }
    return off.toString(16).padStart(8, '0') + '  ' + hex + ' |' + ascii + '|';
}

export const hex = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const buf = await ctx.rec.blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const shown = Math.min(bytes.length, MAX_HEX_BYTES);
        const pre = el('pre', 'hpv-text hpv-hex');
        const lines = [];
        for (let off = 0; off < shown; off += 16) lines.push(hexLine(bytes, off, Math.min(16, shown - off)));
        pre.textContent = lines.join('\n');
        ctx.root.appendChild(pre);
        ctx.setFoot('十六进制 · ' + formatBytes(bytes.length)
            + (shown < bytes.length ? ' · 只显示前 ' + formatBytes(shown) : ''));
    },
};

export default hex;
