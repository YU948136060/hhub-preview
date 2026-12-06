import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { modelCandidates, readModelPackage } from '../src/formats/model_package.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

test('整包候选：按 rank 排序，目录/非模型跳过', () => {
    const got = modelCandidates([
        'model/tex.png', 'model/scene.gltf', 'model/cube.obj',
        'model/dir/', 'model/scene.bin', 'model/a.fbx',
    ]);
    assert.deepEqual(got.map(c => c.path), ['model/scene.gltf', 'model/cube.obj', 'model/a.fbx']);
});

test('ZIP 整包：主模型 + 外部资源都映射出来', async () => {
    const bytes = readFileSync(path.join(HERE, 'fixtures/model3d/package-gltf.zip'));
    const pkg = await readModelPackage(new Blob([bytes]), '');
    assert.equal(pkg.mainName, 'model/scene.gltf');
    assert.ok(pkg.mainBlob.size > 0);
    assert.ok(pkg.resources.some(r => r.path === 'cube.bin'), '缺少 cube.bin');
    assert.ok(pkg.resources.some(r => r.path === 'tex.png'), '缺少 tex.png');
    assert.ok(pkg.packageSize > 0);
});

test('ZIP 整包：不存在的 mainPath 必须报错', async () => {
    const bytes = readFileSync(path.join(HERE, 'fixtures/model3d/package-gltf.zip'));
    await assert.rejects(() => readModelPackage(new Blob([bytes]), 'model/nope.gltf'), /找不到主模型/);
});
