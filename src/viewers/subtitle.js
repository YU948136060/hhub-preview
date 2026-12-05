import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseSubtitle, timeText } from '../formats/subtitle.js';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_RENDER = 3000;
const LABEL = { ass: 'ASS/SSA', lrc: 'LRC', srt: 'SRT', vtt: 'WebVTT' };

function dur(ms) {
    const t = Math.max(0, Math.round(ms || 0));
    const h = Math.floor(t / 3600000);
    const m = Math.floor(t % 3600000 / 60000);
    const s = Math.floor(t % 60000 / 1000);
    return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

export const subtitle = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('字幕超过 20MB，不预览');
        const text = await ctx.rec.blob.text();
        const data = parseSubtitle(text, ctx.rec.name);
        const all = data.cues || [];
        if (!all.length) throw new Error('没有可显示的字幕');
        const cues = all.slice(0, MAX_RENDER);
        const duration = Math.max(1, cues[cues.length - 1].endMs || 1);

        const wrap = el('div', 'hpv-sub');
        const head = el('div', 'hpv-sub-head');
        const meta = data.meta || {};
        head.appendChild(el('div', 'hpv-sub-title', meta.title || meta.artist || ctx.rec.name));
        const badges = el('div', 'hpv-sub-badges');
        badges.appendChild(el('span', 'hpv-sub-badge', LABEL[data.format] || String(data.format || '').toUpperCase()));
        badges.appendChild(el('span', '', cues.length + ' 条 · ' + dur(duration)));
        if (meta.artist) badges.appendChild(el('span', '', meta.artist + (meta.album ? ' · ' + meta.album : '')));
        head.appendChild(badges);
        wrap.appendChild(head);

        const stage = el('div', 'hpv-sub-stage');
        const caption = el('div', 'hpv-sub-caption');
        stage.appendChild(caption);
        wrap.appendChild(stage);

        const controls = el('div', 'hpv-sub-controls');
        const play = el('button', 'hpv-sub-play', '▶ 播放时间轴');
        play.type = 'button';
        const reset = el('button', 'hpv-btn', '回开头');
        reset.type = 'button';
        const speed = el('select', 'hpv-sub-speed');
        [0.5, 1, 1.5, 2].forEach(function (v) {
            const o = document.createElement('option');
            o.value = String(v); o.textContent = v + '×'; if (v === 1) o.selected = true;
            speed.appendChild(o);
        });
        const range = document.createElement('input');
        range.type = 'range'; range.className = 'hpv-sub-range';
        range.min = '0'; range.max = String(duration); range.step = '10'; range.value = '0';
        const clock = el('span', 'hpv-sub-clock', '0:00 / ' + dur(duration));
        controls.append(play, reset, speed, range, clock);
        wrap.appendChild(controls);

        const note = el('div', 'hpv-sub-note', '没有音频文件：播放只推进时间轴；点击条目可跳转。');
        wrap.appendChild(note);

        const list = el('div', 'hpv-sub-list');
        const rows = cues.map(function (c, i) {
            const row = el('button', 'hpv-sub-cue');
            row.type = 'button';
            row.dataset.i = String(i);
            row.appendChild(el('span', 'hpv-sub-time', timeText(c.startMs)));
            row.appendChild(el('span', 'hpv-sub-text', c.text));
            row.addEventListener('click', function () {
                t = c.startMs;
                renderAt(t);
            });
            list.appendChild(row);
            return row;
        });
        wrap.appendChild(list);
        ctx.root.appendChild(wrap);

        let t = 0;
        let playing = false;
        let raf = 0;
        let last = 0;
        let speedValue = 1;
        let active = -1;

        function cueAt(ms) {
            for (let i = cues.length - 1; i >= 0; i--) {
                if (ms >= cues[i].startMs && ms < cues[i].endMs) return i;
            }
            return -1;
        }

        function renderAt(ms) {
            t = Math.max(0, Math.min(duration, ms));
            range.value = String(t);
            clock.textContent = timeText(t) + ' / ' + dur(duration);
            const idx = cueAt(t);
            if (idx !== active) {
                if (active >= 0 && rows[active]) rows[active].classList.remove('is-active');
                active = idx;
                if (active >= 0 && rows[active]) rows[active].classList.add('is-active');
            }
            caption.textContent = idx >= 0 ? cues[idx].text : '';
            caption.style.color = idx >= 0 && cues[idx].style && cues[idx].style.color ? cues[idx].style.color : '';
        }

        function stop() {
            playing = false;
            play.textContent = '▶ 播放时间轴';
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        }

        function frame(ts) {
            if (!playing) return;
            if (!last) last = ts;
            const dt = ts - last;
            last = ts;
            renderAt(t + dt * speedValue);
            if (t >= duration) { stop(); return; }
            raf = requestAnimationFrame(frame);
        }

        play.addEventListener('click', function () {
            if (playing) { stop(); return; }
            if (t >= duration) t = 0;
            playing = true;
            last = 0;
            play.textContent = '❚❚ 暂停';
            raf = requestAnimationFrame(frame);
        });
        reset.addEventListener('click', function () { stop(); renderAt(0); });
        range.addEventListener('input', function () { stop(); renderAt(Number(range.value) || 0); });
        speed.addEventListener('change', function () { speedValue = Number(speed.value) || 1; });

        renderAt(0);
        ctx.setFoot('字幕 · ' + (LABEL[data.format] || data.format) + ' · ' + cues.length + ' 条'
            + (all.length > MAX_RENDER ? '（只显示前 ' + MAX_RENDER + ' 条）' : '')
            + ' · ' + formatBytes(ctx.rec.blob.size));
        return stop;
    },
};

export default subtitle;
