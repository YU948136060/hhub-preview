import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseFont } from '../formats/font.js';

const MAX_BYTES = 40 * 1024 * 1024;

function row(label, value) {
    if (value == null || value === '') return null;
    const d = el('div', 'hpv-font-row');
    d.appendChild(el('span', 'hpv-font-label', label));
    d.appendChild(el('span', 'hpv-font-value', String(value)));
    return d;
}

export const font = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('字体超过 40MB，不预览');
        const meta = await parseFont(new Uint8Array(await ctx.rec.blob.arrayBuffer()));
        if (meta.error) throw new Error(meta.error);
        const family = 'hpv-font-' + Math.random().toString(36).slice(2);
        const url = URL.createObjectURL(ctx.rec.blob);
        let face = null;
        let sampleFont = 'sans-serif';
        try {
            face = new FontFace(family, 'url("' + url + '")');
            await face.load();
            document.fonts.add(face);
            sampleFont = '"' + family + '", sans-serif';
        } catch (e) { /* 渲染失败仍展示元数据 */ }

        const wrap = el('div', 'hpv-font');
        const head = el('div', 'hpv-font-head');
        head.appendChild(el('h2', 'hpv-font-name', meta.family || meta.fullName || ctx.rec.name));
        const badges = el('div', 'hpv-font-badges');
        badges.appendChild(el('span', 'hpv-font-badge', String(meta.container || '').toUpperCase()));
        if (meta.subfamily) badges.appendChild(el('span', '', meta.subfamily));
        badges.appendChild(el('span', '', formatBytes(ctx.rec.blob.size)));
        head.appendChild(badges);
        wrap.appendChild(head);

        if (meta.note) wrap.appendChild(el('div', 'hpv-font-note', meta.note));
        const info = el('div', 'hpv-font-info');
        [row('全名', meta.fullName), row('PostScript', meta.postScript), row('版本', meta.version),
            row('单位/em', meta.unitsPerEm), row('字形数', meta.numGlyphs),
            row('码位', meta.codepoints), row('汉字覆盖', meta.cjk), row('表数', meta.tables)]
            .forEach(x => { if (x) info.appendChild(x); });
        wrap.appendChild(info);

        const stage = el('div', 'hpv-font-stage');
        const sample = el('div', 'hpv-font-sample');
        sample.style.fontFamily = sampleFont;
        sample.appendChild(el('div', 'hpv-font-s1', 'HHub Preview 字体预览'));
        sample.appendChild(el('div', 'hpv-font-s2', '0123456789 ABC abc @#$%&'));
        sample.appendChild(el('div', 'hpv-font-s3', meta.cjk > 0 ? '汉字字体预览：天地玄黄，宇宙洪荒。' : '汉字回退预览：当前字体无汉字覆盖'));
        stage.appendChild(sample);
        wrap.appendChild(stage);
        ctx.root.appendChild(wrap);
        ctx.setFoot('字体 · ' + (meta.family || '未知') + ' · ' + String(meta.container || '').toUpperCase()
            + (meta.unsupported ? ' · 容器已识别，元数据未解析' : ''));
        return function () {
            try { if (face) document.fonts.delete(face); } catch (e) { /* ignore */ }
            URL.revokeObjectURL(url);
        };
    },
};

export default font;
