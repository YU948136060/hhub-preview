// formats/mobi_spread.js — 固定布局双页配对
// 从 HHub mobi_spread.js 迁入；Apache-2.0。
//
// 显式 page-spread-left/right 按物理左右配对；center 单页。
// 没有显式元数据时（例如漫画）：封面单页，之后 2-3、4-5 成对；
// 阅读方向 rtl 时，视觉顺序反转为 [右页, 左页]。
export function buildPairs(book, enabled) {
    const n = book && book.sections ? book.sections.length : 0;
    const singles = [];
    for (let i = 0; i < n; i++) singles.push([i]);
    if (!n || !book.fixed || !enabled) return singles;

    const ps = book.pageSpreads || [];
    const hasExplicit = ps.some(function (x) { return x === 'left' || x === 'right'; });
    if (hasExplicit) {
        const out = [];
        let i = 0;
        while (i < n) {
            if (ps[i] === 'left' && ps[i + 1] === 'right') { out.push([i, i + 1]); i += 2; continue; }
            if (ps[i] === 'right' && ps[i + 1] === 'left') { out.push([i + 1, i]); i += 2; continue; }
            out.push([i]); i++;
        }
        return out;
    }

    // 无显式 spread：封面单独，其余从左到右两两成对
    const out = [[0]];
    let i = 1;
    while (i < n) {
        if (i + 1 < n) {
            out.push(book.pageDirection === 'rtl' ? [i + 1, i] : [i, i + 1]);
            i += 2;
        } else { out.push([i]); i++; }
    }
    return out;
}

export function pairOf(pairs, section) {
    for (let i = 0; i < pairs.length; i++) {
        if (pairs[i].indexOf(section) >= 0) return i;
    }
    return 0;
}

export function pairText(pair, total) {
    if (!pair || !pair.length) return '';
    if (pair.length > 1) return (pair[0] + 1) + '–' + (pair[1] + 1) + ' / ' + total;
    return (pair[0] + 1) + ' / ' + total;
}

export const api = { buildPairs, pairOf, pairText };
