// adapters/hhub.js — 宿主 adapter 原型：把 HHub 风格记录映射成 hhub-preview 的 rec。
//
// HHub 的完整实现里有 IndexedDB blob、消息授权、archiveChain、Markdown 渲染器；
// 这些都不进本库。宿主只需提供以下能力（全部可选，按需实现）：
//   loadBlob(rec)                          → Blob
//   listArchive(rec)                       → [{path,dir,size}]
//   extractArchive(rec, path)              → Blob
//   renderMarkdown(text, ctx)              → DOM 节点
//   highlight(text, ext, ctx)              → DOM 节点
import '../builtins.js';
import { mount, destroy } from '../mount.js';

/** HHub 记录 → 本库 rec；只保留预览需要的字段。 */
export function toPreviewRec(rec, blob) {
    if (!rec) throw new Error('缺少记录');
    let meta = {};
    if (rec.metadata_json) {
        try { meta = typeof rec.metadata_json === 'string' ? JSON.parse(rec.metadata_json) : rec.metadata_json; }
        catch (e) { meta = {}; }
    }
    return {
        name: String(rec.name || rec.filename || meta.filename || 'file'),
        size: Number(rec.size) || Number(meta.size) || (blob ? blob.size : 0),
        blob: blob,
        fileType: rec.fileType || rec.file_type || meta.file_type || '',
    };
}

/** 把宿主的归档函数包成 `opts.archive`；不访问后端、不猜路径。 */
export function createArchiveAdapter(host) {
    if (!host || typeof host.listArchive !== 'function' || typeof host.extractArchive !== 'function') {
        throw new Error('archive adapter 需要 host.listArchive / host.extractArchive');
    }
    return {
        list: function (rec) { return host.listArchive(rec); },
        extract: function (rec, path) { return host.extractArchive(rec, path); },
    };
}

/**
 * 创建 HHub 宿主适配器。`mount` 会自动 loadBlob、注入 archive/markdown/highlight，
 * 然后调用核心 `mount`；返回 `{kind,destroy}`。
 */
export function createHHubAdapter(host) {
    if (!host || typeof host.loadBlob !== 'function') throw new Error('HHub adapter 需要 host.loadBlob(rec)');
    return {
        async mount(container, rec, opts) {
            const blob = rec && rec.blob ? rec.blob : await host.loadBlob(rec);
            if (!(blob instanceof Blob)) throw new Error('loadBlob 必须返回 Blob');
            const merged = Object.assign({}, opts || {});
            if (!merged.archive && host.listArchive && host.extractArchive) {
                const ad = createArchiveAdapter(host);
                // 核心只认识 {name,size,blob}；归档 adapter 必须闭包原始 rec（key 在 rec 上）
                merged.archive = {
                    list: function () { return ad.list(rec); },
                    extract: function (_previewRec, path) { return ad.extract(rec, path); },
                };
            }
            if (!merged.renderMarkdown && typeof host.renderMarkdown === 'function') {
                merged.renderMarkdown = host.renderMarkdown;
            }
            if (!merged.highlight && typeof host.highlight === 'function') {
                merged.highlight = host.highlight;
            }
            return mount(container, toPreviewRec(rec, blob), merged);
        },
        destroy: function (container) { destroy(container); },
    };
}

/** 一次性挂载的便捷函数（内部创建 adapter，用完不保留）。 */
export async function mountHHub(container, rec, host, opts) {
    return createHHubAdapter(host).mount(container, rec, opts);
}
