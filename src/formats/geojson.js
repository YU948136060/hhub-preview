// preview/geojson_data.js — GeoJSON 纯数据逻辑（无 DOM，Node 可测）
//
// 只做：几何规整 / 包围盒 / 点线面统计 / 墨卡托投影。
// 绘制与交互在 geojson.js，样式解析在 geojson_style.js。
export const GEOM_TYPES = Object.freeze([
    'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection',
]);

export const MAX_FEATURES = 3000;
export const MAX_VERTICES = 300000;
export const MAX_TEXT = 30 * 1024 * 1024;

/** 经纬度 → Web 墨卡托（x=经度弧度，y=ln(tan(π/4+φ/2))） */
export function mercator(lon, lat) {
    const phi = Math.max(-85.05112878, Math.min(85.05112878, Number(lat) || 0)) * Math.PI / 180;
    return { x: (Number(lon) || 0) * Math.PI / 180, y: Math.log(Math.tan(Math.PI / 4 + phi / 2)) };
}

function eachCoord(g, fn) {
    if (!g || typeof g !== 'object') return;
    if (g.type === 'GeometryCollection') {
        (g.geometries || []).forEach(function (x) { eachCoord(x, fn); });
        return;
    }
    (function walk(c) {
        if (!Array.isArray(c) || !c.length) return;
        if (typeof c[0] === 'number' && typeof c[1] === 'number') { fn(c[0], c[1]); return; }
        for (let i = 0; i < c.length; i++) walk(c[i]);
    })(g.coordinates);
}

/** 规整成 Feature 数组；非法/空 Feature 跳过，全空则抛错 */
export function extractFeatures(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('不是 JSON 对象');
    const wrap = function (f) {
        if (!f || typeof f !== 'object') return null;
        const g = f.geometry;
        if (!g || typeof g !== 'object' || GEOM_TYPES.indexOf(g.type) < 0) return null;
        const p = f.properties;
        return {
            type: 'Feature', id: f.id,
            properties: (p && typeof p === 'object' && !Array.isArray(p)) ? p : {},
            geometry: g,
        };
    };
    let list;
    if (obj.type === 'FeatureCollection') {
        if (!Array.isArray(obj.features)) throw new Error('FeatureCollection 缺少 features 数组');
        list = obj.features.map(wrap).filter(Boolean);
    } else if (obj.type === 'Feature') {
        const one = wrap(obj);
        list = one ? [one] : [];
    } else if (GEOM_TYPES.indexOf(obj.type) >= 0) {
        list = [{ type: 'Feature', properties: {}, geometry: obj }];
    } else {
        throw new Error('不是 GeoJSON（type=' + String(obj.type) + '）');
    }
    if (!list.length) throw new Error('GeoJSON 里没有可绘制的几何');
    return list;
}

/** 点数/线数/面数/顶点数（面按 Polygon 个数计，MultiPolygon 按子面计） */
export function geometryStats(features) {
    const s = { points: 0, lines: 0, polygons: 0, vertices: 0 };
    function bump(g) {
        if (!g || typeof g !== 'object') return;
        const t = g.type;
        if (t === 'GeometryCollection') { (g.geometries || []).forEach(bump); return; }
        if (t === 'Point') s.points++;
        else if (t === 'MultiPoint') s.points += (g.coordinates || []).length;
        else if (t === 'LineString') s.lines++;
        else if (t === 'MultiLineString') s.lines += (g.coordinates || []).length;
        else if (t === 'Polygon') s.polygons++;
        else if (t === 'MultiPolygon') s.polygons += (g.coordinates || []).length;
        eachCoord(g, function () { s.vertices++; });
    }
    features.forEach(function (f) { bump(f.geometry); });
    return s;
}

/** 经纬度包围盒；没有坐标返回 null */
export function computeBounds(features) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    features.forEach(function (f) {
        eachCoord(f.geometry, function (lon, lat) {
            if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
            if (lon < a) a = lon;
            if (lon > c) c = lon;
            if (lat < b) b = lat;
            if (lat > d) d = lat;
        });
    });
    return Number.isFinite(a) ? { minLon: a, minLat: b, maxLon: c, maxLat: d } : null;
}
