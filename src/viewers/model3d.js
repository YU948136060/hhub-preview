import { el } from '../dom.js';
import { formatBytes } from '../classify.js';

const MAX_BYTES = 100 * 1024 * 1024;
const EMPTY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const THREE_URL = new URL('../vendor/three/three.module.js', import.meta.url).href;
const ORBIT_URL = new URL('../vendor/three/OrbitControls.js', import.meta.url).href;
const GLTF_URL = new URL('../vendor/three/GLTFLoader.js', import.meta.url).href;
const STL_URL = new URL('../vendor/three/STLLoader.js', import.meta.url).href;
const OBJ_URL = new URL('../vendor/three/OBJLoader.js', import.meta.url).href;
const PLY_URL = new URL('../vendor/three/PLYLoader.js', import.meta.url).href;
const FBX_URL = new URL('../vendor/three/FBXLoader.js', import.meta.url).href;
const TMF_URL = new URL('../vendor/three/3MFLoader.js', import.meta.url).href;
const MTL_URL = new URL('../vendor/three/MTLLoader.js', import.meta.url).href;
const COLLADA_URL = new URL('../vendor/three/ColladaLoader.js', import.meta.url).href;
const TDS_URL = new URL('../vendor/three/TDSLoader.js', import.meta.url).href;

export function fitDistance(radius, fovDeg, aspect) {
    const r = Math.max(Number(radius) || 0, 0.001);
    const vFov = (Number(fovDeg) || 45) * Math.PI / 180;
    const a = Math.max(Number(aspect) || 1, 0.0001);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * a);
    return Math.max(r / Math.sin(vFov / 2), r / Math.sin(hFov / 2)) * 1.15;
}

export const model3d = {
    async render(ctx) {
        if (!ctx.rec.blob) throw new Error('缺少文件内容（rec.blob）');
        const pkg = (ctx.opts && ctx.opts.modelPackage) || null;
        if ((pkg ? pkg.packageSize : ctx.rec.blob.size) > MAX_BYTES) throw new Error('3D 文件超过 100MB，不预览');
        const displayName = (pkg && pkg.mainName) || ctx.rec.name;
        const ext = String(displayName || '').toLowerCase().split('.').pop();
        if (['glb', 'gltf', 'stl', 'obj', 'ply', 'fbx', '3mf', 'dae', '3ds'].indexOf(ext) < 0) throw new Error('暂不支持该 3D 格式：' + ext);

        const THREE = await import(THREE_URL);
        const { OrbitControls } = await import(ORBIT_URL);
        const wrap = el('div', 'hpv-3d');
        const head = el('div', 'hpv-3d-head');
        head.appendChild(el('strong', '', displayName || '3D'));
        const meta = el('span', 'hpv-3d-meta', '正在解析…');
        head.appendChild(meta);
        const stage = el('div', 'hpv-3d-stage');
        const canvas = document.createElement('canvas');
        canvas.className = 'hpv-3d-canvas';
        stage.appendChild(canvas);
        const foot = el('div', 'hpv-3d-note', 'Three.js r160 · 拖拽旋转 / 滚轮缩放 / 右键平移');
        wrap.append(head, stage, foot);
        ctx.root.appendChild(wrap);

        // 整包模式：把包内条目映射成 blob: URL，loader 的相对路径（.bin/贴图）
        // 由 LoadingManager 解析；缺条目给 1×1 透明图，绝不回落网络。
        const blobUrls = [];
        let manager = null;
        function cleanPath(p) {
            let s = String(p || '').replace(/\\/g, '/');
            try { s = decodeURIComponent(s); } catch (e) {}
            return s.replace(/^\.?\//, '');
        }
        function lookupBlob(ref) {
            const p = cleanPath(ref);
            if (!p) return null;
            const base = p.split('/').pop();
            for (const r of (pkg ? pkg.resources : [])) {
                if (r.path === p || r.rootPath === p || r.path.split('/').pop() === base) return r.blob;
            }
            return null;
        }
        if (pkg) {
            manager = new THREE.LoadingManager();
            const cache = new Map();
            manager.setURLModifier(function (url) {
                if (/^(data|blob):/i.test(url)) return url;
                if (cache.has(url)) return cache.get(url);
                const b = lookupBlob(url);
                if (!b) return EMPTY_PNG;
                const u = URL.createObjectURL(b);
                blobUrls.push(u);
                cache.set(url, u);
                return u;
            });
        }

        let object;
        try {
            if (ext === 'glb') {
                const buf = await ctx.rec.blob.arrayBuffer();
                const m = await import(GLTF_URL);
                object = await new Promise(function (resolve, reject) {
                    new m.GLTFLoader(manager || undefined).parse(buf, '', function (gltf) { resolve(gltf.scene); }, reject);
                });
            } else if (ext === 'gltf') {
                const text = await ctx.rec.blob.text();
                const m = await import(GLTF_URL);
                object = await new Promise(function (resolve, reject) {
                    new m.GLTFLoader(manager || undefined).parse(text, '', function (gltf) { resolve(gltf.scene); }, reject);
                });
            } else if (ext === 'stl') {
                const m = await import(STL_URL);
                const geo = new m.STLLoader().parse(await ctx.rec.blob.arrayBuffer());
                object = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9dd7ff, metalness: 0.1, roughness: 0.6 }));
            } else if (ext === 'ply') {
                const m = await import(PLY_URL);
                const geo = new m.PLYLoader().parse(await ctx.rec.blob.arrayBuffer());
                geo.computeVertexNormals && geo.computeVertexNormals();
                object = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9dd7ff, metalness: 0.1, roughness: 0.6 }));
            } else if (ext === 'fbx') {
                const m = await import(FBX_URL);
                const loader = new m.FBXLoader(manager || undefined);
                // 单文件 FBX 的外部贴图不在手边：禁止 loader 去猜相对路径/联网。
                // 整包模式由 manager 映射到包内 blob，不再走这个屏蔽。
                if (!pkg) {
                    loader.manager.setURLModifier(function (url) {
                        return /^(data|blob):/i.test(url) ? url : EMPTY_PNG;
                    });
                }
                object = loader.parse(await ctx.rec.blob.arrayBuffer(), '');
            } else if (ext === '3mf') {
                const m = await import(TMF_URL);
                object = new m.ThreeMFLoader().parse(await ctx.rec.blob.arrayBuffer());
            } else if (ext === 'dae') {
                const m = await import(COLLADA_URL);
                const loader = new m.ColladaLoader(manager || undefined);
                if (!pkg) {
                    loader.manager.setURLModifier(function (url) {
                        return /^(data|blob):/i.test(url) ? url : EMPTY_PNG;
                    });
                }
                const collada = loader.parse(await ctx.rec.blob.text(), '');
                object = collada && (collada.scene || collada);
            } else if (ext === '3ds') {
                const m = await import(TDS_URL);
                const loader = new m.TDSLoader(manager || undefined);
                if (!pkg) {
                    loader.manager.setURLModifier(function (url) {
                        return /^(data|blob):/i.test(url) ? url : EMPTY_PNG;
                    });
                }
                object = loader.parse(await ctx.rec.blob.arrayBuffer(), '');
            } else {
                const m = await import(OBJ_URL);
                const loader = new m.OBJLoader(manager || undefined);
                const text = await ctx.rec.blob.text();
                if (pkg) {
                    const mm = /^\s*mtllib\s+(.+)$/mi.exec(text);
                    if (mm) {
                        const mtlName = String(mm[1]).trim().split(/\s+/)[0];
                        const mtlBlob = lookupBlob(mtlName);
                        if (!mtlBlob) throw new Error('OBJ 声明的 MTL 不在包内：' + mtlName);
                        const mtlMod = await import(MTL_URL);
                        const mtlLoader = new mtlMod.MTLLoader(manager);
                        const materials = mtlLoader.parse(await mtlBlob.text(), '');
                        if (materials && materials.preload) materials.preload();
                        loader.setMaterials(materials);
                    }
                }
                object = loader.parse(text);
            }
        } catch (e) {
            throw new Error('3D 解析失败：' + (e && e.message || e));
        }

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0b0d10);
        scene.add(new THREE.AmbientLight(0xffffff, 1.1));
        const dl = new THREE.DirectionalLight(0xffffff, 1.6);
        dl.position.set(4, 8, 6);
        scene.add(dl);
        scene.add(object);

        let meshes = 0;
        let triangles = 0;
        object.traverse(function (o) {
            if (!o.isMesh) return;
            meshes++;
            const g = o.geometry;
            if (g) triangles += g.index ? Math.round(g.index.count / 3) : Math.round((g.attributes.position ? g.attributes.position.count : 0) / 3);
            if (!o.material || (Array.isArray(o.material) && !o.material.length)) {
                o.material = new THREE.MeshStandardMaterial({ color: 0x9dd7ff });
            }
        });
        const box = new THREE.Box3().setFromObject(object);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const center = sphere.center.clone();
        const radius = Math.max(sphere.radius, 0.01);
        const grid = new THREE.GridHelper(Math.ceil(radius * 4), 10, 0x334155, 0x1f2937);
        grid.position.set(center.x, box.min.y, center.z);
        scene.add(grid);

        const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const camera = new THREE.PerspectiveCamera(45, 1, radius / 100, radius * 100);
        const controls = new OrbitControls(camera, canvas);
        controls.enableDamping = true;
        controls.target.copy(center);

        function resize() {
            const w = Math.max(240, stage.clientWidth || 600);
            const h = Math.max(240, Math.round(stage.clientHeight || 420));
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        }
        function resetView() {
            const d = fitDistance(radius, camera.fov, camera.aspect);
            camera.position.set(center.x + d * 0.8, center.y + d * 0.6, center.z + d * 0.8);
            camera.near = Math.max(radius / 1000, 0.001);
            camera.far = Math.max(radius * 100, 100);
            camera.updateProjectionMatrix();
            controls.target.copy(center);
            controls.update();
        }
        resize();
        resetView();
        meta.textContent = meshes + ' 网格 · ' + triangles.toLocaleString() + ' 三角形 · ' + formatBytes(pkg ? pkg.packageSize : ctx.rec.blob.size);
        ctx.setFoot('3D · ' + meshes + ' 网格 · ' + triangles + ' 三角形 · Three.js r160');
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () { resize(); }) : null;
        if (ro) ro.observe(stage);
        let raf = 0;
        function loop() { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); }
        loop();
        return function () {
            cancelAnimationFrame(raf);
            if (ro) ro.disconnect();
            controls.dispose();
            object.traverse(function (o) {
                if (o.geometry) o.geometry.dispose();
                if (o.material) {
                    (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m && m.dispose) m.dispose(); });
                }
            });
            renderer.dispose();
            canvas.width = canvas.height = 0;
            blobUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
        };
    },
};

export default model3d;
