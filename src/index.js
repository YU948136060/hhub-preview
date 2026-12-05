// hhub-preview 公共入口：零依赖、原生 ESM、无构建步骤。
import { register, get } from './registry.js';
import { text } from './viewers/text.js';
import { code } from './viewers/code.js';
import { image } from './viewers/image.js';
import { json } from './viewers/json.js';
import { xml } from './viewers/xml.js';
import { hex } from './viewers/hex.js';
import { audio } from './viewers/audio.js';
import { video } from './viewers/video.js';
import { html } from './viewers/html.js';
import { markdown } from './viewers/markdown.js';
import { subtitle } from './viewers/subtitle.js';
import { geojson } from './viewers/geojson.js';
import { calendar } from './viewers/calendar.js';
import { notebook } from './viewers/notebook.js';
import { musicxml } from './viewers/musicxml.js';
import { fb2 } from './viewers/fb2.js';
import { ofd } from './viewers/ofd.js';
import { archive } from './viewers/archive.js';
import { font } from './viewers/font.js';
import { comic } from './viewers/comic.js';
import { raster } from './viewers/raster.js';
import { db } from './viewers/db.js';
import { sheet } from './viewers/sheet.js';
import { pdf } from './viewers/pdf.js';
import { model3d } from './viewers/model3d.js';
import { mobi } from './viewers/mobi.js';
import { epub } from './viewers/epub.js';

function builtin(kind, mod) {
    if (!get(kind)) register(kind, mod);
}

builtin('text', text);
builtin('code', code);
builtin('image', image);
builtin('json', json);
builtin('xml', xml);
builtin('hex', hex);
builtin('audio', audio);
builtin('video', video);
builtin('html', html);
builtin('markdown', markdown);
builtin('subtitle', subtitle);
builtin('geojson', geojson);
builtin('calendar', calendar);
builtin('notebook', notebook);
builtin('musicxml', musicxml);
builtin('fb2', fb2);
builtin('ofd', ofd);
builtin('archive', archive);
builtin('font', font);
builtin('comic', comic);
builtin('raster', raster);
builtin('db', db);
builtin('sheet', sheet);
builtin('pdf', pdf);
builtin('model', model3d);
builtin('mobi', mobi);
builtin('epub', epub);

export { register, unregister, get, has, list, registry } from './registry.js';
export { previewKind, extOf, baseName, isCodeName, isTextKind, formatBytes } from './classify.js';
export { mount, destroy } from './mount.js';
export { createHHubAdapter, mountHHub, toPreviewRec, createArchiveAdapter } from './adapters/hhub.js';
export { text, code, image, json, xml, hex, audio, video, html, markdown, subtitle, geojson, calendar, notebook, musicxml, fb2, ofd, archive, font, comic, raster, db, sheet, pdf, model3d, mobi, epub };
