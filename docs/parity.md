# HHub → hhub-preview parity

这是**人工维护**的迁移矩阵，不是自动 parity 测试。原则：迁移完成前 HHub 的
`static/js/social/preview/` 仍是完整实现；本库只保留可独立开源的部分。

| HHub 模块 | hhub-preview | 状态 | 差异 |
|---|---|---|---|
| text/code/hex | `text`/`code`/`hex` | ✅ | 高亮由宿主注入，不内置 syntect |
| image | `image` | ✅ | 原生 `<img>` |
| JSON/XML 树 | `json`/`xml` | ✅ | 安全 DOM 树 |
| Markdown | `markdown` | 🟡 | 入口在；解析器由宿主 `renderMarkdown` 注入 |
| 字幕/歌词 | `subtitle` | ✅ | ASS/LRC/SRT/VTT；时间轴视图 |
| GeoJSON | `geojson` | ✅ | Canvas 地图 |
| ICS/VCF | `calendar` | ✅ | 日程/联系人卡片 |
| Notebook | `notebook` | ✅ | 不执行代码；HTML 输出默认不渲染 |
| MusicXML | `musicxml` | ✅ | 结构视图，不是五线谱 |
| FB2 | `fb2` | ✅ | 阅读器 |
| OFD | `ofd` | ✅ | 原生 ZIP；近似版式 |
| archive | `archive` | ✅ | 宿主 adapter |
| font | `font` | ✅ | TTF/OTF/WOFF；woff2 只识别容器 |
| comic | `comic` | ✅ | CBZ（ZIP 图片） |
| raster | `raster` | ✅ | ICNS/TIFF（UTIF） |
| db | `db` | ✅ | sql.js 只读 |
| sheet | `sheet` | ✅ | SheetJS |
| pdf | `pdf` | ✅ | PDF.js Canvas + 文本层 |
| 3D | `model` | ✅ | GLB/自包含 GLTF/STL/OBJ；PLY/FBX/3MF 待 |
| MOBI | `mobi` | 🟡 | KF8 章节/目录/固定布局缩放+双页；进度/区域放大待 |
| EPUB | `epub` | 🟡 | 章节/图片；媒体叠加/CFI/固定布局缩放待 |
| Office | — | ⛔ | 依赖后端 LibreOffice，属于宿主 |
| HTML 沙箱 | — | ⛔ | HHub 的 `/html` 是宿主能力，不属于本库 |
| `/html` 能力桥 | — | ⛔ | 聊天/权限/通道，属于 HHub |

图例：✅ 对齐；🟡 部分/需宿主注入；⛔ 明确不在本库范围。

## 本地 parity 工具

```bash
HHUB_ROOT=/path/to/HHub npm run parity
```

`tools/parity-hhub.mjs` 直接 import 两边的纯解析器，对同一夹具做 deep-equal。当前 **26/26**：

- 字幕 4（SRT/VTT/ASS/LRC）
- ICS/VCF 2
- GeoJSON 3（features/stats/bounds）
- MusicXML 1
- Notebook 1
- FB2 1
- OFD 4（catalog/document/page/resources）
- MOBI 3（HUFF/KF8 固定/非固定）
- 字体 1、ICNS 1
- Sheet 1、DB 3、PDF 1

不依赖 DOM；没有 HHub 源码时脚本明确跳过（退出 0），不进 CI。
发布门禁 `npm run release:check` 会要求 HHub 源码并强制跑实时 parity。

## parity 测试缺口

- 还没有“同一夹具在 HHub 与本库输出一致”的自动测试；
- Markdown 的 wasm 解析器、MOBI 进度/区域放大、3D 外部资源整包尚未迁移；
- 迁移每个格式时，先在 HHub 固定夹具与期望，再在本库加对应测试。
