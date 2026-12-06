# Changelog

## 1.1.0 — 2026-12-06

- **3D**：新增 PLY / FBX / 3MF loader；ZIP 整包外部资源（GLTF+bin/贴图、
  OBJ+MTL/贴图、DAE/3DS+贴图）；7z/RAR 由宿主 archive adapter 提供。
- **PDF**：AnnotationLayer（AcroForm 文本/复选框/Choice、Link）叠加在 Canvas/TextLayer 上；
  表单只在本页内存，不写回文件。
- **MOBI/KF8**：阅读进度保存/恢复；区域放大；固定布局缩放/双页继续可用。
- **EPUB**：媒体叠加（SMIL）播放与逐句高亮；固定布局 600×800 等比缩放；
  CFI 子集生成/解析/本机进度恢复；目录下拉（章节 title）。
- **MHTML**：multipart/related + Content-Location/CID 内嵌图，无脚本 sandbox。
- **WebArchive**：Safari binary/XML plist；CSS/图片/字体内联、子框架展开、
  远程背景与 `javascript:` 拦截，无脚本 sandbox。
- 分类/注册表新增上述 kind；内置 viewer **30 个**。
- 测试 **89/0**；纯解析器 parity **45/45**；浏览器层 parity **79/79**；
  HHub 运行时 adapter **7/0**。

边界：Markdown 解析器仍由宿主注入；PDF Snake 是 HHub 宿主游戏层；
EPUB page-spread 双页暂只在 HHub；Office/HEIC 等后端转换不在本库。


## 1.0.2 — 2026-12-05

- `toPreviewRec` 支持 HHub 消息形状：`metadata_json.filename/size/file_type`、
  `resource_url`（真实消息里不叫 `url`）。
- HHub 运行时验证通过：真登录 → 真上传 → 真文件消息 → adapter 挂载（2/0）。
  验证脚本在 HHub `tools/browser/hhub_preview_adapter_e2e.mjs`，不在本仓库。
- 测试仍 **67/0**（适配器测试加强），parity 26/26。

## 1.0.1 — 2026-12-05

- parity 扩到 **26/26**：新增字体 TTF、ICNS 容器对比。
- 发布门禁 `release:check` 现在覆盖 26 项实时 parity。
- 文档同步更新 parity/release README 计数。

## 1.0.0 — 2026-12-05

首个 1.0：核心 API、27 个内置模块、adapter 原型、发布门禁稳定。

- 文档补全：`docs/api.md`、`docs/security.md`、`CONTRIBUTING.md`、`SECURITY.md`
- `package.json` 导出面整理：`builtins` / `adapters/*` / `formats/*` / `viewers/*`
- 测试 **67/0**；live parity **24/24**；`release:check` 通过
- 已知边界：Markdown 解析器需宿主注入；Office/HTML 沙箱属于 HHub 宿主；
  HHub 运行时真实消息记录的 adapter 验证仍待完成

## 0.5.4 — 2026-12-05

- adapter 真实浏览器存储验证：`demo/hhub-adapter.html`
  - IndexedDB 存 Blob，模拟 HHub `loadBlob`
  - `listArchive`/`extractArchive` 用本库 `readZip` 解析 ZIP
  - 修复：adapter 注入的 archive 必须闭包**原始 HHub rec**，否则核心映射后的 rec 丢失 `key`
- 拆分 `src/builtins.js`：直接 import adapter 时也会注册内置模块
- 文档：`docs/adapters/hhub.md` 增加 IndexedDB demo 与绑定说明

## 0.5.3 — 2026-12-05

- 新增发布门禁 `npm run release:check`（`tools/release-check.mjs`）
  - 版本/CHANGELOG/git 干净检查
  - 强制 `npm test` + 实时 HHub parity
  - tag 已存在则拒绝
- 新增 [docs/release.md](docs/release.md)，明确公开 CI 无法拉 HHub、parity 必须在本地发布机跑。
- 文档/README 增加发布门禁入口。

## 0.5.2 — 2026-12-05

- 新增 `epub`：EPUB 2/3 章节阅读
  - container.xml → OPF → metadata/manifest/spine
  - 章节 XHTML 在 `sandbox=""` iframe 中渲染
  - `<img>` 相对资源从 ZIP 内联成 data:；脚本/iframe/on* 移除
  - CSP 仅 data: 图片/字体；不联网
  - 16MB/章上限
- 分类新增 `epub`。
- 测试 **67/0**（新增 3 条）；浏览器 smoke 验证 4 章、切换、销毁。
- 夹具：`test/fixtures/ebooks/full-capability.epub`。

## 0.5.1 — 2026-12-05

- 新增 `tools/parity-hhub.mjs` + `npm run parity`
  - 直接 import HHub 与 hhub-preview 的纯解析器
  - 同一夹具 deep-equal：字幕/ICS/VCF/GeoJSON/MusicXML/Notebook/FB2/OFD/MOBI/Sheet/DB/PDF
  - 当前 **24/24**；无 HHub 源码时明确跳过
- 文档：`docs/parity.md` 增加运行方式与覆盖清单。

## 0.5.0 — 2026-12-05

- KF8 固定布局
  - iframe 按 600×800 等页面尺寸自动缩放（适应舞台）
  - 双页配对：显式 page-spread / 封面单页 / rtl 反转
  - 单页/双页切换；位置显示配对数
- 新增 [docs/parity.md](docs/parity.md)：HHub 模块迁移矩阵与已知差异。
- 测试 **64/0**（新增双页配对 1 条）；浏览器 smoke 验证固定布局缩放 0.375、双页 1208px。
- 版本进入 v0.5（parity/发布阶段）。

## 0.4.9 — 2026-12-05

- `mobi` 升级为 KF8/MOBI 6 章节阅读
  - 迁入 `mobi_index`/`mobi_kf8`/`mobi_toc`/`mobi_fixed`/`mobi_font`/`mobi_book`/`mobi_html`
  - 章节列表/上一节/下一节/目录 select
  - 章节 HTML 在 `sandbox=""` iframe 中渲染；CSP 仅 data: 图片/字体
  - 固定布局标记；缩放/双页仍待
- 修复第二节位置文字未加入导航。
- 测试 **63/0**（新增 KF8 结构 1 条）；浏览器 smoke 验证 2 节正文/切换/销毁。
- 夹具：`sample-kf8-minimal.azw3`、`sample-kf8-fixed.azw3`。

## 0.4.8 — 2026-12-05

- 新增宿主 adapter 原型：`src/adapters/hhub.js`
  - `toPreviewRec` / `createArchiveAdapter` / `createHHubAdapter` / `mountHHub`
  - 宿主注入 `loadBlob`、`listArchive`/`extractArchive`、`renderMarkdown`、`highlight`
  - 不绑定 HHub 后端/授权；文档 `docs/adapters/hhub.md`
- 测试 **62/0**（新增 3 条映射/转发）；浏览器 smoke 验证文本与归档 adapter。
- 这是原型：尚未接入 HHub 运行时，也没有 parity 测试。

## 0.4.7 — 2026-12-05

- 新增 `mobi`：MOBI/AZW3 基础文本预览
  - PalmDB 记录表、PalmDOC 头、MOBI 头/EXTH
  - PalmDOC LZ77 与 HUFF/CDIC 解压
  - HTML → 纯文本（段落/换行/常见实体）
  - 100MB 上限；显示前 2MB
  - **限制**：KF8 版式/图片/目录/字体/进度未还原
- 分类新增 `mobi`（mobi/azw/azw3/prc）。
- 测试 **59/0**（新增 3 条）。
- 夹具：`test/fixtures/ebooks/sample-huff.mobi`、`sample-combo.mobi`。

## 0.4.6 — 2026-12-05

- 新增 `model`：3D 预览
  - vendor Three.js r160（MIT）懒加载；OrbitControls
  - GLB / 自包含 GLTF / STL / OBJ
  - 自动取景/网格/环境光+平行光；网格/三角形统计
  - 100MB 上限；外部 `.bin`/贴图仍要求整包（未接入）
- 分类新增 `model`（glb/gltf/stl/obj）。
- 测试 **56/0**（新增 fitDistance 1 条）；浏览器 smoke 验证 GLB 1 三角形、STL 4 三角形。
- 夹具：`test/fixtures/model3d/`；vendor：`src/vendor/three/`。

## 0.4.5 — 2026-12-05

- 新增 `pdf`：PDF.js 4.10.38（Apache-2.0）懒加载
  - Canvas 渲染 + 可选文本层
  - 上一页/下一页/页码输入/±缩放/适合宽度
  - 不执行 PDF 脚本；加密 PDF 明确提示
  - 50MB 上限
- 分类新增 `pdf`（之前缺内置模块）。
- 测试 **55/0**（新增 2 条纯计算）；浏览器 smoke 验证 2 页/文本层/翻页。
- 夹具：`test/fixtures/pdf/sample.pdf`；vendor：`src/vendor/pdfjs/`。

## 0.4.4 — 2026-12-05

- 新增 `sheet`：表格预览
  - vendor SheetJS CE 0.18.12（Apache-2.0）懒加载
  - xlsx/xlsm/xlsb/xls/ods/fods/csv/tsv
  - 多 sheet、合并单元格、列宽/行高、样式白名单
  - 只读；公式不计算，图表/图片不显示
  - 30MB / 500 行 / 100 列 / 20000 格上限
- 分类新增 `sheet`（csv/tsv 不再落 text）。
- 测试 **53/0**（新增 4 条纯模型）。
- 浏览器 smoke：xlsx 2 sheet、CSV。
- 夹具：`test/fixtures/sheets/`；vendor：`src/vendor/sheetjs/`。

## 0.4.3 — 2026-12-05

- 新增 `db`：SQLite 只读预览
  - vendor `sql.js`（MIT）懒加载，整库进内存，`PRAGMA query_only`
  - 表/视图列表、行浏览、BLOB 图片/十六进制、只读 SQL 查询
  - 不写回原文件；10MB / 200 行上限
- 分类新增 `db`（`.db/.sqlite/.sqlite3/.s3db/.sl3`）。
- 修复表元素与侧栏按钮同名 class 的样式冲突。
- 测试 **49/0**（新增 4 条纯逻辑）；浏览器 smoke 验证表/行/BLOB/查询。
- 夹具：`test/fixtures/db/demo.sqlite`；vendor：`src/vendor/sqljs/`。

## 0.4.2 — 2026-12-05

- 新增 `raster`：ICNS / TIFF
  - ICNS：PNG/JPEG chunk、多尺寸切换、同尺寸去重；旧式 RLE 明确报错
  - TIFF：懒加载 vendor UTIF.js（MIT），多页翻页、Canvas RGBA
  - 50MB 上限；不上传
- 分类新增 `raster`（`.icns/.tif/.tiff`）。
- 测试 **46/0**（新增 2 条）；浏览器 smoke 验证 ICNS 6 尺寸 + TIFF 2 页。
- 夹具：`test/fixtures/raster/`；vendor：`src/vendor/UTIF.js` + `UTIF-LICENSE`。

## 0.4.1 — 2026-12-05

- 新增 `comic`：CBZ 漫画阅读
  - 复用原生只读 ZIP；PNG/JPEG/GIF/WebP/AVIF
  - 自然排序（page2 < page10）、翻页/当前位置、键盘左右
  - 当前页 blob URL 切换即回收
- 分类 `.cbz` 从 archive 改为 comic；CBR/CB7 仍归 archive。
- 测试 **44/0**（新增 3 条）；浏览器 smoke 验证 3 页翻页。
- 夹具：`test/fixtures/comic/sample.cbz`。

## 0.4.0 — 2026-12-05

- 新增 `font`：TTF/OTF/WOFF1 元数据（name/head/maxp/cmap）、码位/汉字覆盖统计；
  FontFace 样张（多字号/中英混排）；WOFF2 只识别容器并交给浏览器渲染；
  不解析 WOFF2 的 Brotli 表，保持零依赖。
- 分类新增 `font` kind；测试 **41/0**（新增 3 条）。
- 夹具：`test/fixtures/font/sample.ttf`（JetBrains Mono）。

## 0.3.7 — 2026-12-05

- 新增 `archive`：宿主 adapter 驱动的归档列表
  - `opts.archive = { list(rec), extract(rec, path) }`
  - 条目点击 → `opts.onOpen` 或内嵌递归预览
  - 返回列表、销毁清理；不绑定 7z/后端
- 分类 `archive` 现在有内置模块（无 adapter 时明确报错）。
- 浏览器 smoke 验证列表/目录/嵌套/返回/onOpen/销毁。
- 测试仍 **38/0**（archive 依赖 DOM/adapter，未加 Node 单测）。

## 0.3.6 — 2026-12-05

- 新增 `ofd`：OFD 版式预览
  - 原生只读 ZIP（store/deflate-raw，无 JSZip 依赖）
  - OFD.xml / Document.xml / Pages Content.xml / Res 资源
  - TextObject、PathObject（AbbreviatedData→SVG path）、ImageObject
  - 多页翻页、模板 Background/Foreground 叠加
  - 近似版式：不还原嵌入字体/签章/CTM
- 新增 `src/formats/zip.js`：零依赖只读 ZIP 解包。
- 分类新增 `ofd` kind；测试 **38/0**（新增 4 条）。
- 夹具：`test/fixtures/ofd/`。

## 0.3.5 — 2026-12-05

- 新增 `fb2`：FictionBook 2 解析/阅读器
  - 元数据、封面、`<binary>` 内嵌图片
  - section/目录（无 id 自动 `auto-sN` 锚点）、注释 body
  - p/subtitle/epigraph/cite/poem/table/image/empty
  - emphasis/strong/strike/sub/sup/code/a/image 行内
  - 站内脚注与目录跳转；外链只认 http(s)
- 分类新增 `fb2` kind；测试 **34/0**（新增 5 条）。
- 夹具：`test/fixtures/fb2/full_demo.fb2`。

## 0.3.4 — 2026-12-05

- 新增 `musicxml`：MusicXML score-partwise 解析（part-list、measure、note、pitch/alter、
  rest/chord、lyric、duration/type）与结构卡片；不做五线谱排版。
- 复用迁入的极简 XML 解析（命名空间 localName / CDATA / 实体，不展开 DTD）。
- 分类新增 `musicxml` kind；测试 **29/0**（新增 4 条）。
- 夹具：`test/fixtures/musicxml/sample.musicxml`。

## 0.3.3 — 2026-12-05

- 新增 `notebook`：Jupyter nbformat 4.x（兼容 3 worksheets）单元格/输出解析；
  Markdown/代码高亮可注入，HTML/SVG 输出默认不渲染；不执行代码。
- 分类新增 `notebook` kind；测试 **25/0**（新增 5 条）。
- 夹具：`test/fixtures/notebook/sample.ipynb`。

## 0.3.2 — 2026-12-05

- 新增 `calendar`：iCalendar（VEVENT/VTODO/VJOURNAL、折行、UTC/日期/TZID、DURATION、
  RRULE、VALARM、参与人）与 vCard 2.1/3.0/4.0（QP、PHOTO、ORG/TEL/EMAIL/ADR）。
- 日历/联系人卡片视图；PHOTO 仅接受内嵌 `data:image/*`。
- 分类新增 `calendar` kind；测试 **20/0**（新增 3 条）。
- 夹具：`test/fixtures/calendar/`。

## 0.3.1 — 2026-12-05

- 新增 `geojson`：纯解析/包围盒/点线面统计（`src/formats/geojson.js`）+
  Canvas 地图 viewer（墨卡托、适应/缩放/拖拽、JSON 切换）；30MB / 3000 要素上限。
- 分类新增 `geojson` kind；测试 **17/0**（新增 5 条）。
- 移除不存在的 HHub GitHub 链接：HHub 主体非公开仓库，NOTICE/README 只保留项目事实。

## 0.3.0 — 2026-12-05

- 新增 `subtitle`：ASS/SSA、LRC、SRT、VTT 纯解析（`src/formats/subtitle.js`）+
  时间轴/字幕舞台/cue 列表 viewer；播放仅推进时间轴，支持 0.5×–2× 与点击跳转。
- 分类新增 `subtitle` kind；`.srt/.vtt/.ass/.ssa/.lrc` 不再落 text。
- 测试 **12/0**（新增 5 条字幕解析）；浏览器手工 smoke 验证字幕渲染/跳转/销毁。
- 夹具：`test/fixtures/subtitle/`。

## 0.2.0 — 2026-12-05

- 新增 `audio` / `video`：原生控件 + blob URL + 销毁时暂停/回收；按扩展名补 MIME。
- 新增 `html`：`iframe sandbox=""` + CSP（禁脚本/网络/表单），5MB 上限。
- 新增 `markdown`：注册入口；解析器由宿主 `opts.renderMarkdown(text, ctx)` 注入，
  未注入/失败时安全退化为纯文本。
- 新增 `opts.highlight(text, ext, ctx)` 代码高亮 hook；高亮结果必须是 DOM 节点，
  失败回退纯文本。
- 测试仍为 Node 纯逻辑；浏览器 smoke（手工）覆盖 10 个内置模块。

## 0.1.0 — 2026-12-05

- 首个公开版本：分类（170 扩展名 + 49 特殊文件名）、registry、`mount/destroy`、
  text/code/image/json/xml/hex、无构建 demo、Node 测试、GitHub Actions。
