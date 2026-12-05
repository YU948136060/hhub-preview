export function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
}

export function append(parent, child) {
    if (child) parent.appendChild(child);
    return child;
}

export const MAX_TEXT_BYTES = 20 * 1024 * 1024;
export const MAX_TREE_NODES = 20000;
export const MAX_HEX_BYTES = 1024 * 1024;
