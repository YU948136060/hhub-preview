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
| 3D | `model` | ✅ | GLB/自包含 GLTF/STL/OBJ/PLY/FBX/3MF；3D 整包 GLTF/OBJ/DAE/3DS |
| MOBI | `mobi` | ✅ | KF8 章节/目录/固定布局缩放+双页；进度/区域放大 |
| WebArchive | `webarchive` | ✅ | binary/XML plist；CSS/图片/字体内联；子框架展开 |
| EPUB | `epub` | ✅ | 章节/目录下拉/图片/媒体叠加（SMIL）/固定布局精确缩放/CFI 进度；page-spread 仍只在 HHub |
| Office | — | ⛔ | 依赖后端 LibreOffice，属于宿主 |
| HTML 沙箱 | — | ⛔ | HHub 的 `/html` 是宿主能力，不属于本库 |
| `/html` 能力桥 | — | ⛔ | 聊天/权限/通道，属于 HHub |

图例：✅ 对齐；🟡 部分/需宿主注入；⛔ 明确不在本库范围。

## 本地 parity 工具

```bash
HHUB_ROOT=/path/to/HHub npm run parity
```

`tools/parity-hhub.mjs` 直接 import 两边的纯解析器，对同一夹具做 deep-equal。
当前 **45/45**（2026-12-06）：

- 字幕 5（SRT/VTT/ASS/LRC + ASS 覆盖标签边界）
- ICS/VCF 3（含 VTODO）
- GeoJSON 3（features/stats/bounds）
- MusicXML 1
- Notebook 1
- FB2 2（full_demo + 无 id 真实样本）
- OFD 8（capability 4 + template-invoice 4，含 TemplatePage）
- MOBI 6（HUFF / 真实 HUFF / combo / KF8 固定/非固定 / AZW3）
- 字体 2（TTF + OTF）、ICNS 1
- Sheet 2（model + 合并/列宽边界）
- DB 6（quote/readonly/cell + SQL/ident/cell 边界）
- PDF 3（util + scale/page 边界 + zoom）
- WebArchive 2（binary plist + XML plist，主资源/子资源/子框架）

防“假通过”：

- 没有 HHub 源码时**默认 exit 2**，不再静默跳过；纯本库开发需显式 `PARITY_ALLOW_SKIP=1`；
- 任一侧返回 `undefined` 直接判失败（旧 `assert.deepEqual(undefined, undefined)` 会通过）；
- 关键结果额外做非空断言（FB2 目录、OFD 页对象、字体 family、Sheet cells 等）；
- 脚本内置 self-check：故意制造 mismatch / undefined，必须被计为失败，否则 harness 自身 exit 1；
- 不依赖 DOM；`release:check` 会强制实时 parity。

## 浏览器层 parity（2026-12-06）

纯解析器不覆盖 DOM/Canvas/iframe。新增 `npm run parity:browser`：

- 同一夹具分别在 **HHub 生产预览入口** 与 **hhub-preview demo** 中渲染；
- 比较“渲染事实”，不是逐像素：EPUB 章节数/标题/章节 iframe；PDF 页数/canvas/文本层；
  MOBI 节数/标题/章节 iframe；EPUB 媒体叠加段数/播放按钮/音频 blob/同步高亮；
  3D（GLB/PLY/FBX/3MF）网格数/三角形数/canvas；
  ZIP 3D 整包（GLTF+bin+tex / OBJ+MTL+tex / DAE+tex / 3DS+tex）；
  PDF 注释层/AcroForm（注释元素与表单控件数）；MOBI 进度保存/恢复、区域放大；
  MHTML 正文/脚本剥离/内嵌图 data:；WebArchive 正文/脚本剥离/图片与 CSS 背景 data:/外链 CSS/远程背景拦截/子框架；EPUB 固定页 600×800/缩放。
- 当前 **79/79**（启动 1 + EPUB 3 + EPUB 固定布局 4 + EPUB 媒体叠加 4 + PDF 3 + PDF 注释 4 + MOBI 3 + MOBI 进度/放大 4 + 单文件 3D 4×3=12 + ZIP 整包 4×3=12 + 7z/RAR adapter 2×3=6 + MHTML 3 + WebArchive 2×10=20）。

防假通过：

- 任一侧选择器不存在、数字为 0、两侧数字不等 → 失败；
- 7z/RAR 由宿主 `archive` adapter 提供，parity 工具用系统 `7z`/`rar` 验证 list/extract；
- 没有 Chrome 时 exit 3（明确跳过），不伪装通过；
- 已做变异验证：把 lib 的 EPUB 章节数改少 1，parity 立刻 `12/1`；
- 运行结束 `await page.close()`，不把 headless Chrome 留在后台。

用法：`HHUB_ROOT=/path/to/HHub npm run parity:browser`。

## parity 测试缺口

- 纯解析器已 45/45；**浏览器层**已 79/79（单文件 3D、ZIP 整包、7z/RAR adapter、PDF 注释层、MOBI 进度/放大、EPUB 固定布局/媒体叠加、MHTML、WebArchive 已对齐）；
  PDF Snake 是宿主游戏层；EPUB page-spread 双页只在 HHub；
- Markdown 的 wasm 解析器仍由宿主注入（不是本库模块）；
- 迁移每个格式时，先在 HHub 固定夹具与期望，再在本库加对应测试。
