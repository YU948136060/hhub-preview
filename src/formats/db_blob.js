// preview/db/db_blob.js — SQLite BLOB 单元格的查看/下载
//
// 后端旧预览把 BLOB 直接转成「⟨BLOB N 字节⟩」，前端拿不到字节；现在 sql.js 把
// 真实字节给了前端，所以这里可以显示图片 / 十六进制，并允许下载这一格。
import { fmtBytes, imageMime, hexDump } from './db_data.js';

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
}

/**
 * @returns {{url:string}} 需要调用方在关闭/切换时 revoke
 */
export function renderBlob(panel, bytes, label) {
    panel.textContent = '';
    panel.hidden = false;
    const head = el('div', 'dbv-blob-head');
    head.appendChild(el('strong', '', 'BLOB · ' + fmtBytes(bytes.length)));
    const close = el('button', 'dbv-blob-close', '关闭');
    close.type = 'button';
    close.addEventListener('click', function () { panel.hidden = true; panel.textContent = ''; });
    head.appendChild(close);
    panel.appendChild(head);

    const mime = imageMime(bytes);
    let url = '';
    if (mime) {
        const img = el('img', 'dbv-blob-img');
        url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        img.src = url;
        img.alt = label || 'BLOB 图片';
        panel.appendChild(img);
    }
    const pre = el('pre', 'dbv-blob-hex');
    pre.textContent = hexDump(bytes, 512) || '（空 BLOB）';
    panel.appendChild(pre);

    const dl = el('button', 'dbv-blob-dl', '下载这一格');
    dl.type = 'button';
    dl.addEventListener('click', function () {
        const u = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
        const a = document.createElement('a');
        a.href = u;
        a.download = String(label || 'blob').replace(/[^\w.-]+/g, '_') + '.bin';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 1500);
    });
    panel.appendChild(dl);
    return { url: url };
}
