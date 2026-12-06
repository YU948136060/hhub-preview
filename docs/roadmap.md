# 路线

## v0.1 核心（已完成）

- 分类（170 代码扩展名 + 特殊文件名）、`previewKind`；
- 注册表、`mount/destroy`、错误呈现、清理函数；
- text/code/image/json/xml/hex 六个内置模块；
- 无构建 demo、Node 测试、GitHub Actions。

## v0.2 文本与容器（2026-12-05，已完成）

| 模块 | 状态 | 说明 |
|---|---|---|
| `markdown` | ✅ 入口 | 已注册；解析器由宿主 `opts.renderMarkdown` 注入，未注入退化为 text |
| `code` 高亮 adapter | ✅ | 宿主传 `highlight(text, ext)`；不把高亮库打进核心 |
| `audio` / `video` | ✅ | 原生 `<audio>/<video>` + 对象 URL + 销毁回收 |
| `html` | ✅ | iframe `sandbox=""` + CSP；禁脚本/网络 |
| `archive` | ✅ | 定义并实现 adapter：`list(rec)` / `extract(rec, path)`，不绑定 7z 后端 |
| Markdown 解析器本体 | ⏳ | 计划接入独立 wasm/纯 JS 模块，作为可选 peer |

## v0.3 纯解析器（低耦合，优先迁移）

从 HHub 迁移无 DOM/无网络的部分，并补 Node 测试：

- ✅ `subtitle`：SRT/VTT/ASS/LRC → cue 列表（2026-12-05，`src/formats/subtitle.js` + 时间轴 viewer）；
- ✅ `geojson`：数据校验/包围盒/统计 + Canvas 渲染（2026-12-05，`src/formats/geojson.js` + map viewer）；
- ✅ `calendar`：ICS/VCF 解析；
- ✅ `ipynb`：Notebook JSON → 单元格模型；
- ✅ `musicxml`：声部/小节/音符结构；
- ✅ `fb2`：XML → 章节/图片模型；
- ✅ `ofd`：JSZip + OFD XML 版式（可选 zip 模块）。

## v0.4 重模块（可选 peer）

| 模块 | 依赖 | 形态 |
|---|---|---|
| `pdf` | PDF.js | ✅ 2026-12-05：vendor PDF.js 4.10.38（Apache-2.0）懒加载 |
| `sheet` | SheetJS CE | ✅ 2026-12-05：vendor SheetJS（Apache-2.0）懒加载 |
| `model3d` | Three.js | ✅ 2026-12-06：GLB/GLTF/STL/OBJ/PLY/FBX/3MF；3D 整包 GLTF/OBJ/DAE/3DS |
| `ebook` | JSZip + 自研解析 | 纯 JS 模块 |
| `mobi` | 自研 | ✅ 2026-12-06：MOBI 6/KF8 章节、目录、图片/字体 data:；固定布局缩放/双页、进度、区域放大 |
| `raster` | UTIF / 自研 | ✅ 2026-12-05：ICNS 纯解析 + TIFF 懒加载 vendor UTIF（MIT） |
| `font` | 自研 | ✅ 2026-12-05：TTF/OTF/WOFF 元数据 + FontFace 样张；woff2 只识别容器 |
| `db` | sql.js wasm | ✅ 2026-12-05：vendor sql.js（MIT）懒加载，只读表/BLOB/SQL |

## v0.5 HHub 适配层

- `hhub-preview-adapter`：把 HHub 的 `rec`（IndexedDB、消息授权、`archiveChain`、
  后端 `/api/file/*`）适配为本库的 `{name,size,blob}` 与模块 opts；
- 逐格式 parity 测试：同一夹具在 HHub 与本库输出一致；
- 迁移完成前 HHub 保留完整实现，不做运行时依赖倒置。

## 迁移准入（每个模块）

1. 不依赖 HHub 全局、`?v=`、`file_preview.js`；
2. 纯逻辑与 DOM 分离，纯逻辑有 Node 测试；
3. 有夹具（≤ 仓库体积预算）；
4. 有 `mount`/`destroy` 生命周期测试；
5. 安全边界写进模块文档（网络/脚本/大小/消毒）。

## 非目标

- 后端转换（Office/HEIC/7z）与文件存储；
- 账号、权限、会话、聊天 UI；
- 上传/下载管理；
- 把 HHub 的全部业务代码搬进本仓库。

## 当前状态（v1.1.0，2026-12-06）

- 已发布 **v1.1.0**：`npm test` **89/0**，parity **45/45**（纯解析器）+
  **79/79**（浏览器层），HHub 运行时 adapter **7/0**；
- **30 个内置 viewer**；HHub 仍是完整实现的事实来源；
- 已知未迁移：Markdown 解析器本体（宿主注入）、PDF Snake（宿主游戏层）、
  EPUB page-spread 双页（只在 HHub）。EPUB 固定布局/CFI、媒体叠加、目录下拉、
  3D 单文件/整包、MOBI 进度/放大、MHTML、WebArchive 已迁移。

## v1.1（2026-12-06，已发布）

1. ✅ EPUB 基线（章节/标题/iframe/媒体叠加 SMIL/固定布局 600×800 缩放/CFI 进度）；
2. ✅ 3D 单文件 + ZIP 整包 + 7z/RAR adapter（GLTF/OBJ/DAE/3DS 外部贴图）；
3. ✅ PDF 基线（页数/canvas/文本层/AnnotationLayer/AcroForm）；Snake 是宿主游戏层；
4. ✅ MOBI 基线（节数/标题/iframe/进度恢复/区域放大）；
5. ✅ MHTML：MIME + Content-Location 资源内联；
6. ✅ WebArchive：binary/XML plist + CSS/图片/字体内联 + 子框架；
7. ✅ 每个新 parity 用例都能在行为改动时**真的变红**（不允许 skip 当通过）。

## v1.2 计划（未排期）

- Markdown 解析器本体：独立 wasm/纯 JS 可选 peer，不再要求宿主注入；
- EPUB page-spread 双页迁移（HHub 已先落地，本库仍单页）；
- 继续补浏览器层 parity（EPUB 书签/完整 CFI 范围、Office/HEIC 仍属宿主）。
