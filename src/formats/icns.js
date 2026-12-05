// formats/icns.js — ICNS 容器纯解析（TIFF 交给可选 UTIF）
// 从 HHub raster_data.js 迁入；Apache-2.0。
//
// ICNS = 4 字节 magic + 4 字节总长 + 若干 chunk（4 字节类型 + 4 字节长度 + 数据）。
// 现代图标大多数 chunk 直接是 PNG/JPEG；旧式 RLE（ic04/ic05）不在这里硬解，
// 由 raster.js 明确提示而不是显示空白。
const DIMS = {
    icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024,
    ic11: 32, ic12: 64, ic13: 256, ic14: 512, ic04: 16, ic05: 32,
};

function pngSize(bytes) {
    if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { w: dv.getUint32(16), h: dv.getUint32(20) };
}

/** @returns {{images:Array<{type:string,mime:string,width:number,height:number,bytes:Uint8Array}>}} */
export function parseIcns(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'icns') {
        throw new Error('不是 ICNS（magic 不是 icns）');
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const total = dv.getUint32(4);
    if (total < 8 || total > bytes.length) throw new Error('ICNS 长度字段异常');
    const images = [];
    let off = 8;
    while (off + 8 <= total) {
        const type = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
        const len = dv.getUint32(off + 4);
        if (len < 8 || off + len > total) break;
        const data = bytes.subarray(off + 8, off + len);
        const png = pngSize(data);
        let mime = '';
        if (png) mime = 'image/png';
        else if (data.length > 2 && data[0] === 0xff && data[1] === 0xd8) mime = 'image/jpeg';
        if (mime) {
            images.push({
                type, mime,
                width: png ? png.w : (DIMS[type] || 0),
                height: png ? png.h : (DIMS[type] || 0),
                bytes: data.slice(),
            });
        }
        off += len;
    }
    if (!images.length) throw new Error('ICNS 里没有可解码的 PNG/JPEG 图标（可能是旧式 RLE）');
    images.sort((a, b) => (b.width * b.height) - (a.width * a.height));
    // 同一尺寸只留第一张（避免 @2x 重复）
    const seen = new Set();
    return { images: images.filter(x => { const k = x.width + 'x' + x.height; if (seen.has(k)) return false; seen.add(k); return true; }) };
}

export const api = { parseIcns };
