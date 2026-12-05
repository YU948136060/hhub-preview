// formats/calendar_ics.js — iCalendar 纯解析（无 DOM）
// 从 HHub calendar_ics.js 迁入；Apache-2.0。
//
// 目标不是完整 RFC 实现，而是“文件卡片里能看懂”：
//   * ICS：VCALENDAR/VEVENT/VTODO/VJOURNAL、折行、转义、UTC/日期/TZID、DURATION、RRULE；
//   * VCF：2.1/3.0/4.0 常见字段，QUOTED-PRINTABLE、PHOTO（只认内嵌 data/base64）、N/FN；
//   * 所有输出都是纯数据结构；DOM 渲染在 calendar.js，绝不 innerHTML 原文。
const MAX_ITEMS = 2000;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function unescapeText(s) {
    return String(s == null ? '' : s)
        .replace(/\\[nN]/g, '\n')
        .replace(/\\,/g, ',')
        .replace(/\\;/g, ';')
        .replace(/\\\\/g, '\\');
}

function splitUnquoted(s, sep) {
    const out = [];
    let cur = '', quote = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '"') { quote = !quote; cur += c; continue; }
        if (c === sep && !quote) { out.push(cur); cur = ''; continue; }
        cur += c;
    }
    out.push(cur);
    return out;
}

function unquote(s) {
    const t = String(s || '').trim();
    return t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"' ? t.slice(1, -1) : t;
}

/** 折行（RFC 5545/6350）：续行以空格或 Tab 开头，去掉一个前导字符 */
function unfold(text) {
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const lines = [];
    for (const line of src.split('\n')) {
        if (/^[ \t]/.test(line) && lines.length) lines[lines.length - 1] += line.slice(1);
        else lines.push(line);
    }
    return lines;
}

/** 拆 `NAME;PARAM=V;PARAM:VALUE`；组前缀 `item1.TEL` 只保留 TEL */
function splitProperty(line) {
    let colon = -1, quote = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') { quote = !quote; continue; }
        if (c === ':' && !quote) { colon = i; break; }
    }
    if (colon < 0) return null;
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const parts = splitUnquoted(head, ';');
    let name = (parts.shift() || '').toUpperCase();
    const dot = name.lastIndexOf('.');
    if (dot >= 0) name = name.slice(dot + 1);
    const params = {};
    for (const part of parts) {
        if (!part) continue;
        const eq = part.indexOf('=');
        if (eq < 0) { params[part.toUpperCase()] = true; continue; }
        const k = part.slice(0, eq).toUpperCase();
        params[k] = unquote(part.slice(eq + 1));
    }
    return { name, params, value };
}

function pad(n, w) {
    return String(n).padStart(w || 2, '0');
}

function parseIcsDate(value, params) {
    const v = String(value || '').trim();
    let m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    if (m) {
        const c = { y: +m[1], mo: +m[2], d: +m[3], h: 0, mi: 0, s: 0, dateOnly: true };
        return { comp: c, ms: Date.UTC(c.y, c.mo - 1, c.d), dateOnly: true, utc: false };
    }
    m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(v);
    if (!m) return null;
    const c = { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6], dateOnly: false };
    const utc = !!m[7];
    return { comp: c, ms: Date.UTC(c.y, c.mo - 1, c.d, c.h, c.mi, c.s), dateOnly: false, utc, tzid: params.TZID || params.tzid || '' };
}

function addDuration(parsed, value) {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(String(value || '').trim());
    if (!m) return null;
    const ms = ((+m[1] || 0) * 7 + (+m[2] || 0)) * 86400000
        + (+m[3] || 0) * 3600000 + (+m[4] || 0) * 60000 + (+m[5] || 0) * 1000;
    if (!ms) return null;
    const end = new Date(parsed.ms + ms);
    return {
        comp: { y: end.getUTCFullYear(), mo: end.getUTCMonth() + 1, d: end.getUTCDate(), h: end.getUTCHours(), mi: end.getUTCMinutes(), s: end.getUTCSeconds(), dateOnly: parsed.dateOnly },
        ms: parsed.ms + ms, dateOnly: parsed.dateOnly, utc: parsed.utc, tzid: parsed.tzid,
    };
}

function dateKey(c) {
    return `${c.y}-${pad(c.mo)}-${pad(c.d)}`;
}
function timeKey(c) {
    return `${pad(c.h)}:${pad(c.mi)}`;
}
function compText(c, dateOnly) {
    return dateOnly ? dateKey(c) : `${dateKey(c)} ${timeKey(c)}`;
}

function whenText(start, end) {
    if (!start) return '';
    if (start.dateOnly) {
        if (end && end.dateOnly && dateKey(end.comp) !== dateKey(start.comp)) {
            // RFC 5545：全天事件的 DTEND 是“不含”的次日，显示时退回一天
            const d = new Date(Date.UTC(end.comp.y, end.comp.mo - 1, end.comp.d) - 86400000);
            const last = { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() };
            if (dateKey(last) === dateKey(start.comp)) return '全天';
            return `全天 · 至 ${dateKey(last)}`;
        }
        return '全天';
    }
    const a = timeKey(start.comp);
    if (!end) return a;
    if (dateKey(end.comp) === dateKey(start.comp)) return `${a}–${timeKey(end.comp)}`;
    return `${a} → ${dateKey(end.comp)} ${timeKey(end.comp)}`;
}

function cleanOrganizer(value, params) {
    const v = String(value || '').trim();
    const email = v.replace(/^mailto:/i, '').trim();
    const m = /^(.*?)\s*<([^>]+)>$/.exec(v);
    if (m) return { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].replace(/^mailto:/i, '').trim() };
    const cn = params && (params.CN || params.cn);
    return { name: String(cn || (email === v ? '' : v)).trim(), email: /@/.test(email) ? email : '' };
}

function parseIcs(text) {
    const lines = unfold(text);
    const meta = { calendarName: '', prodId: '', version: '', method: '', timezones: 0 };
    const items = [];
    let cur = null, curType = '', inAlarm = false, alarms = 0;
    let sawCalendar = false;

    for (const line of lines) {
        if (!line) continue;
        const p = splitProperty(line);
        if (!p) continue;
        if (p.name === 'BEGIN') {
            const what = String(p.value || '').trim().toUpperCase();
            if (what === 'VCALENDAR') { sawCalendar = true; continue; }
            if (what === 'VEVENT' || what === 'VTODO' || what === 'VJOURNAL') {
                cur = { kind: what === 'VTODO' ? 'todo' : (what === 'VJOURNAL' ? 'journal' : 'event') };
                curType = what; inAlarm = false; alarms = 0;
            } else if (what === 'VALARM' && cur) { inAlarm = true; alarms++; }
            else if (what === 'VTIMEZONE') meta.timezones++;
            continue;
        }
        if (p.name === 'END') {
            const what = String(p.value || '').trim().toUpperCase();
            if (what === 'VALARM') { inAlarm = false; continue; }
            if (what === 'VEVENT' || what === 'VTODO' || what === 'VJOURNAL') {
                if (cur && items.length < MAX_ITEMS) {
                    cur.alarms = alarms;
                    items.push(finishIcsItem(cur));
                }
                cur = null; curType = ''; inAlarm = false; alarms = 0;
            }
            continue;
        }
        if (!cur) {
            if (p.name === 'X-WR-CALNAME') meta.calendarName = unescapeText(p.value);
            else if (p.name === 'PRODID') meta.prodId = unescapeText(p.value);
            else if (p.name === 'VERSION') meta.version = unescapeText(p.value);
            else if (p.name === 'METHOD') meta.method = unescapeText(p.value);
            continue;
        }
        if (inAlarm) continue;
        const val = p.value;
        switch (p.name) {
            case 'UID': cur.uid = unescapeText(val); break;
            case 'SUMMARY': cur.summary = unescapeText(val); break;
            case 'DESCRIPTION': cur.description = unescapeText(val); break;
            case 'LOCATION': cur.location = unescapeText(val); break;
            case 'URL': cur.url = unescapeText(val).trim(); break;
            case 'STATUS': cur.status = unescapeText(val); break;
            case 'TRANSP': cur.transp = unescapeText(val); break;
            case 'CLASS': cur.class = unescapeText(val); break;
            case 'RRULE': cur.rrule = unescapeText(val); break;
            case 'CATEGORIES': cur.categories = unescapeText(val).split(',').map(s => s.trim()).filter(Boolean); break;
            case 'ORGANIZER': cur.organizer = cleanOrganizer(unescapeText(val), p.params); break;
            case 'ATTENDEE': {
                const a = cleanOrganizer(unescapeText(val), p.params);
                a.role = p.params.ROLE || '';
                a.status = p.params.PARTSTAT || '';
                a.rsvp = String(p.params.RSVP || '').toUpperCase() === 'TRUE';
                (cur.attendees = cur.attendees || []).push(a);
                break;
            }
            case 'DTSTART': cur.start = parseIcsDate(val, p.params); if (cur.start) cur.start.tzid = cur.start.tzid || p.params.TZID || ''; break;
            case 'DTEND': cur.end = parseIcsDate(val, p.params); break;
            case 'DUE': cur.due = parseIcsDate(val, p.params); break;
            case 'DURATION': cur.duration = unescapeText(val); break;
            case 'COMPLETED': cur.completed = unescapeText(val); break;
            case 'PERCENT-COMPLETE': cur.percent = unescapeText(val); break;
            case 'PRIORITY': cur.priority = unescapeText(val); break;
            case 'SEQUENCE': cur.sequence = unescapeText(val); break;
            case 'CREATED': case 'LAST-MODIFIED': case 'DTSTAMP':
                cur[p.name === 'CREATED' ? 'created' : (p.name === 'LAST-MODIFIED' ? 'modified' : 'stamp')] = unescapeText(val);
                break;
            default: break;
        }
    }
    if (!sawCalendar && !items.length) throw new Error('不是 iCalendar 文件（缺少 BEGIN:VCALENDAR）');
    if (!items.length) throw new Error('iCalendar 里没有 VEVENT/VTODO/VJOURNAL');
    items.sort((a, b) => {
        if (a.sortMs == null && b.sortMs == null) return a.summary.localeCompare(b.summary, 'zh-CN');
        if (a.sortMs == null) return 1;
        if (b.sortMs == null) return -1;
        return a.sortMs - b.sortMs;
    });
    return { type: 'ics', meta, items, total: items.length };
}

function finishIcsItem(cur) {
    let start = cur.start || cur.due || null;
    let end = cur.end || null;
    if (start && !end && cur.duration) end = addDuration(start, cur.duration);
    if (cur.kind === 'todo' && !start && cur.due) start = cur.due;
    const summary = String(cur.summary || '').trim() || '(无标题)';
    return {
        kind: cur.kind,
        uid: cur.uid || '',
        summary,
        description: cur.description || '',
        location: cur.location || '',
        url: cur.url || '',
        status: cur.status || '',
        organizer: cur.organizer || null,
        attendees: cur.attendees || [],
        categories: cur.categories || [],
        rrule: cur.rrule || '',
        alarms: cur.alarms || 0,
        priority: cur.priority || '',
        percent: cur.percent || '',
        start: start ? { comp: start.comp, dateOnly: start.dateOnly, utc: start.utc, tzid: start.tzid || '' } : null,
        end: end ? { comp: end.comp, dateOnly: end.dateOnly, utc: end.utc, tzid: end.tzid || '' } : null,
        sortMs: start ? start.ms : null,
        dateKey: start ? dateKey(start.comp) : '',
        dateText: start ? compText(start.comp, start.dateOnly) : '',
        whenText: start ? whenText(start, end) : '',
        startText: start ? compText(start.comp, start.dateOnly) : '',
        endText: end ? compText(end.comp, end.dateOnly) : '',
    };
}

export { parseIcs, unfold, splitProperty, unescapeText };
