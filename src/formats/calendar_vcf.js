// formats/calendar_vcf.js — vCard 纯解析（共享 ICS 的折行/属性拆分/反转义）
// 从 HHub calendar_vcf.js 迁入；Apache-2.0。
import { unescapeText, unfold, splitProperty } from './calendar_ics.js';

const MAX_ITEMS = 2000;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function qpDecode(s) {
    const bytes = [];
    const text = String(s || '').replace(/=\n/g, '');
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(text.slice(i + 1, i + 3))) {
            bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
            i += 2;
        } else {
            bytes.push(text.charCodeAt(i) & 0xff);
        }
    }
    try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); }
    catch (e) { return new TextDecoder('windows-1252').decode(new Uint8Array(bytes)); }
}

function decodeVcfValue(value, params) {
    const enc = String(params.ENCODING || params.encoding || '').toUpperCase();
    const charset = String(params.CHARSET || params.charset || '').toUpperCase();
    if (enc === 'QUOTED-PRINTABLE' || enc === 'Q') return qpDecode(value);
    if (charset && charset !== 'UTF-8' && charset !== 'UTF8' && /^[A-Z0-9-]+$/.test(charset)) {
        // 少数 vCard 2.1 用 GBK/ISO-8859-1；能解就解，解不了保留原文
        try {
            const bytes = new Uint8Array(value.length);
            for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i) & 0xff;
            return new TextDecoder(charset.toLowerCase()).decode(bytes);
        } catch (e) { /* fall through */ }
    }
    return value;
}

function vtxt(value, params) {
    return unescapeText(decodeVcfValue(value, params));
}

function vcfParamLabels(params) {
    const raw = [];
    for (const [k, v] of Object.entries(params || {})) {
        if (v == null || v === false) continue;
        const key = String(k).toUpperCase();
        if (['ENCODING', 'CHARSET', 'VALUE', 'PREF'].includes(key)) continue;
        if (v === true) raw.push(key);
        else raw.push(...String(v).split(','));
    }
    return [...new Set(raw.map(x => String(x).toUpperCase()).filter(x => x && x !== 'TRUE'))]
        .slice(0, 5);
}

function vcfAddress(value) {
    const parts = String(value || '').split(';').map(s => unescapeText(s).trim());
    const street = parts[2] || '';
    const locality = parts[3] || '';
    const region = parts[4] || '';
    const postal = parts[5] || '';
    const country = parts[6] || '';
    const line = [street, locality, region, postal, country].filter(Boolean).join(' ');
    return line || parts.filter(Boolean).join(' ');
}

function vcfPhoto(value, params) {
    let v = String(value || '').replace(/\s+/g, '');
    if (!v) return '';
    let type = String(params.TYPE || params.type || 'JPEG').toUpperCase().replace(/^IMAGE\//, '');
    if (v.startsWith('data:')) {
        if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(v) && v.length <= MAX_PHOTO_BYTES * 1.4) return v;
        return '';
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(v) || v.length > MAX_PHOTO_BYTES * 1.4) return '';
    if (!['PNG', 'JPEG', 'JPG', 'GIF', 'WEBP'].includes(type)) type = 'JPEG';
    return `data:image/${type === 'JPG' ? 'jpeg' : type.toLowerCase()};base64,${v}`;
}

function parseVcf(text) {
    const lines = unfold(text);
    const contacts = [];
    const meta = { version: '', prodId: '' };
    let cur = null, sawCard = false, photo = '';
    for (const line of lines) {
        if (!line) continue;
        const p = splitProperty(line);
        if (!p) continue;
        if (p.name === 'BEGIN') {
            const what = String(p.value || '').trim().toUpperCase();
            if (what === 'VCARD') { sawCard = true; cur = { phones: [], emails: [], urls: [], addresses: [], categories: [] }; photo = ''; }
            continue;
        }
        if (p.name === 'END') {
            if (String(p.value || '').trim().toUpperCase() === 'VCARD' && cur) {
                if (cur.photo == null && photo) cur.photo = photo;
                if (contacts.length < MAX_ITEMS) contacts.push(finishVcf(cur));
                cur = null; photo = '';
            }
            continue;
        }
        if (!cur) continue;
        const val = p.value;
        switch (p.name) {
            case 'VERSION': meta.version = unescapeText(val); cur.version = unescapeText(val); break;
            case 'PRODID': meta.prodId = unescapeText(val); break;
            case 'FN': cur.fn = vtxt(val, p.params); break;
            case 'N': {
                const n = String(val).split(';').map(s => vtxt(s, p.params));
                cur.family = n[0] || ''; cur.given = n[1] || ''; cur.additional = n[2] || '';
                cur.prefix = n[3] || ''; cur.suffix = n[4] || '';
                break;
            }
            case 'ORG': cur.org = String(vtxt(val, p.params)).split(';').filter(Boolean).join(' · '); break;
            case 'TITLE': cur.title = vtxt(val, p.params); break;
            case 'ROLE': cur.role = vtxt(val, p.params); break;
            case 'TEL': cur.phones.push({ value: decodeVcfValue(val, p.params), types: vcfParamLabels(p.params) }); break;
            case 'EMAIL': cur.emails.push({ value: decodeVcfValue(val, p.params), types: vcfParamLabels(p.params) }); break;
            case 'ADR': cur.addresses.push({ value: vcfAddress(decodeVcfValue(val, p.params)), types: vcfParamLabels(p.params) }); break;
            case 'URL': cur.urls.push(decodeVcfValue(val, p.params)); break;
            case 'NOTE': cur.note = vtxt(val, p.params); break;
            case 'BDAY': cur.bday = vtxt(val, p.params); break;
            case 'NICKNAME': cur.nickname = vtxt(val, p.params); break;
            case 'UID': cur.uid = vtxt(val, p.params); break;
            case 'REV': cur.rev = vtxt(val, p.params); break;
            case 'CATEGORIES': cur.categories = vtxt(val, p.params).split(',').map(s => s.trim()).filter(Boolean); break;
            case 'PHOTO': {
                const d = vcfPhoto(val, p.params);
                if (d) { cur.photo = d; photo = d; }
                break;
            }
            case 'LOGO': break;
            default: break;
        }
    }
    if (!sawCard && !contacts.length) throw new Error('不是 vCard 文件（缺少 BEGIN:VCARD）');
    if (!contacts.length) throw new Error('vCard 文件里没有联系人');
    contacts.sort((a, b) => a.displayName.localeCompare(b.displayName, 'zh-CN'));
    return { type: 'vcf', meta, contacts, total: contacts.length };
}

function finishVcf(cur) {
    const displayName = String(cur.fn || '').trim()
        || [cur.prefix, cur.given, cur.family, cur.suffix].filter(Boolean).join(' ').trim()
        || (cur.emails[0] && cur.emails[0].value) || '(未命名联系人)';
    const initials = displayName
        .split(/\s+/).filter(Boolean).slice(0, 2)
        .map(s => (s.match(/[\u4e00-\u9fff]/) ? s.slice(0, 1) : s.slice(0, 1).toUpperCase()))
        .join('') || '?';
    return {
        displayName,
        initials,
        family: cur.family || '', given: cur.given || '', additional: cur.additional || '',
        prefix: cur.prefix || '', suffix: cur.suffix || '',
        org: cur.org || '', title: cur.title || '', role: cur.role || '',
        phones: cur.phones || [], emails: cur.emails || [], addresses: cur.addresses || [],
        urls: cur.urls || [], note: cur.note || '', bday: cur.bday || '',
        nickname: cur.nickname || '', categories: cur.categories || [],
        photo: cur.photo || '', uid: cur.uid || '', rev: cur.rev || '', version: cur.version || '',
    };
}

export { parseVcf };
