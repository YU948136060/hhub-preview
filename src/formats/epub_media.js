// formats/epub_media.js — EPUB Media Overlays（SMIL）解析与播放/同步高亮
//
// 纯解析（parseSmilTime / parseSmil）可在 Node 测试；createMediaOverlay 负责
// 音频、timeupdate 高亮和点句跳转，需要真 DOM/iframe。
import { parseXml, childOf, attrOf, findAll } from './xml.js';

/** `0s` / `1.5s` / `250ms` / `00:00:02.000` → 秒 */
export function parseSmilTime(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return 0;
    if (/ms$/i.test(t)) return (parseFloat(t) || 0) / 1000;
    if (/s$/i.test(t)) return parseFloat(t) || 0;
    const parts = t.split(':').map(x => parseFloat(x) || 0);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parseFloat(t) || 0;
}

function dirOf(p) {
    const a = String(p || '').split('/');
    a.pop();
    return a.join('/');
}
function join(base, rel) {
    if (!rel) return base;
    if (/^[a-z]+:/i.test(rel) || rel[0] === '/') return rel;
    const out = String(base || '').split('/').filter(Boolean);
    for (const seg of String(rel).split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') out.pop(); else out.push(seg);
    }
    return out.join('/');
}

/** SMIL → [{frag, begin, end, audio}]；audio 路径相对 SMIL 文件。 */
export function parseSmil(xmlText, smilDir) {
    const root = parseXml(xmlText);
    if (!root) return [];
    const out = [];
    const pars = findAll(root, 'par');
    for (let i = 0; i < pars.length; i++) {
        const par = pars[i];
        const t = childOf(par, 'text');
        const a = childOf(par, 'audio');
        if (!t) continue;
        const src = attrOf(t, 'src') || '';
        const hashAt = src.indexOf('#');
        const frag = hashAt >= 0 ? src.slice(hashAt + 1) : '';
        const begin = a ? parseSmilTime(attrOf(a, 'clipBegin')) : 0;
        let end = a ? parseSmilTime(attrOf(a, 'clipEnd')) : 0;
        if (!end || end <= begin) end = begin + 5;
        out.push({
            frag: frag || ('mo-' + i),
            begin, end,
            audio: a ? join(smilDir, attrOf(a, 'src') || '') : '',
        });
    }
    return out;
}

const AUDIO_TYPES = {
    mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac',
    ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
    wav: 'audio/wav', flac: 'audio/flac',
};

export function createMediaOverlay({ audio, frame, moBtn, foot, zip }) {
    let pairs = [];
    let active = -1;
    let token = 0;
    let audioUrl = '';

    function revokeAudioUrl() {
        if (!audioUrl) return;
        try { URL.revokeObjectURL(audioUrl); } catch (e) {}
        audioUrl = '';
    }

    function stop() {
        token++;
        pairs = [];
        active = -1;
        try { audio.pause(); } catch (e) {}
        audio.removeAttribute('src');
        revokeAudioUrl();
        moBtn.hidden = true;
        moBtn.textContent = '播放';
        moBtn.disabled = false;
        if (frame.dataset) frame.dataset.moPairs = '0';
    }

    function clear() {
        try {
            const d = frame.contentDocument;
            if (d) d.querySelectorAll('.epub-mo-active').forEach(n => n.classList.remove('epub-mo-active'));
        } catch (e) {}
        active = -1;
    }

    function highlightAt(t) {
        let hit = -1;
        for (let i = 0; i < pairs.length; i++) {
            if (t >= pairs[i].begin && t < pairs[i].end) { hit = i; break; }
        }
        if (hit === active) return;
        clear();
        if (hit < 0) return;
        active = hit;
        try {
            const d = frame.contentDocument;
            const node = d && d.getElementById(pairs[hit].frag);
            if (node) {
                node.classList.add('epub-mo-active');
                if (!audio.paused && node.scrollIntoView) node.scrollIntoView({ block: 'center' });
            }
        } catch (e) {}
    }

    function seekTo(sec) {
        if (!audio.src) return;
        const apply = function () { try { audio.currentTime = sec; } catch (e) {} };
        if (audio.readyState >= 1) apply();
        else audio.addEventListener('loadedmetadata', apply, { once: true });
        highlightAt(sec);
        if (audio.paused) {
            const p = audio.play();
            if (p && p.catch) p.catch(() => {});
        }
    }

    audio.addEventListener('timeupdate', () => highlightAt(audio.currentTime));
    audio.addEventListener('playing', () => { moBtn.textContent = '暂停'; moBtn.disabled = false; });
    audio.addEventListener('pause', () => { if (!audio.ended) moBtn.textContent = '播放'; });
    audio.addEventListener('ended', () => { clear(); moBtn.textContent = '播放'; });
    audio.addEventListener('error', () => {
        const code = audio.error ? audio.error.code : 0;
        moBtn.textContent = '音频不可用';
        moBtn.disabled = true;
        moBtn.title = '音频加载/解码失败（错误码 ' + code + '）';
        foot.textContent = 'EPUB：媒体叠加音频无法解码（'
            + (audio.dataset.moName || '音频') + '，错误码 ' + code + '；仅显示文字）';
    });

    moBtn.addEventListener('click', () => {
        if (!pairs.length) return;
        if (audio.paused) {
            const p = audio.play();
            if (p && p.catch) {
                p.catch(err => {
                    if (err && err.name === 'NotAllowedError') { moBtn.textContent = '点「播放」开始'; return; }
                    moBtn.textContent = '音频不可用';
                    moBtn.disabled = true;
                });
            }
        } else {
            audio.pause();
        }
    });

    async function setup(ch) {
        try {
            stop();
            if (!ch || !ch.overlay) return;
            const my = ++token;
            const smil = await zip.text(ch.overlay);
            if (!smil || my !== token) return;
            const parsed = parseSmil(smil, dirOf(ch.overlay));
            if (!parsed.length || my !== token) return;
            pairs = parsed;
            if (frame.dataset) frame.dataset.moPairs = String(parsed.length);
            const first = parsed.find(p => !!p.audio);
            if (!first) return;
            const name = zip.find(first.audio);
            if (!name) return;
            const buf = await zip.bytes(name);
            if (my !== token) return;
            const ext = (String(first.audio).split('.').pop() || '').toLowerCase();
            audio.dataset.moName = String(first.audio).split('/').pop();
            revokeAudioUrl();
            audioUrl = URL.createObjectURL(new Blob([buf], { type: AUDIO_TYPES[ext] || 'audio/mpeg' }));
            audio.src = audioUrl;
            moBtn.disabled = false;
            moBtn.hidden = false;
            moBtn.textContent = '播放';
        } catch (e) { /* overlay 失败不影响正文 */ }
    }

    return { setup, stop, seekTo, clear, pairs: () => pairs };
}
