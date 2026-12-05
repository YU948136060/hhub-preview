import { text } from './text.js';

// 代码先复用文本渲染；宿主可用 opts.highlight 接入高亮，或 register('code', …) 覆盖。
export const code = {
    render(ctx) {
        return text.render({ ...ctx, kind: 'code' });
    },
};

export default code;
