// hhub-preview 公共入口：零依赖、原生 ESM、无构建步骤。
import './builtins.js';
export { register, unregister, get, has, list, registry } from './registry.js';
export { previewKind, extOf, baseName, isCodeName, isTextKind, formatBytes } from './classify.js';
export { mount, destroy } from './mount.js';
export { readModelPackage, modelCandidates } from './formats/model_package.js';
export { createHHubAdapter, mountHHub, toPreviewRec, createArchiveAdapter } from './adapters/hhub.js';
export { text, code, image, json, xml, hex, audio, video, html, markdown, subtitle, geojson, calendar, notebook, musicxml, fb2, ofd, archive, font, comic, raster, db, sheet, pdf, model3d, model_package, mobi, epub, mhtml, webarchive } from './builtins.js';
