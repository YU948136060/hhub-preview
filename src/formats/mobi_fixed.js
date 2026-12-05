// formats/mobi_fixed.js — KF8 固定布局、page-spread、竖排元数据
//
// 来源优先级：
//   · 固定页尺寸：EXTH 122/126，或正文 <meta name=viewport width=…,height=…>
//   · page-spread：正文 <meta property=rendition:page-spread-left/right/center>，
//     或 RESC 里 <itemref skelid=… properties="page-spread-…">（KindleGen 投影）
//   · 阅读方向：EXTH 527，或 RESC 的 <spine page-progression-direction>
//   · 竖排：CSS writing-mode: vertical-* 或 <meta name=writing-mode content=vertical-*>
// 纯逻辑，无 DOM。
export function parseResolution(s) {
    const m = /(\d{2,5})\s*[xX×]\s*(\d{2,5})/.exec(String(s || ''));
    if (!m) return null;
    const width = Math.max(100, Math.min(10000, Number(m[1]) || 0));
    const height = Math.max(100, Math.min(10000, Number(m[2]) || 0));
    return width && height ? { width: width, height: height } : null;
}

function attrsOf(tag) {
    const out = {};
    const re = /([a-z_:][-a-z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m;
    while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] != null ? m[3] : (m[4] != null ? m[4] : m[5]);
    return out;
}

function metasOf(html) {
    const out = [];
    const re = /<meta\b[^>]*>/gi;
    let m;
    while ((m = re.exec(String(html || '')))) out.push(attrsOf(m[0]));
    return out;
}

function viewportOf(html) {
    for (const a of metasOf(html)) {
        if (String(a.name || '').toLowerCase() !== 'viewport') continue;
        const dims = /width\s*=\s*(\d{2,5})[^\d]+height\s*=\s*(\d{2,5})/i.exec(a.content || '');
        if (!dims) continue;
        const width = Math.max(100, Math.min(10000, Number(dims[1]) || 0));
        const height = Math.max(100, Math.min(10000, Number(dims[2]) || 0));
        if (width && height) return { width, height };
    }
    return null;
}

export function detectViewport(html) {
    return viewportOf(html);
}

export function detectFixedFromSections(sections, decode, encoding) {
    for (let i = 0; i < Math.min(4, sections.length); i++) {
        const s = sections[i];
        if (!s || !s.bytes) continue;
        const html = decode ? decode(s.bytes, encoding || 65001) : '';
        const r = viewportOf(html);
        if (r) return r;
    }
    return null;
}

function spreadFromMeta(v) {
    const s = String(v || '').toLowerCase();
    if (s.indexOf('page-spread-left') >= 0) return 'left';
    if (s.indexOf('page-spread-right') >= 0) return 'right';
    if (s.indexOf('page-spread-center') >= 0) return 'center';
    if (s === 'left' || s === 'right' || s === 'center') return s;
    return null;
}

/**
 * @returns {{pageSpreads:string[], spreadMode:string, pageDirection:string, vertical:boolean, spreadDefault:boolean}}
 */
export function detectPageLayout(sections, decode, encoding, mobi, records) {
    const n = sections.length;
    const pageSpreads = new Array(n).fill(null);
    let spreadMode = '';
    let vertical = false;
    let pageDirection = String((mobi && mobi.exth && mobi.exth.pageProgressionDirection) || '').toLowerCase();
    if (pageDirection !== 'rtl' && pageDirection !== 'ltr') pageDirection = 'ltr';

    for (let i = 0; i < n; i++) {
        const s = sections[i];
        if (!s || !s.bytes) continue;
        const html = decode ? decode(s.bytes, encoding || 65001) : '';
        for (const a of metasOf(html)) {
            const prop = String(a.property || a.name || '').toLowerCase();
            if (prop.indexOf('rendition:page-spread') === 0) {
                pageSpreads[i] = spreadFromMeta(prop) || pageSpreads[i];
            } else if (prop === 'page-spread') {
                pageSpreads[i] = spreadFromMeta(a.content) || pageSpreads[i];
            } else if (prop === 'rendition:spread') {
                spreadMode = String(a.content || '').toLowerCase();
            } else if (prop === 'writing-mode' && /vertical/i.test(a.content || '')) {
                vertical = true;
            }
        }
        if (/writing-mode\s*:\s*vertical/i.test(html) || /-epub-writing-mode\s*:\s*vertical/i.test(html)) vertical = true;
    }

    // RESC：kindlegen 把 OPF spine 的 page-spread 投影到这里
    if (records) {
        for (const rec of records) {
            if (!rec || rec.length < 16) continue;
            const magic = String.fromCharCode(rec[0], rec[1], rec[2], rec[3]);
            if (magic !== 'RESC') continue;
            let text = decode ? decode(rec.subarray(16), encoding || 65001) : '';
            text = text.replace(/\0/g, '');
            const sp = /<spine\b[^>]*\bpage-progression-direction\s*=\s*["'](rtl|ltr)["']/i.exec(text);
            if (sp) pageDirection = sp[1].toLowerCase();
            const refs = text.match(/<itemref\b[^>]*>/gi) || [];
            for (const tag of refs) {
                const a = attrsOf(tag);
                const idx = Number(a.skelid);
                if (!Number.isInteger(idx) || idx < 0 || idx >= n) continue;
                const props = String(a.properties || '').split(/\s+/);
                for (const p of props) {
                    const sp2 = spreadFromMeta(p);
                    if (sp2) { pageSpreads[idx] = sp2; break; }
                }
            }
        }
    }

    const hasSpread = pageSpreads.some(function (x) { return x === 'left' || x === 'right'; });
    return {
        pageSpreads,
        spreadMode,
        pageDirection,
        vertical,
        spreadDefault: !!(mobi && mobi.exth && (mobi.exth.fixedLayout === 'true' || mobi.exth.fixedLayout === 'yes')
            ? (hasSpread || spreadMode === 'both' || spreadMode === 'landscape') : hasSpread),
    };
}

export function detectFixed(mobi) {
    const exth = mobi && mobi.exth;
    if (!exth) return null;
    const flag = String(exth.fixedLayout || '').toLowerCase();
    const res = parseResolution(exth.originalResolution);
    if (flag === 'true' || flag === 'yes' || res) {
        return res || { width: 600, height: 800 };
    }
    return null;
}

export const api = { parseResolution, detectViewport, detectFixedFromSections, detectPageLayout, detectFixed };
