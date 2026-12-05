import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { typedBlob } from '../mime.js';

export const audio = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const url = URL.createObjectURL(typedBlob(ctx.rec.blob, ctx.rec.name));
        const node = el('audio', 'hpv-audio');
        node.controls = true;
        node.preload = 'metadata';
        node.src = url;
        ctx.root.appendChild(node);
        ctx.setFoot('音频 · ' + formatBytes(ctx.rec.size || ctx.rec.blob.size));
        return () => {
            node.pause();
            node.removeAttribute('src');
            node.load();
            URL.revokeObjectURL(url);
        };
    },
};

export default audio;
