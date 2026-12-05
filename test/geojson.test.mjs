import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    extractFeatures, geometryStats, computeBounds, mercator, GEOM_TYPES,
} from '../src/formats/geojson.js';

const obj = JSON.parse(readFileSync(new URL('./fixtures/geojson/sample.geojson', import.meta.url), 'utf8'));
const features = extractFeatures(obj);

test('FeatureCollection → 5 个要素', () => {
    assert.equal(features.length, 5);
    assert.deepEqual(features.map(f => f.properties.name), ['测试多边形', '测试线', '测试点', '多点', '多面']);
    assert.ok(GEOM_TYPES.includes('MultiPolygon'));
});

test('点/线/面统计与包围盒', () => {
    assert.deepEqual(geometryStats(features), { points: 3, lines: 1, polygons: 3, vertices: 27 });
    assert.deepEqual(computeBounds(features), { minLon: 70, minLat: 5, maxLon: 145, maxLat: 50 });
});

test('单个 Feature / 裸 Geometry', () => {
    assert.equal(extractFeatures({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }).length, 1);
    assert.equal(extractFeatures({ type: 'Point', coordinates: [1, 2] }).length, 1);
    assert.throws(() => extractFeatures({ type: 'FeatureCollection', features: [] }), /没有可绘制/);
});

test('非法输入明确报错', () => {
    assert.throws(() => extractFeatures(null), /不是 JSON 对象/);
    assert.throws(() => extractFeatures({ type: 'Nope' }), /不是 GeoJSON/);
    assert.throws(() => extractFeatures({ type: 'FeatureCollection' }), /features/);
    assert.throws(() => extractFeatures({ type: 'Feature', geometry: null }), /没有可绘制/);
    assert.throws(() => extractFeatures({ type: 'FeatureCollection', features: [null, { type: 'Feature' }] }), /没有可绘制/);
});

test('墨卡托投影与极区截断', () => {
    const p = mercator(0, 0);
    assert.ok(Math.abs(p.x) < 1e-12 && Math.abs(p.y) < 1e-12);
    assert.ok(Math.abs(mercator(0, 90).y - Math.PI) < 0.01);
    assert.ok(Math.abs(mercator(0, -90).y + Math.PI) < 0.01);
});
