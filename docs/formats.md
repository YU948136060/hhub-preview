# 格式矩阵（v0.3）

## 已内置模块

| kind | 模块 | 说明 | 上限 |
|---|---|---|---|
| `text` | `viewers/text.js` | 纯文本，`pre` + `textContent` | 20MB |
| `code` | `viewers/code.js` | 复用 text；高亮由宿主覆盖或后续模块提供 | 20MB |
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
| `pdf` | `viewers/pdf.js` | PDF.js Canvas + 文本层；翻页/缩放/适合宽度 | 50MB |
| `model` | `viewers/model3d.js` | GLB/GLTF/STL/OBJ；Orbit 旋转/缩放/平移 | 100MB |
| `mobi` | `viewers/mobi.js` | MOBI 6 / KF8：章节 HTML、固定布局缩放/双页 | 100MB |
| `epub` | `viewers/epub.js` | EPUB 2/3：OPF/spine、章节 XHTML、图片/CSS 内联、固定布局缩放、CFI 进度 | 16MB/章 |
| `mhtml` | `viewers/mhtml.js` | MIME multipart/related：HTML + Content-Location/CID 内嵌图；sandbox | 30MB |
| `webarchive` | `viewers/webarchive.js` | Safari binary/XML plist：CSS/图片/字体内联、子框架、sandbox | 30MB |

## 有 kind、但模块未内置/可选

| kind | 典型格式 | 现状 |
|---|---|---|
| `pdf` | `.pdf` | 未注册；计划 PDF.js 可选模块 |
| `subtitle` | `.srt/.vtt/.ass/.ssa/.lrc` | 已注册；纯解析器在 `src/formats/subtitle.js` |
| `geojson` | `.geojson` | 已注册；纯解析器/包围盒/统计在 `src/formats/geojson.js` |
| `calendar` | `.ics/.vcf` | 已注册；纯解析器在 `src/formats/calendar_*.js` |
| `notebook` | `.ipynb` | 已注册；纯解析器在 `src/formats/notebook.js`；HTML 输出默认不渲染 |
| `musicxml` | `.musicxml/.mxl` | 已注册；纯解析器在 `src/formats/musicxml.js`；.mxl 解包未做 |
| `fb2` | `.fb2` | 已注册；纯解析器在 `src/formats/fb2.js`；图片只认 `<binary>` |
| `ofd` | `.ofd` | 已注册；原生 ZIP 只读 + `src/formats/ofd.js`；近似版式，不还原签章/嵌入字体 |
| `archive` | `.zip/.7z/.rar…` | 已注册；需要宿主 `opts.archive` adapter |
| `font` | `.ttf/.otf/.woff/.woff2` | 已注册；woff2 只识别容器，不解析元数据 |
| `comic` | `.cbz` | 已注册；只看 ZIP 内的 PNG/JPEG/GIF/WebP/AVIF；CBR/CB7 仍归 archive |
| `raster` | `.icns/.tif/.tiff` | 已注册；ICNS 纯解析，TIFF 懒加载 vendor UTIF（MIT） |
| `db` | `.db/.sqlite/.sqlite3…` | 已注册；懒加载 vendor sql.js（MIT）；只读、不写回 |
| `sheet` | `.xlsx/.xls/.ods/.csv…` | 已注册；懒加载 vendor SheetJS（Apache-2.0） |
| `pdf` | `.pdf` | 已注册；懒加载 vendor PDF.js（Apache-2.0）；不执行 PDF 脚本 |
| `model` | `.glb/.gltf/.stl/.obj` | 已注册；懒加载 vendor Three.js r160（MIT）；PLY/FBX/3MF 仍待 |
| `mobi` | `.mobi/.azw/.azw3/.prc` | 已注册；KF8 章节/目录/图片/字体 data:；固定布局缩放未还原 |
| `epub` | `.epub` | 已注册；CFI/媒体叠加/固定布局缩放未还原 |
| `archive` | `.zip/.7z/.rar/.tar…` | 已内置 `archive`；需宿主 adapter |
| `html` | `.mhtml/.mht` | 已内置 `mhtml`：MIME 解包 + sandbox |
| `model` 等 | `.glb/.gltf/.obj…` | 已内置 `model`；GLB/GLTF/STL/OBJ/PLY/FBX/3MF |
| `webarchive` | `.webarchive` | 已内置；binary/XML plist + 子资源 + 子框架 |

## 分类规则

1. 扩展名优先（小写，不带点）；
2. 代码特殊文件名（`.env`、`Makefile`、`CMakeLists.txt`、`requirements*.txt`）判为 code；
3. `fileType` 兜底：`image/video/audio/archive/text`；
4. 未知扩展名/二进制默认 `hex`；
5. 扩展名清单来自 HHub `preview/code_registry.json`（170 ext / 49 files）。

## 文本解码

默认 UTF-8（`Blob.text()`）。GBK/UTF-16 等编码由宿主解码后注册/覆盖模块，
核心不引入编码库。
