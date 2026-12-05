import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import { parseIcs, parseVcf } from '../formats/calendar.js';

const MAX_BYTES = 20 * 1024 * 1024;

function safeHttp(url) {
    try {
        const u = new URL(String(url || ''), window.location.href);
        return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
    } catch (e) { return ''; }
}

function link(url, text) {
    const href = safeHttp(url);
    if (!href) return el('span', '', text || url || '');
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = text || href;
    return a;
}

function icsCard(item) {
    const card = el('div', 'hpv-cal-card');
    const head = el('div', 'hpv-cal-card-head');
    head.appendChild(el('strong', '', item.summary));
    head.appendChild(el('span', 'hpv-cal-kind', item.kind === 'todo' ? '待办' : (item.kind === 'journal' ? '日志' : '日程')));
    card.appendChild(head);
    if (item.whenText) card.appendChild(el('div', 'hpv-cal-when', item.whenText));
    if (item.location) card.appendChild(el('div', 'hpv-cal-line', '地点：' + item.location));
    if (item.organizer && (item.organizer.name || item.organizer.email)) {
        const o = item.organizer;
        const line = el('div', 'hpv-cal-line', '组织者：' + (o.name || o.email));
        if (o.email) line.appendChild(document.createTextNode(' · ' + o.email));
        card.appendChild(line);
    }
    if (item.attendees && item.attendees.length) {
        const names = item.attendees.slice(0, 8).map(a => a.name || a.email || '?');
        card.appendChild(el('div', 'hpv-cal-line', '参与人：' + names.join('、')
            + (item.attendees.length > 8 ? ' 等 ' + item.attendees.length + ' 人' : '')));
    }
    if (item.categories && item.categories.length) {
        card.appendChild(el('div', 'hpv-cal-line', '分类：' + item.categories.join('、')));
    }
    if (item.rrule) card.appendChild(el('div', 'hpv-cal-line', '重复：' + item.rrule));
    if (item.alarms) card.appendChild(el('div', 'hpv-cal-line', '提醒：' + item.alarms + ' 个'));
    if (item.url) {
        const line = el('div', 'hpv-cal-line', '链接：');
        line.appendChild(link(item.url));
        card.appendChild(line);
    }
    if (item.description) {
        const d = document.createElement('details');
        d.className = 'hpv-cal-desc';
        const s = document.createElement('summary');
        s.textContent = '说明';
        d.appendChild(s);
        const p = el('div', 'hpv-cal-desc-body', item.description);
        d.appendChild(p);
        card.appendChild(d);
    }
    return card;
}

function vcfCard(c) {
    const card = el('div', 'hpv-cal-card hpv-vcf-card');
    const head = el('div', 'hpv-vcf-head');
    if (c.photo && /^data:image\//.test(c.photo)) {
        const img = el('img', 'hpv-vcf-photo');
        img.alt = c.displayName;
        img.src = c.photo;
        head.appendChild(img);
    } else {
        head.appendChild(el('div', 'hpv-vcf-initials', c.initials || '?'));
    }
    const nameBox = el('div', 'hpv-vcf-namebox');
    nameBox.appendChild(el('strong', '', c.displayName));
    if (c.org || c.title) nameBox.appendChild(el('div', 'hpv-cal-line', [c.org, c.title].filter(Boolean).join(' · ')));
    head.appendChild(nameBox);
    card.appendChild(head);
    (c.phones || []).forEach(p => card.appendChild(el('div', 'hpv-cal-line', '电话：' + p.value
        + (p.types && p.types.length ? '（' + p.types.join('/') + '）' : ''))));
    (c.emails || []).forEach(m => card.appendChild(el('div', 'hpv-cal-line', '邮箱：' + m.value)));
    (c.addresses || []).forEach(a => card.appendChild(el('div', 'hpv-cal-line', '地址：' + a.value)));
    (c.urls || []).forEach(u => { const line = el('div', 'hpv-cal-line', '链接：'); line.appendChild(link(u)); card.appendChild(line); });
    if (c.bday) card.appendChild(el('div', 'hpv-cal-line', '生日：' + c.bday));
    if (c.note) card.appendChild(el('div', 'hpv-cal-note', c.note));
    return card;
}

export const calendar = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_BYTES) throw new Error('日历/联系人文件超过 20MB，不预览');
        const text = await ctx.rec.blob.text();
        const isVcf = /\.vcf$/i.test(ctx.rec.name || '') || /^\s*BEGIN:VCARD/im.test(text);
        const data = isVcf ? parseVcf(text) : parseIcs(text);
        const wrap = el('div', 'hpv-cal');
        const head = el('div', 'hpv-cal-head');
        if (isVcf) {
            head.appendChild(el('strong', '', 'vCard · ' + data.total + ' 位联系人'));
        } else {
            head.appendChild(el('strong', '', (data.meta && data.meta.calendarName) || ctx.rec.name || 'iCalendar'));
            head.appendChild(el('span', 'hpv-cal-meta', data.total + ' 项 · ' + ((data.meta && data.meta.prodId) || '')));
        }
        wrap.appendChild(head);
        if (isVcf) {
            const grid = el('div', 'hpv-vcf-grid');
            data.contacts.forEach(c => grid.appendChild(vcfCard(c)));
            wrap.appendChild(grid);
        } else {
            data.items.forEach(item => wrap.appendChild(icsCard(item)));
        }
        ctx.root.appendChild(wrap);
        ctx.setFoot((isVcf ? 'vCard · ' + data.total + ' 位联系人' : 'iCalendar · ' + data.total + ' 项')
            + ' · ' + formatBytes(ctx.rec.blob.size));
    },
};

export default calendar;
