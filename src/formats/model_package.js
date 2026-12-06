// formats/model_package.js — 3D 外部资源整包（ZIP）纯逻辑
//
// 主文件只是入口：GLTF 的 .bin/贴图、OBJ 的 MTL/贴图、FBX 的贴图都在包内。
// 这里只负责“找主模型 + 把包内条目读成 Blob”，不碰 DOM；渲染交给 model3d。
import { readZip } from './zip.js';

const MAX_PACKAGE_BYTES = 200 * 1024 * 1024;
const RANK = { gltf: 0, glb: 1, dae: 2, obj: 3, fbx: 4, '3ds': 5, ply: 6, stl: 7, '3mf': 8 };

export function modelExt(name) {
    const s = String(name || '').toLowerCase();
    const i = s.lastIndexOf('.');
    return i >= 0 ? s.slice(i + 1) : '';
}

/** 从条目路径里找主模型候选（按 rank 排序，路径作稳定次序）。 */
export function modelCandidates(paths) {
    const out = [];
    for (const p of paths || []) {
        const path = String(p || '');
        if (!path || path.endsWith('/')) continue;
        const ext = modelExt(path);
        if (RANK[ext] == null) continue;
        out.push({ path, ext, rank: RANK[ext] });
    }
    out.sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path));
    return out;
}

function mimeOf(name) {
    const e = modelExt(name);
    if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
    if (e === 'png') return 'image/png';
    if (e === 'webp') return 'image/webp';
    if (e === 'gif') return 'image/gif';
    if (e === 'bmp') return 'image/bmp';
    if (e === 'tga') return 'image/x-tga';
    if (e === 'bin') return 'application/octet-stream';
    if (e === 'gltf' || e === 'obj' || e === 'mtl' || e === 'dae' || e === 'glb') return 'text/plain';
    return 'application/octet-stream';
}

function dirOf(p) {
    const a = String(p || '').split('/');
    a.pop();
    return a.join('/');
}

/**
 * @param {Blob} blob ZIP
 * @param {string} [mainPath] 不传则按 candidates 取第一个
 * @returns {Promise<{mainName:string,mainBlob:Blob,resources:Array,packageSize:number,candidates:Array}>}
 */
export async function readModelPackage(blob, mainPath) {
    const zip = await readZip(blob);
    const candidates = modelCandidates(zip.names);
    if (!candidates.length) throw new Error('ZIP 里没有可识别的 3D 主模型（gltf/glb/obj/fbx/ply/stl/3mf）');
    const main = mainPath || candidates[0].path;
    if (!zip.has(main)) throw new Error('ZIP 里找不到主模型：' + main);
    const base = dirOf(main);
    const resources = [];
    let total = 0;
    for (const name of zip.names) {
        if (name === main || name.endsWith('/')) continue;
        const bytes = await zip.bytes(name);
        total += bytes.length;
        if (total > MAX_PACKAGE_BYTES) throw new Error('ZIP 包解压后超过 200MB');
        let rel = base && name.indexOf(base + '/') === 0 ? name.slice(base.length + 1) : name;
        if (rel.charAt(0) === '/') rel = rel.slice(1);
        resources.push({ path: rel, rootPath: name, blob: new Blob([bytes], { type: mimeOf(name) }) });
    }
    const mainBytes = await zip.bytes(main);
    return {
        mainName: main,
        mainBlob: new Blob([mainBytes], { type: mimeOf(main) }),
        resources,
        packageSize: blob.size,
        candidates,
    };
}


/**
 * 宿主 adapter 版整包（7z/RAR 等前端解不了的容器）。
 * @param {{name:string,size?:number,blob?:Blob}} rec
 * @param {{list:Function,extract:Function}} archive 宿主提供；extract 返回 Blob
 * @param {string} [mainPath]
 */
export async function readArchivePackage(rec, archive, mainPath) {
    if (!archive || typeof archive.list !== 'function' || typeof archive.extract !== 'function') {
        throw new Error('该整包需要宿主 archive adapter：{ list(rec), extract(rec,path) }');
    }
    const all = await archive.list(rec);
    const entries = (Array.isArray(all) ? all : []).filter(e => e && !e.dir && e.path);
    if (entries.length > 5000) throw new Error('整包条目过多（> 5000）');
    const candidates = modelCandidates(entries.map(e => e.path));
    if (!candidates.length) throw new Error('整包里没有可识别的 3D 主模型（gltf/glb/dae/obj/fbx/3ds/ply/stl/3mf）');
    const main = mainPath || candidates[0].path;
    if (!entries.some(e => e.path === main)) throw new Error('整包里找不到主模型：' + main);
    const base = dirOf(main);
    const resources = [];
    let total = 0;
    for (const e of entries) {
        if (e.path === main) continue;
        const blob = await archive.extract(rec, e.path);
        if (!(blob instanceof Blob)) throw new Error('宿主 extract 必须返回 Blob：' + e.path);
        total += blob.size;
        if (total > MAX_PACKAGE_BYTES) throw new Error('整包解压后超过 200MB');
        let rel = base && e.path.indexOf(base + '/') === 0 ? e.path.slice(base.length + 1) : e.path;
        if (rel.charAt(0) === '/') rel = rel.slice(1);
        resources.push({ path: rel, rootPath: e.path, blob });
    }
    const mainBlob = await archive.extract(rec, main);
    if (!(mainBlob instanceof Blob)) throw new Error('宿主 extract 必须返回 Blob：' + main);
    return {
        mainName: main,
        mainBlob,
        resources,
        packageSize: Number(rec.size) || total + mainBlob.size,
        candidates,
    };
}
