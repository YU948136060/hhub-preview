// hhub-preview 公共入口：零依赖、原生 ESM、无构建步骤。
import { register, get } from './registry.js';
import { text } from './viewers/text.js';
import { code } from './viewers/code.js';
import { image } from './viewers/image.js';
import { json } from './viewers/json.js';
import { xml } from './viewers/xml.js';
import { hex } from './viewers/hex.js';

function builtin(kind, mod) {
    if (!get(kind)) register(kind, mod);
}

builtin('text', text);
builtin('code', code);
builtin('image', image);
builtin('json', json);
builtin('xml', xml);
builtin('hex', hex);

export { register, unregister, get, has, list, registry } from './registry.js';
export { previewKind, extOf, baseName, isCodeName, isTextKind, formatBytes } from './classify.js';
export { mount, destroy } from './mount.js';
export { text, code, image, json, xml, hex };
