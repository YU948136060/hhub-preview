// 挂载入口：分类 → 注册表 → 模块渲染；容器里的 DOM 由本模块统一管理。
import { previewKind, isTextKind } from './classify.js';
import { get, list } from './registry.js';
import { el } from './dom.js';

const cleanups = new WeakMap();

function destroyExisting(container) {
    const fn = cleanups.get(container);
    if (fn) {
        cleanups.delete(container);
        try { fn(); } catch (e) { /* 清理失败不影响重挂 */ }
    }
}

export function destroy(container) {
    destroyExisting(container);
    if (container) container.textContent = '';
}

/**
 * @param {HTMLElement} container 预览容器
 * @param {{name:string,size?:number,blob?:Blob,fileType?:string}} rec
 * @param {object} [opts] 传给模块（如 maxTextBytes）
 * @returns {Promise<{kind:string,destroy:Function,error?:Error}>}
 */
export async function mount(container, rec, opts) {
    if (!container) throw new Error('缺少预览容器');
    if (!rec || !rec.name) throw new Error('缺少文件记录（rec.name）');
    opts = opts || {};
    destroyExisting(container);
    container.textContent = '';
    const root = el('div', 'hpv-root');
    const foot = el('div', 'hpv-foot');
    container.appendChild(root);
    container.appendChild(foot);

    const kindInfo = previewKind(rec.name, rec.fileType, rec.size);
    // 宿主可以在明确知道文件实际类型时覆盖（如 ZIP 3D 整包 -> model_package）。
    let kind = opts.kind || kindInfo.kind;
    let mod = get(kind);
    let fallback = '';
    if (!mod && isTextKind(kind)) {
        mod = get('text');
        fallback = `${kind} 模块未注册，显示纯文本`;
    }
    if (!mod) {
        const msg = `未注册预览模块：${kind}（可用：${list().join(', ') || '无'}）`;
        root.appendChild(el('div', 'hpv-error', msg));
        foot.textContent = '预览失败';
        return { kind: kind, destroy: function () { destroy(container); }, error: new Error(msg) };
    }

    let done = false;
    const ctx = {
        rec: rec,
        kind: kind,
        opts: opts,
        root: root,
        foot: foot,
        setFoot: function (text) {
            foot.textContent = String(text == null ? '' : text) + (fallback ? ' · ' + fallback : '');
        },
    };
    let cleanup = null;
    try {
        cleanup = await mod.render(ctx);
        done = true;
    } catch (e) {
        root.textContent = '';
        root.appendChild(el('div', 'hpv-error', '预览失败：' + (e && e.message || e)));
        foot.textContent = fallback || '预览失败';
    }
    const destroyFn = function () {
        if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { /* ignore */ } }
        else if (mod && typeof mod.destroy === 'function') { try { mod.destroy(ctx); } catch (e) { /* ignore */ } }
        container.textContent = '';
    };
    cleanups.set(container, destroyFn);
    return { kind: kind, destroy: function () { destroy(container); }, error: done ? undefined : new Error('预览失败') };
}

export default mount;
