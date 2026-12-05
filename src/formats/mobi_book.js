// formats/mobi_book.js — MOBI 7 / KF8 书籍模型（纯逻辑）
//
// 把 PalmDB 字节变成阅读器能用的结构：元数据、分节、目录、资源、封面。
// 不碰 DOM；`mobi_html.js` 负责把某一节变成安全 srcdoc。
import {
    MAX_MOBI_BYTES, readPdb, parsePalmDoc, parseMobiHeader, readText, decodeText,
} from './mobi_parse.js';
import { readNcx } from './mobi_index.js';
import { parseKf8, buildKf8Section, anchorId } from './mobi_kf8.js';
import { treeFromParents } from './mobi_toc.js';
import { detectFixed, detectFixedFromSections, detectPageLayout } from './mobi_fixed.js';

const MAX_SECTIONS = 300;
const MAX_TOC = 300;

function bytesToLatin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return s;
}

function decodeEntities(s) {
    return String(s).replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp|hellip|mdash|ndash);/gi, function (m, x) {
        const k = String(x).toLowerCase();
        if (k.charAt(0) === '#') {
            const n = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
            try { return String.fromCodePoint(n); } catch (e) { return m; }
        }
        return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–' }[k] || m;
    });
}
function stripTags(s) {
    return decodeEntities(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function guessTitle(bytes, encoding) {
    const s = decodeText(bytes, encoding);
    let m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(s);
    if (m) { const t = stripTags(m[1]); if (t) return t.slice(0, 120); }
    m = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/i.exec(s);
    if (m) { const t = stripTags(m[2]); if (t) return t.slice(0, 120); }
    return '';
}

function attrsOf(tag) {
    const out = {};
    const re = /([a-z_:][-a-z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m;
    while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] != null ? m[3] : (m[4] != null ? m[4] : m[5]);
    return out;
}

function dedupeToc(list) {
    const seen = new Set();
    const out = [];
    for (const t of list) {
        if (!t.label) continue;
        const key = t.section + '|' + (t.anchor || '') + '|' + t.label;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(t);
        if (out.length >= MAX_TOC) break;
    }
    return out;
}

function resourceModel(pdb, mobi) {
    const first = Number(mobi.firstResource);
    const valid = Number.isFinite(first) && first >= 0 && first < pdb.records.length && first !== 0xffffffff;
    const count = valid ? Math.max(0, pdb.records.length - first) : 0;
    return {
        firstResource: valid ? first : -1,
        resourceCount: count,
        resourceByIndex: function (n) {
            if (!valid) return null;
            const i = first + (Number(n) || 0) - 1;
            return i >= first && i < pdb.records.length ? pdb.records[i] : null;
        },
        resourceByOffset: function (off) {
            if (!valid) return null;
            const i = first + (Number(off) || 0);
            return i >= first && i < pdb.records.length ? pdb.records[i] : null;
        },
    };
}

function makeBase(pdb, mobi, format) {
    const exth = mobi.exth || {};
    return {
        format,
        title: (exth.title || mobi.title || pdb.name || 'MOBI 电子书').trim(),
        author: (exth.creator || []).join('、'),
        publisher: exth.publisher || '',
        description: exth.description || '',
        language: exth.language || '',
        encoding: mobi.encoding,
        fixed: null,
        cssText: '',
        cover: null,
        ...resourceModel(pdb, mobi),
    };
}

function attachCover(book, mobi) {
    if (mobi.exth && mobi.exth.coverOffset >= 0) {
        const b = book.resourceByOffset(mobi.exth.coverOffset);
        if (b && b.length) book.cover = b;
    }
}

/* ── MOBI 7 ────────────────────────────────────────────── */

function buildMobi7(pdb, pd, mobi, start) {
    const text = readText(pdb, start || 0, pd, mobi);
    const s = bytesToLatin1(text);
    const enc = mobi.encoding;
    const marks = [];
    const re = /<\s*(?:mbp:)?pagebreak[^>]*>/gi;
    let m;
    while ((m = re.exec(s))) marks.push({ at: m.index, len: m[0].length });
    const ranges = [];
    let from = 0;
    for (const mk of marks) {
        if (mk.at > from) ranges.push([from, mk.at]);
        from = mk.at + mk.len;
    }
    if (from < text.length) ranges.push([from, text.length]);
    if (!ranges.length) ranges.push([0, text.length]);

    const sections = ranges.slice(0, MAX_SECTIONS).map(function (r, i) {
        return { id: i, start: r[0], end: r[1], bytes: text.subarray(r[0], r[1]), title: '', targets: [] };
    });
    if (!sections.length) throw new Error('MOBI 没有可读文本');

    function sectionForPos(pos) {
        for (let i = 0; i < sections.length; i++) if (pos < sections[i].end) return i;
        return sections.length - 1;
    }
    const targetMap = new Map();
    const fre = /\bfilepos\s*=\s*["']?(\d+)/gi;
    while ((m = fre.exec(s))) {
        const pos = Number(m[1]);
        const sec = sectionForPos(pos);
        if (!sections[sec]) continue;
        if (!targetMap.has(sec)) targetMap.set(sec, []);
        if (targetMap.get(sec).indexOf(pos) < 0) targetMap.get(sec).push(pos);
    }
    for (const [sec, list] of targetMap) sections[sec].targets = list.sort(function (a, b) { return a - b; });

    let toc = [];
    // 优先 NCX（如果有）
    if (mobi.indx !== 0xffffffff) {
        const ncx = readNcx(pdb.records, mobi.indx, enc);
        if (ncx) {
            toc = ncx.map(function (r) {
                const pos = r.fid;
                return {
                    label: r.label,
                    section: sectionForPos(pos),
                    anchor: 'filepos' + pos,
                    level: r.level || 0,
                    parent: r.parent,
                };
            });
        }
    }
    // 其次 guide 里 type=toc 的目录页
    if (!toc.length) {
        const guides = [];
        const gre = /<reference\b[^>]*>/gi;
        let g;
        while ((g = gre.exec(s))) {
            const a = attrsOf(g[0]);
            if (a.type && /\btoc\b/i.test(a.type) && a.filepos) guides.push(a);
        }
        for (const g of guides) {
            const pos = Number(g.filepos);
            const sec = sectionForPos(pos);
            const secText = decodeText(sections[sec].bytes, enc);
            const are = /<a\b[^>]*\bfilepos\s*=\s*["']?(\d+)[^>]*>([\s\S]*?)<\/a>/gi;
            let a;
            while ((a = are.exec(secText))) {
                const label = stripTags(a[2]);
                if (!label) continue;
                const target = Number(a[1]);
                toc.push({ label: label.slice(0, 120), section: sectionForPos(target), anchor: 'filepos' + target, level: 0 });
                if (toc.length >= MAX_TOC) break;
            }
        }
    }
    // 再退回标题（保证没有目录的书也能翻节）
    if (!toc.length) {
        for (let i = 0; i < sections.length; i++) {
            const t = decodeText(sections[i].bytes, enc);
            const h = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/i.exec(t);
            if (h) toc.push({ label: stripTags(h[2]).slice(0, 120), section: i, anchor: '', level: Number(h[1]) - 1 });
        }
    }
    const tocTree = treeFromParents(toc);
    const tocBefore = toc.length;
    toc = dedupeToc(toc);

    for (let i = 0; i < sections.length; i++) {
        const hit = toc.find(function (t) { return t.section === i && !t.anchor; });
        sections[i].title = (hit && hit.label) || guessTitle(sections[i].bytes, enc) || ('第 ' + (i + 1) + ' 节');
    }

    const book = makeBase(pdb, mobi, 'mobi');
    book.palmdoc = pd;
    book.sections = sections;
    book.toc = toc;
    book.tocTree = tocTree && toc.length === tocBefore ? tocTree : null;
    book.sectionForFilepos = sectionForPos;
    book.fileposTargets = targetMap;
    book.compression = pd.compression;
    book.formatLabel = pd.compression === 17480 ? 'MOBI 7 · HUFF/CDIC' : 'MOBI 7 · PalmDOC';
    attachCover(book, mobi);
    return book;
}

/* ── KF8 / AZW3 ────────────────────────────────────────── */

function buildKf8Book(pdb, pd, mobi, start) {
    const text = readText(pdb, start, pd, mobi);
    const layout = parseKf8(pdb, mobi, text, start);
    const fragToSection = new Map();
    layout.skels.forEach(function (skel, i) {
        skel.frags.forEach(function (f) { if (!fragToSection.has(f.fid)) fragToSection.set(f.fid, i); });
    });

    const anchors = new Map();
    let toc = [];
    if (layout.ncx) {
        for (const r of layout.ncx) {
            let sec = fragToSection.has(r.fid) ? fragToSection.get(r.fid) : undefined;
            if (sec == null && r.fid >= 0 && r.fid < layout.skels.length) sec = r.fid;
            if (sec == null) continue;
            let anchor = '';
            if (r.off > 0) {
                anchor = anchorId(r.fid, r.off);
                if (!anchors.has(r.fid)) anchors.set(r.fid, []);
                anchors.get(r.fid).push({ off: r.off, id: anchor });
            }
            toc.push({ label: r.label, section: sec, anchor: anchor, level: r.level || 0, parent: r.parent });
        }
    }
    const tocTree = treeFromParents(toc);
    const tocBefore = toc.length;
    toc = dedupeToc(toc);

    const sections = layout.skels.slice(0, MAX_SECTIONS).map(function (skel, i) {
        const bytes = buildKf8Section(layout, i, anchors);
        return { id: i, bytes: bytes, start: skel.offset, end: skel.offset + skel.length, title: '', targets: [] };
    });
    for (let i = 0; i < sections.length; i++) {
        const hit = toc.find(function (t) { return t.section === i && !t.anchor; });
        sections[i].title = (hit && hit.label) || guessTitle(sections[i].bytes, mobi.encoding) || ('第 ' + (i + 1) + ' 节');
    }
    if (!toc.length) {
        for (let i = 0; i < sections.length; i++) {
            const t = decodeText(sections[i].bytes, mobi.encoding);
            const h = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/i.exec(t);
            if (h) toc.push({ label: stripTags(h[2]).slice(0, 120), section: i, anchor: '', level: Number(h[1]) - 1 });
        }
        toc = dedupeToc(toc);
    }

    const book = makeBase(pdb, mobi, 'kf8');
    book.palmdoc = pd;
    book.sections = sections;
    book.toc = toc;
    book.tocTree = tocTree && toc.length === tocBefore ? tocTree : null;
    book.sectionForFid = function (fid) { return fragToSection.has(fid) ? fragToSection.get(fid) : -1; };
    book.cssText = layout.cssText;
    book.layout = layout;
    book.fixed = detectFixed(mobi) || detectFixedFromSections(sections, decodeText, mobi.encoding);
    const pl = detectPageLayout(sections, decodeText, mobi.encoding, mobi, pdb.records);
    book.pageSpreads = pl.pageSpreads;
    book.spreadMode = pl.spreadMode;
    book.pageDirection = pl.pageDirection;
    book.vertical = pl.vertical;
    book.spreadDefault = pl.spreadDefault && !!book.fixed;
    book.compression = pd.compression;
    book.formatLabel = 'AZW3/KF8 · FDST + SKEL/FRAG';
    if (mobi.exth && mobi.exth.numResources >= 0) {
        book.resourceCount = Math.min(book.resourceCount, mobi.exth.numResources);
    }
    attachCover(book, mobi);
    return book;
}

/* ── 入口 ──────────────────────────────────────────────── */

export function buildMobiBook(bytes) {
    if (!bytes || !bytes.length) throw new Error('文件为空');
    if (bytes.length > MAX_MOBI_BYTES) throw new Error('MOBI/AZW3 超过 100MB，不预览');
    const pdb = readPdb(bytes);
    if (pdb.type !== 'BOOK' && pdb.type !== 'TEXt') throw new Error('不是 MOBI/AZW3（PalmDB 类型不是 BOOK）');
    const rec0 = pdb.records[0];
    const pd = parsePalmDoc(rec0);
    if (pd.encryption) throw new Error('MOBI 文件有 DRM/加密，不能预览');
    let mobi = parseMobiHeader(rec0);
    if (!mobi) {
        // 老式纯 PalmDOC（没有 MOBI 头）：仍可读文本
        mobi = {
            encoding: 1252, version: 0, title: pdb.name, exth: null,
            firstResource: 0xffffffff, huffIndex: 0, huffCount: 0,
            trailingFlags: 0, indx: 0xffffffff, kf8: null,
        };
        return buildMobi7(pdb, pd, mobi, 0);
    }

    // combo（MOBI 7 + KF8）：EXTH 121 指向 KF8 头记录
    if (mobi.exth && mobi.exth.boundary > 0 && mobi.exth.boundary < pdb.records.length) {
        try {
            const b = mobi.exth.boundary;
            const kpd = parsePalmDoc(pdb.records[b]);
            const kmobi = parseMobiHeader(pdb.records[b]);
            if (kmobi && kmobi.version >= 8 && kmobi.kf8) return buildKf8Book(pdb, kpd, kmobi, b);
        } catch (e) { /* 退回 MOBI 7 半段 */ }
    }
    if (mobi.version >= 8 && mobi.kf8) {
        try {
            return buildKf8Book(pdb, pd, mobi, 0);
        } catch (e) {
            throw new Error('AZW3/KF8 解析失败：' + (e && e.message || e));
        }
    }
    return buildMobi7(pdb, pd, mobi, 0);
}

export function isMobi(bytes) {
    try {
        if (!bytes || bytes.length < 68) return false;
        const pdb = readPdb(bytes);
        return pdb.type === 'BOOK' && (pdb.creator === 'MOBI' || pdb.creator === 'TEXT' || pdb.creator === 'REAd');
    } catch (e) { return false; }
}

export const api = { buildMobiBook, isMobi };
