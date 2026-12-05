// 格式模块注册表：纯 Map，不依赖 DOM；宿主/内置模块都通过它接入。
const modules = new Map();

function check(kind, mod) {
    const k = String(kind || '').trim();
    if (!k) throw new Error('kind 不能为空');
    if (!mod || typeof mod.render !== 'function') throw new Error(`模块 ${k} 必须提供 render(ctx)`);
    return k;
}

/**
 * @param {string} kind 分类结果（image/text/json…）
 * @param {{render:(ctx:object)=>any, destroy?:Function}} mod
 * @param {{replace?:boolean}} [opts]
 */
export function register(kind, mod, opts) {
    const k = check(kind, mod);
    if (modules.has(k) && !(opts && opts.replace)) {
        throw new Error(`模块 ${k} 已注册；覆盖请传 { replace: true }`);
    }
    modules.set(k, mod);
    return mod;
}

export function unregister(kind) {
    return modules.delete(String(kind || ''));
}

export function get(kind) {
    return modules.get(String(kind || '')) || null;
}

export function has(kind) {
    return modules.has(String(kind || ''));
}

export function list() {
    return Array.from(modules.keys()).sort();
}

export const registry = { register, unregister, get, has, list };
