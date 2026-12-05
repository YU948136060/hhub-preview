import { mount, destroy, previewKind } from '../src/index.js';

const drop = document.getElementById('drop');
const input = document.getElementById('file');
const viewer = document.getElementById('viewer');
const nameEl = document.getElementById('name');

async function show(file) {
    destroy(viewer);
    nameEl.textContent = file.name + ' · ' + Math.round(file.size / 1024) + ' KB';
    await mount(viewer, {
        name: file.name,
        size: file.size,
        blob: file,
        fileType: '',
    });
    document.title = 'hhub-preview · ' + previewKind(file.name).kind;
}

drop.addEventListener('click', () => input.click());
input.addEventListener('change', () => {
    if (input.files && input.files[0]) show(input.files[0]);
});

['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('hot');
}));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('hot')));
drop.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) show(f);
});

// 允许直接刷新 demo 时用 ?url=… 加载同源文件（方便截图/手工测试）
const q = new URLSearchParams(location.search).get('url');
if (q) {
    fetch(q).then(r => r.blob()).then(blob => show(new File([blob], q.split('/').pop() || 'file')))
        .catch(err => { viewer.textContent = '加载失败：' + err.message; });
}
