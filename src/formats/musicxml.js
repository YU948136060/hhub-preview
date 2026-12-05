// formats/musicxml.js — MusicXML 结构解析（无 DOM）
// 从 HHub musicxml_data.js 迁入；Apache-2.0。
import { parseXml, childOf, childrenOf, attrOf, textOf } from './xml.js';

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const ALTER = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };

function pitchName(p) {
    if (!p) return 'Rest';
    const step = textOf(p, 'step').toUpperCase() || 'C';
    const oct = textOf(p, 'octave') || '4';
    const alter = textOf(p, 'alter') || '0';
    return step + (ALTER[alter] != null ? ALTER[alter] : '') + oct;
}
function parseNote(n) {
    const p = childOf(n, 'pitch');
    const rest = !!childOf(n, 'rest');
    const type = textOf(n, 'type');
    const dur = textOf(n, 'duration');
    const lyricNode = childOf(n, 'lyric');
    const lyric = lyricNode ? textOf(lyricNode, 'text') : '';
    return {
        rest, pitch: rest ? 'Rest' : pitchName(p),
        duration: Number(dur) || 0, type: type || '',
        chord: !!childOf(n, 'chord'), voice: textOf(n, 'voice') || '1',
        lyric: lyric, staff: textOf(n, 'staff') || '1',
    };
}
function parseMeasure(m) {
    const notes = [];
    for (const n of childrenOf(m, 'note')) notes.push(parseNote(n));
    return { number: attrOf(m, 'number') || '', notes };
}
function parsePart(part, name) {
    return {
        id: attrOf(part, 'id'), name: name || attrOf(part, 'id') || '声部',
        measures: childrenOf(part, 'measure').map(parseMeasure),
    };
}

/** @returns {{title:string,composer:string,parts:Array,totalNotes:number,measures:number}} */
export function parseMusicXml(text) {
    const root = parseXml(text);
    if (!root) throw new Error('MusicXML 为空');
    if (root.name !== 'score-partwise' && root.name !== 'score-timewise') {
        throw new Error('不是 MusicXML（缺少 score-partwise）');
    }
    const work = childOf(root, 'work');
    const title = (work ? textOf(work, 'work-title') : '') || textOf(root, 'movement-title') || '未命名乐谱';
    const ident = childOf(root, 'identification');
    let composer = '';
    if (ident) {
        for (const c of childrenOf(ident, 'creator')) {
            if ((attrOf(c, 'type') || '').toLowerCase() === 'composer') { composer = c.text.trim(); break; }
        }
    }
    const names = {};
    const pl = childOf(root, 'part-list');
    if (pl) {
        for (const sp of childrenOf(pl, 'score-part')) names[attrOf(sp, 'id')] = textOf(sp, 'part-name');
    }
    const parts = childrenOf(root, 'part').map(function (p) { return parsePart(p, names[attrOf(p, 'id')]); });
    if (!parts.length) throw new Error('MusicXML 里没有 part');
    let total = 0, measures = 0;
    parts.forEach(function (p) {
        measures = Math.max(measures, p.measures.length);
        p.measures.forEach(function (m) { total += m.notes.length; });
    });
    return { title, composer, parts, totalNotes: total, measures };
}

export const api = { parseMusicXml };
