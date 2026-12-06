// viewers/model_package.js — ZIP 3D 整包入口；渲染复用 model3d
import { readModelPackage, readArchivePackage } from '../formats/model_package.js';
import { model3d } from './model3d.js';

export const model_package = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const isZip = /\.zip$/i.test(ctx.rec.name || '');
        const pkg = isZip
            ? await readModelPackage(ctx.rec.blob, ctx.opts && ctx.opts.modelMain)
            : await readArchivePackage(ctx.rec, ctx.opts && ctx.opts.archive, ctx.opts && ctx.opts.modelMain);
        const mainRec = { name: pkg.mainName, size: pkg.mainBlob.size, blob: pkg.mainBlob };
        return model3d.render(Object.assign({}, ctx, {
            rec: mainRec,
            opts: Object.assign({}, ctx.opts, { modelPackage: pkg }),
        }));
    },
};

export default model_package;
