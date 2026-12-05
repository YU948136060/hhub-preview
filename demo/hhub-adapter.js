import { createHHubAdapter } from '../src/adapters/hhub.js';
import { readZip } from '../src/formats/zip.js';

const DB = 'hhub-preview-adapter-demo';
const STORE = 'files';

function openDb() {
    return new Promise(function (resolve, reject) {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
    });
}
async function put(key, blob) {
    const db = await openDb();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(blob, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
    });
}
async function get(key) {
    const db = await openDb();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
    });
}

const status = document.getElementById('status');
const viewer = document.getElementById('viewer');
let current = null;

const host = {
    async loadBlob(rec) {
        const blob = await get(rec.key);
        if (!blob) throw new Error('IndexedDB 里没有 ' + rec.key);
        return blob;
    },
    async listArchive(rec) {
        const zip = await readZip(await get(rec.key));
        return zip.names.map(function (n) { return { path: n, dir: false, size: 1 }; });
    },
    async extractArchive(rec, path) {
        const zip = await readZip(await get(rec.key));
        return zip.blob(path);
    },
};

async function mountRec(rec) {
    current = createHHubAdapter(host);
    status.textContent = '正在挂载 ' + rec.name + '…';
    try {
        const r = await current.mount(viewer, rec);
        status.textContent = '已挂载：' + rec.name + '（kind=' + r.kind + '）';
    } catch (e) {
        status.textContent = '挂载失败：' + (e && e.message || e);
    }
}

async function ensureFixtures() {
    if (!(await get('hello'))) await put('hello', new Blob(['HHub adapter 从 IndexedDB 读出的文本。'], { type: 'text/plain' }));
    if (!(await get('archive'))) {
        const resp = await fetch('../test/fixtures/sheets/sample.xlsx');
        await put('archive', await resp.blob());
    }
}

document.getElementById('mountText').addEventListener('click', async function () {
    await ensureFixtures();
    await mountRec({ name: 'hello.txt', key: 'hello', size: 39, fileType: 'text' });
});
document.getElementById('mountZip').addEventListener('click', async function () {
    await ensureFixtures();
    await mountRec({ name: 'sample.zip', key: 'archive', size: 18000 });
});

await ensureFixtures();
status.textContent = 'IndexedDB 夹具已就绪；选择上面一个挂载。';
