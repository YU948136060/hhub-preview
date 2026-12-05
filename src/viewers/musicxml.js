import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseMusicXml } from '../formats/musicxml.js';

const MAX_BYTES = 20 * 1024 * 1024;

function noteChip(n) {
    const chip = el('span', 'hpv-mxml-note' + (n.rest ? ' is-rest' : '') + (n.chord ? ' is-chord' : ''));
    chip.appendChild(el('span', 'hpv-mxml-pitch', n.pitch));
    if (n.type) chip.appendChild(el('span', 'hpv-mxml-type', n.type));
    if (n.lyric) chip.appendChild(el('span', 'hpv-mxml-lyric', n.lyric));
    chip.title = [n.pitch, n.type, n.duration + ' divisions', n.lyric ? '歌词 ' + n.lyric : ''].filter(Boolean).join(' · ');
    return chip;
}

export const musicxml = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('MusicXML 超过 20MB，不预览');
        const score = parseMusicXml(await ctx.rec.blob.text());
        const wrap = el('div', 'hpv-mxml');
        const head = el('div', 'hpv-mxml-head');
        head.appendChild(el('h2', 'hpv-mxml-title', score.title));
        const meta = el('div', 'hpv-mxml-meta', score.parts.length + ' 个声部 · '
            + score.measures + ' 小节 · ' + score.totalNotes + ' 个音符');
        if (score.composer) meta.appendChild(el('span', '', ' · 作曲 ' + score.composer));
        head.appendChild(meta);
        wrap.appendChild(head);

        for (const part of score.parts) {
            const box = el('section', 'hpv-mxml-part');
            box.appendChild(el('div', 'hpv-mxml-part-name', part.name));
            const grid = el('div', 'hpv-mxml-measures');
            for (const m of part.measures) {
                const card = el('div', 'hpv-mxml-measure');
                card.appendChild(el('span', 'hpv-mxml-bar', '第 ' + (m.number || '?') + ' 小节'));
                const line = el('div', 'hpv-mxml-notes');
                m.notes.forEach(n => line.appendChild(noteChip(n)));
                card.appendChild(line);
                grid.appendChild(card);
            }
            box.appendChild(grid);
            wrap.appendChild(box);
        }
        ctx.root.appendChild(wrap);
        ctx.setFoot('MusicXML · ' + score.title + ' · ' + score.totalNotes + ' 个音符 · '
            + formatBytes(ctx.rec.blob.size));
    },
};

export default musicxml;
