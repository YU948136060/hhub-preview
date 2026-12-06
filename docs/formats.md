# 格式矩阵（v1.1）

> `hhub-preview` 只包含可独立开源的前端预览核心；Office/HEIC 后端转换、
> 聊天/权限、`/html` 沙箱属于宿主，不在这里。

## 已内置模块（30 个 viewer）

| kind | 模块 | 说明 | 上限 |
|---|---|---|---|
| `text` | `viewers/text.js` | 纯文本，`pre` + `textContent` | 20MB |
| `code` | `viewers/code.js` | 复用 text；高亮由宿主覆盖或 vendor 提供 | 20MB |
| `image` | `viewers/image.js` | `<img>` + `blob:`；PNG/JPEG/GIF/WebP/AVIF/BMP/ICO/SVG | 浏览器 |
| `json` | `viewers/json.js` | 可折叠树；对象/数组/原始值 | 20000 节点 |
| `xml` | `viewers/xml.js` | DOMParser 树 + 属性 | 20000 元素 |
| `hex` | `viewers/hex.js` | 16 字节/行 + ASCII；未知二进制兜底 | 1MB 显示 |
| `audio` | `viewers/audio.js` | 原生 `<audio controls>` + blob URL；类型按扩展名补 | 浏览器 |
| `video` | `viewers/video.js` | 原生 `<video controls>` + blob URL；类型按扩展名补 | 浏览器 |
| `html` | `viewers/html.js` | `iframe sandbox=""` + CSP；禁脚本/网络 | 5MB |
| `markdown` | `viewers/markdown.js` | 宿主 `opts.renderMarkdown`；未注入时纯文本 | 20MB |
| `subtitle` | `viewers/subtitle.js` | ASS/SSA、LRC、SRT、VTT；时间轴 + cue 列表 | 20MB / 3000 条 |
| `geojson` | `viewers/geojson.js` | Canvas 地图；拖拽/滚轮/JSON 切换 | 30MB / 3000 要素 |
| `calendar` | `viewers/calendar.js` | iCalendar 日程 / vCard 联系人卡片 | 20MB / 2000 项 |
| `notebook` | `viewers/notebook.js` | Jupyter 单元格/输出；Markdown/高亮可注入；不执行代码 | 30MB / 1000 单元格 |
| `musicxml` | `viewers/musicxml.js` | 声部/小节/音符/歌词结构（不是五线谱排版） | 20MB |
| `fb2` | `viewers/fb2.js` | FictionBook 2：章节/目录/注释/插图/表格/诗歌 | 20MB / 200 图 |
| `ofd` | `viewers/ofd.js` | OFD 版式：页面/TextObject/PathObject/ImageObject | 100MB / 100 页 |
| `archive` | `viewers/archive.js` | 宿主 adapter 的归档列表 + 内嵌/回调打开 | 2000 条展示 |
| `font` | `viewers/font.js` | TTF/OTF/WOFF 元数据 + FontFace 样张 | 40MB |
| `comic` | `viewers/comic.js` | CBZ（ZIP 图片）漫画阅读；自然排序/翻页 | 500 页 |
| `raster` | `viewers/raster.js` | ICNS 多尺寸 / TIFF 多页（可选 UTIF） | 50MB / TIFF 20 页 |
| `db` | `viewers/db.js` | SQLite：表/视图、BLOB、只读 SQL | 10MB / 200 行 |
| `sheet` | `viewers/sheet.js` | xlsx/xlsm/xlsb/xls/ods/fods/csv/tsv；多 sheet/合并/样式 | 30MB / 500 行 × 100 列 |
| `pdf` | `viewers/pdf.js` | PDF.js Canvas + 文本层 + AnnotationLayer（AcroForm/Link） | 50MB |
| `model` | `viewers/model3d.js` | GLB/GLTF/STL/OBJ/PLY/FBX/3MF；Orbit 旋转/缩放/平移 | 100MB |
| `model_package` | `viewers/model_package.js` | 3D 整包：GLTF+bin/贴图、OBJ+MTL/贴图、DAE/3DS+贴图 | 100MB |
| `mobi` | `viewers/mobi.js` | MOBI 6 / KF8：章节、目录、固定布局缩放/双页、进度、区域放大 | 100MB |
| `epub` | `viewers/epub.js` | EPUB 2/3：OPF/spine、章节目录、固定布局缩放、CFI 进度、SMIL 媒体叠加 | 16MB/章 |
| `mhtml` | `viewers/mhtml.js` | MIME multipart/related：HTML + Content-Location/CID 内嵌图；sandbox | 30MB |
| `webarchive` | `viewers/webarchive.js` | Safari binary/XML plist：CSS/图片/字体内联、子框架、sandbox | 30MB |

## 可选 peer / 宿主提供

| 能力 | 说明 |
|---|---|
| Markdown 解析器本体 | 入口已注册；`opts.renderMarkdown` 由宿主注入（HHub 用自研 wasm） |
| PDF Snake 游戏层 | HHub 宿主游戏层，不属于本库 |
| EPUB page-spread 双页 | 当前只在 HHub 实现；本库仍是单页 |
| Office / HEIC | 依赖后端 LibreOffice/转换器，属于宿主 |
| `/html` 沙箱与能力桥 | HHub 宿主能力，不属于本库 |
| 7z / RAR 解包 | `archive` 只定义 adapter；宿主提供 `list`/`extract` |
| WOFF2 元数据 | 只识别容器，不解析字体表 |
| MusicXML `.mxl` | 直接解析 `.musicxml`；`.mxl` 解包未做 |
| CBR / CB7 | 归 `archive`；`comic` 只认 ZIP 内图片 |

## 分类规则

1. 扩展名优先（小写，不带点）；
2. 代码特殊文件名（`.env`、`Makefile`、`CMakeLists.txt`、`requirements*.txt`）判为 code；
3. `fileType` 兜底：`image/video/audio/archive/text`；
4. 未知扩展名/二进制默认 `hex`；
5. 扩展名清单来自 HHub `preview/code_registry.json`（170 ext / 49 files）。

## 文本解码

默认 UTF-8（`Blob.text()`）。GBK/UTF-16 等编码由宿主解码后注册/覆盖模块，
核心不引入编码库。

## 当前边界

- 只读 `Blob`，不 fetch、不 eval、不把文件内容当 `innerHTML`；
- 每个格式模块自行限制大小/条目数，超出时显示明确错误/提示；
- PDF 不执行 PDF JavaScript，表单修改不写回文件；
- EPUB 目录只做平铺标题；书签/完整 CFI 文本范围未做；
- 所有模块在 `destroy()` 时回收对象 URL/事件监听/定时器。
