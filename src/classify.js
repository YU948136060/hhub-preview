// 文件分类：扩展名优先，服务端 fileType 兜底；不读文件内容、不联网。
import { CODE_EXTS, CODE_FILES } from './code-extensions.js';

const IMAGE = new Set(('png jpg jpeg gif webp avif bmp ico svg').split(' '));
const VIDEO = new Set(('mp4 webm ogv mov m4v mkv').split(' '));
const AUDIO = new Set(('mp3 wav ogg oga flac m4a aac opus').split(' '));
const ARCHIVE = new Set(('zip 7z rar tar gz tgz bz2 xz zst cbz cbt cbr cb7').split(' '));
const SUBTITLE = new Set(('srt vtt ass ssa lrc').split(' '));
const TEXT = new Set(('txt log nfo readme rst tex csv tsv').split(' '));
const XML = new Set(('xml xsl xslt plist rss atom xhtml').split(' '));

export function extOf(name) {
    const s = String(name || '').toLowerCase();
    const i = s.lastIndexOf('.');
    return i < 0 ? '' : s.slice(i + 1);
}

export function baseName(name) {
    return String(name || '').split(/[\\/]/).pop() || '';
}

function lower(s) { return String(s || '').toLowerCase(); }

/** 特殊文件名：`.env`、`Makefile`、`CMakeLists.txt`、`requirements.txt` 等。 */
export function isCodeName(name) {
    const base = lower(baseName(name));
    if (!base) return false;
    if (CODE_FILES.has(base)) return true;
    if (/^\.env(\..+)?$/.test(base)) return true;
    if (/^(dockerfile|makefile|gnumakefile)(\..+)?$/.test(base)) return true;
    if (/^requirements.*\.txt$/.test(base)) return true;
    return false;
}

/**
 * @param {string} name 文件名
 * @param {string} [fileType] 宿主分类：image/video/audio/archive/text/code/binary
 * @param {number} [size] 字节数（当前只做 API 保留，不参与分类）
 * @returns {{kind:string, code?:boolean}}
 */
export function previewKind(name, fileType, size) {   // eslint-disable-line no-unused-vars
    const ext = extOf(name);
    const ft = lower(fileType);
    if (IMAGE.has(ext) || ft === 'image') return { kind: 'image' };
    if (VIDEO.has(ext) || ft === 'video') return { kind: 'video' };
    if (AUDIO.has(ext) || ft === 'audio') return { kind: 'audio' };
    if (ext === 'cbz') return { kind: 'comic' };
    if (ARCHIVE.has(ext) || ft === 'archive') return { kind: 'archive' };
    if (SUBTITLE.has(ext)) return { kind: 'subtitle' };
    if (['glb', 'gltf', 'stl', 'obj', 'ply', 'fbx', '3mf'].includes(ext)) return { kind: 'model' };
    if (ext === 'mobi' || ext === 'azw' || ext === 'azw3' || ext === 'prc') return { kind: 'mobi' };
    if (ext === 'epub') return { kind: 'epub' };
    if (ext === 'pdf') return { kind: 'pdf' };
    if (ext === 'ipynb') return { kind: 'notebook' };
    if (ext === 'musicxml' || ext === 'mxl') return { kind: 'musicxml' };
    if (ext === 'fb2') return { kind: 'fb2' };
    if (ext === 'ofd') return { kind: 'ofd' };
    if (ext === 'ttf' || ext === 'otf' || ext === 'woff' || ext === 'woff2') return { kind: 'font' };
    if (ext === 'tif' || ext === 'tiff' || ext === 'icns') return { kind: 'raster' };
    if (['glb', 'gltf', 'stl', 'obj', 'ply', 'fbx', '3mf'].includes(ext)) return { kind: 'model' };
    if (ext === 'mobi' || ext === 'azw' || ext === 'azw3' || ext === 'prc') return { kind: 'mobi' };
    if (ext === 'epub') return { kind: 'epub' };
    if (ext === 'pdf') return { kind: 'pdf' };
    if (ext === 'db' || ext === 'sqlite' || ext === 'sqlite3' || ext === 's3db' || ext === 'sl3') return { kind: 'db' };
    if (['xlsx', 'xlsm', 'xlsb', 'xls', 'ods', 'fods', 'csv', 'tsv'].indexOf(ext) >= 0) return { kind: 'sheet' };
    if (ext === 'geojson') return { kind: 'geojson' };
    if (ext === 'ics' || ext === 'vcf') return { kind: 'calendar' };
    if (ext === 'md' || ext === 'markdown') return { kind: 'markdown' };
    if (ext === 'json' || ext === 'jsonc' || ext === 'json5') return { kind: 'json' };
    if (XML.has(ext)) return { kind: 'xml' };
    if (ext === 'mhtml' || ext === 'mht') return { kind: 'mhtml' };
    if (ext === 'webarchive') return { kind: 'webarchive' };
    if (ext === 'html' || ext === 'htm') return { kind: 'html' };
    if (isCodeName(name) || CODE_EXTS.has(ext)) return { kind: 'code', code: true };
    if (TEXT.has(ext) || ft === 'text') return { kind: 'text' };
    return { kind: 'hex' };
}

/** 文本类 kind：没有专用模块时可退化为纯文本。 */
export function isTextKind(kind) {
    return kind === 'text' || kind === 'code' || kind === 'markdown';
}

export function formatBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
    return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

export const SUPPORTED = Object.freeze({ IMAGE, VIDEO, AUDIO, ARCHIVE, TEXT, XML, SUBTITLE });
