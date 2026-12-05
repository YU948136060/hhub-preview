// formats/subtitle.js — ASS/SSA、LRC、SRT、VTT 纯解析（无 DOM）
// 从 HHub `static/js/social/preview/subtitle/subtitle_data.js` 迁入；Apache-2.0。
//
// 输出统一的 cue：{startMs, endMs, text, style?, speaker?}。
// 不做 ASS 的完整排版/特效：{\...} 覆盖标签、绘图、卡拉 OK 都剥掉，只保留可读文本；
// 时间轴演示与样式在 subtitle.js。解析失败返回空 cues 由调用方提示。
const MAX_CUES = 10000;

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function pad(n, w) { return String(n).padStart(w || 2, '0'); }

function decodeEntities(s) {
    return String(s || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(clamp(+d, 0, 0x10ffff)))
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(clamp(parseInt(h, 16), 0, 0x10ffff)))
        .replace(/&amp;/gi, '&');
}

function stripTags(s) {
    return decodeEntities(String(s || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?[^>]+>/g, ''));
}

function parseClock(v) {
    const m = /^\s*(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\s*$/.exec(String(v || ''));
    if (!m) return null;
    const ms = (+m[1] || 0) * 3600000 + (+m[2]) * 60000 + (+m[3]) * 1000
        + (m[4] ? +((m[4] + '00').slice(0, 3)) : 0);
    return ms;
}

function fmtTime(ms) {
    const t = Math.max(0, Math.round(Number(ms) || 0));
    const h = Math.floor(t / 3600000), m = Math.floor(t % 3600000 / 60000), s = Math.floor(t % 60000 / 1000);
    return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(t % 1000, 3)}`;
}

function timeText(ms) {
    const t = Math.max(0, Math.round(Number(ms) || 0));
    const h = Math.floor(t / 3600000), m = Math.floor(t % 3600000 / 60000), s = Math.floor(t % 60000 / 1000);
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function normalizeCues(cues) {
    const out = [];
    for (const c of cues) {
        const start = Math.max(0, Math.round(c.startMs || 0));
        let end = Math.round(c.endMs || 0);
        if (!(end > start)) end = start + 1000;
        const text = String(c.text == null ? '' : c.text).replace(/\r/g, '').trim();
        if (!text) continue;
        out.push(Object.assign({}, c, { startMs: start, endMs: end, text }));
        if (out.length >= MAX_CUES) break;
    }
    out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
    // LRC 没有显式结束时间：用下一句的起点补，最后一句留 5s
    for (let i = 0; i < out.length; i++) {
        if (out[i]._openEnd) {
            const next = out[i + 1];
            out[i].endMs = next ? Math.max(out[i].startMs + 300, next.startMs) : out[i].startMs + 5000;
        }
    }
    return out;
}

function durationOf(cues) {
    return cues.reduce((m, c) => Math.max(m, c.endMs), 0);
}

function parseSrt(text) {
    const blocks = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n{2,}/);
    const cues = [];
    for (const block of blocks) {
        const lines = block.split('\n');
        let ti = lines.findIndex(l => l.includes('-->'));
        if (ti < 0) continue;
        const tm = /^\s*(\S+)\s*-->\s*(\S+)/.exec(lines[ti]);
        if (!tm) continue;
        const start = parseClock(tm[1]), end = parseClock(tm[2]);
        if (start == null || end == null) continue;
        const body = lines.slice(ti + 1).join('\n');
        cues.push({ startMs: start, endMs: end, text: stripTags(body), id: (lines[0] || '').trim() });
    }
    if (!cues.length) throw new Error('SRT 里没有时间轴字幕');
    return { format: 'srt', cues: normalizeCues(cues), meta: {} };
}

function parseVtt(text) {
    const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const lines = src.split('\n');
    const cues = [];
    let i = 0, ident = '';
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { ident = ''; i++; continue; }
        if (/^WEBVTT/i.test(line) || /^NOTE\b/i.test(line) || /^STYLE\b/i.test(line) || /^REGION\b/i.test(line)) {
            i++;
            while (i < lines.length && lines[i].trim()) i++;
            continue;
        }
        if (line.includes('-->')) {
            const tm = /^\s*(\S+)\s*-->\s*(\S+)/.exec(line);
            const start = tm && parseClock(tm[1]), end = tm && parseClock(tm[2]);
            const body = [];
            i++;
            while (i < lines.length && lines[i].trim()) { body.push(lines[i]); i++; }
            if (start != null && end != null) {
                let t = body.join('\n');
                let speaker = '';
                const vm = /<v(?:\s+([^>]+))?>([\s\S]*?)<\/v>/i.exec(t);
                if (vm) { speaker = stripTags(vm[1] || '').trim(); t = t.replace(vm[0], vm[2]); }
                cues.push({ startMs: start, endMs: end, text: stripTags(t), id: ident, speaker });
            }
            ident = '';
            continue;
        }
        ident = line.trim();
        i++;
    }
    if (!cues.length) throw new Error('WebVTT 里没有时间轴字幕');
    return { format: 'vtt', cues: normalizeCues(cues), meta: { header: /^WEBVTT\s*(.*)$/im.exec(src)?.[1] || '' } };
}

function assColor(v) {
    const m = /&H([0-9A-Fa-f]{1,8})&?/.exec(String(v || ''));
    if (!m) return '';
    let hex = m[1];
    if (hex.length === 6) hex = '00' + hex;
    if (hex.length !== 8) return '';
    const a = parseInt(hex.slice(0, 2), 16), b = parseInt(hex.slice(2, 4), 16);
    const g = parseInt(hex.slice(4, 6), 16), r = parseInt(hex.slice(6, 8), 16);
    return a >= 254 ? '' : `rgba(${r},${g},${b},${(1 - a / 255).toFixed(3)})`;
}

function assTime(v) {
    const m = /^\s*(\d+):(\d{1,2}):(\d{2})[.:](\d{1,3})\s*$/.exec(String(v || ''));
    if (!m) return null;
    const frac = m[4].length === 2 ? +m[4] * 10 : +(m[4] + '00').slice(0, 3);
    return (+m[1]) * 3600000 + (+m[2]) * 60000 + (+m[3]) * 1000 + frac;
}

function splitAss(line, limit) {
    const out = [];
    let cur = '', n = 0;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === ',' && n < limit - 1) { out.push(cur); cur = ''; n++; }
        else cur += line[i];
    }
    out.push(cur);
    return out;
}

function parseAss(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const meta = { title: '', scriptType: '', playResX: 0, playResY: 0, styles: {} };
    let section = '', eventFormat = null;
    const cues = [];
    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith(';')) continue;
        const sm = /^\[(.+)\]$/.exec(line);
        if (sm) { section = sm[1].toLowerCase(); continue; }
        if (section === 'script info') {
            const m = /^([^:]+):(.*)$/.exec(line);
            if (m) {
                const k = m[1].trim().toLowerCase(), v = m[2].trim();
                if (k === 'title') meta.title = v;
                else if (k === 'scripttype') meta.scriptType = v;
                else if (k === 'playresx') meta.playResX = +v || 0;
                else if (k === 'playresy') meta.playResY = +v || 0;
            }
            continue;
        }
        if (section === 'v4+ styles' || section === 'v4 styles') {
            if (/^format\s*:/i.test(line)) { meta._styleFormat = line.slice(line.indexOf(':') + 1).split(',').map(s => s.trim().toLowerCase()); continue; }
            if (/^style\s*:/i.test(line)) {
                const vals = splitAss(line.slice(line.indexOf(':') + 1), 64);
                const fmt = meta._styleFormat || [];
                const st = {};
                fmt.forEach((k, i) => { st[k] = (vals[i] || '').trim(); });
                const name = st.name || '';
                if (name) {
                    meta.styles[name] = {
                        name,
                        font: st.fontname || '',
                        size: +st.fontsize || 0,
                        color: assColor(st.primarycolour),
                        outline: +st.outline || 0,
                        bold: String(st.bold) === '-1' || String(st.bold) === '1',
                        italic: String(st.italic) === '-1' || String(st.italic) === '1',
                        align: +st.alignment || 0,
                    };
                }
            }
            continue;
        }
        if (section === 'events') {
            if (/^format\s*:/i.test(line)) { eventFormat = line.slice(line.indexOf(':') + 1).split(',').map(s => s.trim().toLowerCase()); continue; }
            if (/^(dialogue|comment)\s*:/i.test(line)) {
                if (/^comment\s*:/i.test(line)) continue;
                const vals = splitAss(line.slice(line.indexOf(':') + 1), 64);
                const fmt = eventFormat || ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
                const ev = {};
                fmt.forEach((k, i) => { ev[k] = (vals[i] || '').trim(); });
                const start = assTime(ev.start), end = assTime(ev.end);
                if (start == null || end == null) continue;
                const style = meta.styles[ev.style] || null;
                const body = String(ev.text || '')
                    .replace(/\{[^}]*\}/g, '')
                    .replace(/\\[Nn]/g, '\n')
                    .replace(/\\h/g, ' ');
                cues.push({
                    startMs: start, endMs: end, text: body,
                    style, layer: +ev.layer || 0, styleName: ev.style || '',
                    speaker: ev.name || '', id: '',
                });
            }
        }
    }
    if (!cues.length) throw new Error('ASS/SSA 里没有 Dialogue 字幕');
    return { format: 'ass', cues: normalizeCues(cues), meta };
}

function parseLrc(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const meta = { title: '', artist: '', album: '', by: '', offset: 0 };
    const tagRe = /\[([a-zA-Z]+):([^\]]*)\]/g;
    // 标准 LRC 是 [mm:ss.xx]；少数播放器导出 [hh:mm:ss.xx]。分开匹配，避免把分钟当小时。
    const hmsRe = /\[(\d{1,3}):(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const mmssRe = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const map = new Map();
    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        // 先取 metadata；[00:12.34] 不会被 [a-z]+ 匹配
        let m, onlyMeta = true;
        tagRe.lastIndex = 0;
        while ((m = tagRe.exec(line))) {
            const k = m[1].toLowerCase();
            if (!['ti', 'ar', 'al', 'by', 'offset', 're', 've'].includes(k)) continue;
            onlyMeta = false;
            if (k === 'ti') meta.title = m[2].trim();
            else if (k === 'ar') meta.artist = m[2].trim();
            else if (k === 'al') meta.album = m[2].trim();
            else if (k === 'by') meta.by = m[2].trim();
            else if (k === 'offset') meta.offset = parseInt(m[2], 10) || 0;
        }
        const stamps = [];
        hmsRe.lastIndex = 0;
        while ((m = hmsRe.exec(line))) {
            const frac = m[4] ? +((m[4] + '00').slice(0, 3)) : 0;
            stamps.push((+m[1]) * 3600000 + (+m[2]) * 60000 + (+m[3]) * 1000 + frac);
        }
        mmssRe.lastIndex = 0;
        if (!stamps.length) {
            while ((m = mmssRe.exec(line))) {
                const frac = m[3] ? +((m[3] + '00').slice(0, 3)) : 0;
                stamps.push((+m[1]) * 60000 + (+m[2]) * 1000 + frac);
            }
        }
        if (!stamps.length) continue;
        onlyMeta = false;
        const body = line.replace(hmsRe, '').replace(mmssRe, '').replace(/<[^>]+>/g, '').trim();
        if (!body) continue;
        for (const t of stamps) {
            const key = t;
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(body);
        }
        void onlyMeta;
    }
    const cues = [...map.entries()].map(([t, texts]) => ({
        startMs: t + (meta.offset || 0),
        endMs: 0,
        text: texts.join('\n'),
        _openEnd: true,
        id: '',
    }));
    if (!cues.length) throw new Error('LRC 里没有带时间戳的歌词');
    delete meta._styleFormat;
    return { format: 'lrc', cues: normalizeCues(cues), meta };
}

export function parseSubtitle(text, name) {
    const src = String(text || '');
    const ext = String(name || '').toLowerCase().split('.').pop();
    if (ext === 'ass' || ext === 'ssa' || /^\[script info\]/im.test(src)) return parseAss(src);
    if (ext === 'lrc') return parseLrc(src);
    if (ext === 'vtt' || /^\s*WEBVTT/m.test(src)) return parseVtt(src);
    if (ext === 'srt' || /-->/.test(src)) return parseSrt(src);
    throw new Error('不认识的字幕/歌词格式（支持 ass/ssa/lrc/srt/vtt）');
}

export { fmtTime, timeText, parseClock, stripTags };
