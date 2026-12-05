import { el } from '../dom.js';
import { formatBytes } from '../classify.js';
import {
    mercator, extractFeatures, geometryStats, computeBounds, MAX_FEATURES, MAX_TEXT,
} from '../formats/geojson.js';

const PALETTE = ['#3b82f6', '#f59e0b', '#22c55e', '#ef4444', '#a855f7', '#06b6d4'];
const PAD = 24;

function walkGeom(g, fn) {
    if (!g || typeof g !== 'object') return;
    if (g.type === 'GeometryCollection') { (g.geometries || []).forEach(x => walkGeom(x, fn)); return; }
    fn(g);
}

function colorOf(props, key, fallback) {
    const v = props && props[key];
    return typeof v === 'string' && v.length < 64 ? v : fallback;
}

export const geojson = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        if (ctx.rec.blob.size > MAX_TEXT) throw new Error('GeoJSON 超过 30MB，不预览');
        const raw = await ctx.rec.blob.text();
        let obj;
        try { obj = JSON.parse(raw); }
        catch (e) { throw new Error('GeoJSON 解析失败：' + (e && e.message || e)); }
        let features = extractFeatures(obj);
        const total = features.length;
        if (features.length > MAX_FEATURES) features = features.slice(0, MAX_FEATURES);
        const bounds = computeBounds(features);
        if (!bounds) throw new Error('GeoJSON 里没有有效坐标');
        const stats = geometryStats(features);

        const wrap = el('div', 'hpv-geo');
        const head = el('div', 'hpv-geo-head');
        head.appendChild(el('span', 'hpv-geo-title', ctx.rec.name || 'GeoJSON'));
        head.appendChild(el('span', 'hpv-geo-note', features.length + ' 个要素 · 点 ' + stats.points
            + ' / 线 ' + stats.lines + ' / 面 ' + stats.polygons
            + (total > features.length ? '（只画前 ' + MAX_FEATURES + ' 个）' : '')));
        const actions = el('div', 'hpv-geo-actions');
        const fitBtn = el('button', 'hpv-btn', '适应');
        const inBtn = el('button', 'hpv-btn', '放大');
        const outBtn = el('button', 'hpv-btn', '缩小');
        const jsonBtn = el('button', 'hpv-btn', 'JSON');
        [fitBtn, inBtn, outBtn, jsonBtn].forEach(b => { b.type = 'button'; actions.appendChild(b); });
        head.appendChild(actions);
        wrap.appendChild(head);

        const map = el('div', 'hpv-geo-map');
        const canvas = el('canvas', 'hpv-geo-canvas');
        map.appendChild(canvas);
        const pretty = el('pre', 'hpv-text hpv-geo-json');
        pretty.hidden = true;
        wrap.appendChild(map);
        wrap.appendChild(pretty);
        ctx.root.appendChild(wrap);

        const c2d = canvas.getContext('2d');
        if (!c2d) throw new Error('Canvas 不可用');
        let w = 0, h = 0, dpr = 1;
        let cx = 0, cy = 0, base = 1, zoom = 1, panX = 0, panY = 0;
        let jsonOn = false;

        function project(lon, lat) {
            const p = mercator(lon, lat);
            return {
                x: w / 2 + (p.x - cx) * base * zoom + panX,
                y: h / 2 - (p.y - cy) * base * zoom + panY,
            };
        }

        function fit() {
            const p1 = mercator(bounds.minLon, bounds.minLat);
            const p2 = mercator(bounds.maxLon, bounds.maxLat);
            const dx = Math.max(1e-9, p2.x - p1.x);
            const dy = Math.max(1e-9, p2.y - p1.y);
            cx = (p1.x + p2.x) / 2;
            cy = (p1.y + p2.y) / 2;
            base = Math.min((w - PAD * 2) / dx, (h - PAD * 2) / dy);
            if (!Number.isFinite(base) || base <= 0) base = 1;
            zoom = 1; panX = 0; panY = 0;
            draw();
        }

        function resize() {
            const r = map.getBoundingClientRect();
            w = Math.max(240, Math.round(r.width || 600));
            h = Math.max(220, Math.round(r.height || 420));
            dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            canvas.style.width = w + 'px';
            canvas.style.height = h + 'px';
            c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function draw() {
            if (jsonOn) return;
            c2d.clearRect(0, 0, w, h);
            features.forEach(function (f, i) {
                walkGeom(f.geometry, function (g) {
                    const p = f.properties || {};
                    if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
                        const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
                        polys.forEach(function (rings) {
                            c2d.beginPath();
                            (rings || []).forEach(function (ring) {
                                (ring || []).forEach(function (c, k) {
                                    const q = project(c[0], c[1]);
                                    if (k === 0) c2d.moveTo(q.x, q.y); else c2d.lineTo(q.x, q.y);
                                });
                                c2d.closePath();
                            });
                            c2d.fillStyle = colorOf(p, 'fill', PALETTE[i % PALETTE.length] + '55');
                            c2d.strokeStyle = colorOf(p, 'stroke', PALETTE[i % PALETTE.length]);
                            c2d.lineWidth = 1.5;
                            c2d.fill('evenodd');
                            c2d.stroke();
                        });
                    } else if (g.type === 'LineString' || g.type === 'MultiLineString') {
                        const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
                        lines.forEach(function (line) {
                            c2d.beginPath();
                            (line || []).forEach(function (c, k) {
                                const q = project(c[0], c[1]);
                                if (k === 0) c2d.moveTo(q.x, q.y); else c2d.lineTo(q.x, q.y);
                            });
                            c2d.strokeStyle = colorOf(p, 'stroke', PALETTE[i % PALETTE.length]);
                            c2d.lineWidth = 2;
                            c2d.stroke();
                        });
                    } else if (g.type === 'Point' || g.type === 'MultiPoint') {
                        const pts = g.type === 'Point' ? [g.coordinates] : g.coordinates;
                        pts.forEach(function (c) {
                            const q = project(c[0], c[1]);
                            c2d.beginPath();
                            c2d.arc(q.x, q.y, 4, 0, Math.PI * 2);
                            c2d.fillStyle = colorOf(p, 'marker-color', PALETTE[i % PALETTE.length]);
                            c2d.fill();
                            c2d.strokeStyle = '#fff';
                            c2d.lineWidth = 1;
                            c2d.stroke();
                        });
                    }
                });
            });
        }

        let dragging = false, lastX = 0, lastY = 0;
        canvas.addEventListener('pointerdown', function (e) {
            if (jsonOn) return;
            dragging = true; lastX = e.clientX; lastY = e.clientY;
            canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener('pointermove', function (e) {
            if (!dragging) return;
            panX += e.clientX - lastX;
            panY += e.clientY - lastY;
            lastX = e.clientX; lastY = e.clientY;
            draw();
        });
        canvas.addEventListener('pointerup', function () { dragging = false; });
        canvas.addEventListener('wheel', function (e) {
            if (jsonOn) return;
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
            zoom = Math.max(0.2, Math.min(20, zoom * factor));
            draw();
        }, { passive: false });
        fitBtn.addEventListener('click', fit);
        inBtn.addEventListener('click', function () { zoom = Math.min(20, zoom * 1.3); draw(); });
        outBtn.addEventListener('click', function () { zoom = Math.max(0.2, zoom / 1.3); draw(); });
        jsonBtn.addEventListener('click', function () {
            jsonOn = !jsonOn;
            if (jsonOn && !pretty.textContent) pretty.textContent = JSON.stringify(obj, null, 2);
            pretty.hidden = !jsonOn;
            map.hidden = jsonOn;
            jsonBtn.textContent = jsonOn ? '地图' : 'JSON';
        });

        resize();
        fit();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () {
            if (jsonOn) return;
            resize(); fit();
        }) : null;
        if (ro) ro.observe(map);
        ctx.setFoot('GeoJSON · ' + features.length + ' 个要素 · 点 ' + stats.points
            + ' / 线 ' + stats.lines + ' / 面 ' + stats.polygons + ' · 拖拽/滚轮 · ' + formatBytes(ctx.rec.blob.size));
        return function () {
            if (ro) ro.disconnect();
            canvas.width = canvas.height = 0;
        };
    },
};

export default geojson;
