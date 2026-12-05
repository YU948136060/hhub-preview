// 仅用于给 Blob 补 MIME，让 <audio>/<video> 能按类型播放；不做转码。
const MIME = {
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
    flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg',
    mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
    m4v: 'video/mp4', mkv: 'video/x-matroska',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
};

export function mimeOf(name) {
    const s = String(name || '').toLowerCase();
    const i = s.lastIndexOf('.');
    return i < 0 ? '' : (MIME[s.slice(i + 1)] || '');
}

/** 已有 type 就不动；没有就按扩展名补，补不上返回原 Blob。 */
export function typedBlob(blob, name) {
    if (!blob) return blob;
    if (blob.type) return blob;
    const type = mimeOf(name);
    return type ? new Blob([blob], { type }) : blob;
}
