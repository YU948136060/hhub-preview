# hhub-preview

> 原生 ESM、零运行时依赖、**无构建步骤**的浏览器文件预览库。
> 分类 + 格式模块 registry：核心只管分发，具体格式模块可内置、可被宿主覆盖。

[![test](https://github.com/YU948136060/hhub-preview/actions/workflows/test.yml/badge.svg)](https://github.com/YU948136060/hhub-preview/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

`hhub-preview` 从 HHub 的在线预览子系统抽出。HHub 主体不是公开仓库，
本项目只包含可独立开源的前端预览核心。
目标不是再写一个“全能查看器”，而是把 **文件分类 → 模块分发 → 安全边界** 做成可独立
复用、可逐格式迁移的薄核心。

## 现在能做什么（v1.1）

- **分类**：170 个代码扩展名、49 个特殊文件名（`.env`、`Makefile`、`CMakeLists.txt`…）；
  图片/音视频/压缩包/PDF/Markdown/JSON/XML/HTML/字幕的 kind 识别；
- **内置模块（30 个）**：`text`、`code`、`image`、`json`（可折叠树）、`xml`（DOM 树）、`hex`、
  `audio`/`video`（原生控件）、`html`（无脚本 sandbox）、`markdown`（宿主渲染器入口）、
  `subtitle`（ASS/SSA/LRC/SRT/VTT 时间轴）、`geojson`（Canvas 地图，拖拽/缩放/JSON 切换）、`calendar`（ICS/VCF 日程/联系人卡片）、`notebook`（Jupyter 单元格/输出，不执行代码）、`musicxml`（声部/小节/音符结构）、`fb2`（FictionBook 2 阅读器）、`ofd`（OFD 版式，页面/文本/路径/图片）、`archive`（宿主 adapter 的归档列表/嵌套预览）、`font`（TTF/OTF/WOFF 元数据 + 样张）、`comic`（CBZ 漫画阅读）、`raster`（ICNS / TIFF）、`db`（SQLite，只读查询）、`sheet`（xlsx/xls/ods/csv/tsv）、`pdf`（PDF.js 页面/文本层）、`model`（GLB/GLTF/STL/OBJ/PLY/FBX/3MF 3D）、`mobi`（MOBI 6 / KF8，固定布局缩放/双页、进度、区域放大）、`epub`（EPUB 2/3 章节 + 目录 + 固定布局缩放 + CFI 进度 + SMIL 媒体叠加）、`mhtml`（MIME 归档）、`webarchive`（Safari binary/XML plist，CSS/图片/字体内联 + 子框架）；
- **扩展点**：`opts.highlight(text, ext)` 接代码高亮；`opts.renderMarkdown(text, ctx)` 接 Markdown 渲染器；
- **注册表**：`register(kind, module)` 可替换/新增格式；未注册的文本类格式自动退化为纯文本；
- **安全默认**：只读 `Blob`，不 fetch、不 eval、不把文件内容当 `innerHTML`，
  文本/树节点全部 `textContent`，对象 URL 在销毁时回收；
- **无构建**：浏览器直接 `import`；Node 20+ 可直接跑测试。
- TIFF 解码使用可选 vendor `UTIF.js`（MIT），SQLite 使用可选 vendor `sql.js`（MIT），
  表格使用可选 vendor `SheetJS`（Apache-2.0），PDF 使用可选 vendor `PDF.js`（Apache-2.0），
  都只在对应格式打开时懒加载；其余零依赖。

尚未内置（可注册/宿主提供）：Office/HEIC 后端转换、完整 Markdown 解析器本体、PDF Snake 游戏层、
EPUB page-spread 双页（当前只在 HHub 宿主实现）。
迁移路线见 [docs/roadmap.md](docs/roadmap.md)，HHub parity 矩阵见 [docs/parity.md](docs/parity.md)。
本地有 HHub 源码时：`HHUB_ROOT=/path/to/HHub npm run parity`（当前 45/45），
`npm run parity:browser`（当前 79/79）。
发布门禁：`HHUB_ROOT=/path/to/HHub npm run release:check`，详见 [docs/release.md](docs/release.md)。

## 快速开始

### 浏览器

```html
<link rel="stylesheet" href="./src/hhub-preview.css">
<div id="viewer"></div>
<script type="module">
import { mount } from './src/index.js';

const file = await fetch('/sample.json').then(r => r.blob());
await mount(document.querySelector('#viewer'), {
  name: 'sample.json',
  size: file.size,
  blob: file,
});
</script>
```

`mount(container, rec, opts)` 会清空容器、渲染并返回：

```js
{ kind: 'json', destroy: () => void, error?: Error }
```

### 演示

```bash
python3 -m http.server 8080
# 打开 http://127.0.0.1:8080/demo/
```

选择或拖入文件即可；没有 npm、没有打包。

### 测试

```bash
npm test        # node --test；不安装任何依赖
```

## API

| 导出 | 说明 |
|---|---|
| `mount(container, rec, opts)` | 按 `rec.name` 分类并渲染；`opts.highlight` / `opts.renderMarkdown` 是扩展点 |
| `destroy(container)` | 回收当前模块（对象 URL、事件监听） |
| `previewKind(name, fileType?, size?)` | 返回 `{kind, code?}`；不读文件内容 |
| `register(kind, module, {replace?})` | 注册/覆盖模块；模块必须有 `render(ctx)` |
| `unregister(kind)` / `get(kind)` / `has(kind)` / `list()` | 注册表操作 |
| `extOf` / `baseName` / `isCodeName` / `isTextKind` / `formatBytes` | 分类工具 |

`rec`：`{ name, size?, blob?, fileType? }`。`opts` 原样传给模块（例如 `maxTextBytes`）。

## 归档 adapter

`archive` 不绑定后端，由宿主提供两个函数：

```js
await mount(host, rec, {
  archive: {
    list: (rec) => fetchList(rec),          // [{ path, dir, size }]
    extract: (rec, path) => fetchBlob(path), // → Blob
  },
  // 可选：不填则用内嵌预览递归挂载
  onOpen: (childRec, entry, ctx) => { /* 宿主打开子文件 */ },
});
```

宿主 adapter 负责后端授权、密码、7z/RAR 解包；本库只做列表/嵌套/返回。

## 注册一个格式模块

```js
import { register, mount } from './src/index.js';

register('markdown', {
  async render(ctx) {
    const text = await ctx.rec.blob.text();
    const el = document.createElement('article');
    el.className = 'my-markdown';
    el.textContent = text;          // 先安全显示；需要渲染时由你自己的解析器生成 DOM
    ctx.root.appendChild(el);
    ctx.setFoot('Markdown · ' + ctx.rec.name);
  },
  destroy(ctx) { /* 可选：清理定时器/监听器 */ }
});
```

模块契约、错误处理与安全要求见 [docs/module-contract.md](docs/module-contract.md)。

## 宿主 adapter

HHub 风格的 IndexedDB/后端记录可以先映射再挂载：

```js
import { createHHubAdapter } from 'hhub-preview';

const hhub = createHHubAdapter({
  loadBlob: (rec) => HHubFiles.getBlob(rec.key),
  listArchive: (rec) => hostListArchive(rec),
  extractArchive: (rec, path) => hostExtractArchive(rec, path),
  renderMarkdown: (text) => makeMarkdownNode(text),
});

await hhub.mount(document.querySelector('#viewer'), rec);
```

详见 [docs/adapters/hhub.md](docs/adapters/hhub.md)；浏览器 IndexedDB 验证见
[demo/hhub-adapter.html](demo/hhub-adapter.html)（`python3 -m http.server` 后打开）。

## 安全边界

- 默认**不联网**：不请求包外 URL，不上传文件；网络能力由宿主显式提供；
- **不执行**文件内的脚本/HTML；JSON/XML 树不使用 `innerHTML`；
- 文本有大小上限（默认 20MB）、十六进制显示有上限（1MB）、树节点有上限（20000）；
- 图片用 `URL.createObjectURL`，销毁时 `revokeObjectURL`；
- 注册模块由宿主负责其内部安全；文档里的 SVG/HTML/Markdown 模块必须自行消毒。

## 目录

```
src/
  index.js           公共入口 + 内置模块注册
  classify.js        扩展名/fileType → kind
  code-extensions.js 170 扩展名 / 49 特殊文件名
  registry.js        kind → module
  mount.js           容器挂载、清理、错误呈现
  formats/           subtitle / geojson / calendar / notebook / musicxml / fb2 / ofd / zip / font / comic / icns / db_data / sheet_data / pdf_util / mobi_parse（纯解析，无 DOM）
  adapters/          HHub 风格宿主适配器
  viewers/           text/code/image/json/xml/hex/audio/video/html/markdown/subtitle/geojson/calendar/notebook/musicxml/fb2/ofd/archive/font/comic/raster/db/sheet/pdf/model3d/mobi/epub
demo/                无构建演示
docs/                架构、模块契约、格式矩阵、路线
test/                node --test
```

## 与 HHub 的关系

HHub 是在线预览的完整宿主（聊天文件卡片、后端转换、wasm 解析器、沙箱、权限/同意）。
本仓库只抽出可复用的前端核心与模块；HHub 仍保留其完整实现。两边不是 fork 关系，
迁移一个格式时以“模块契约 + 测试”为准，见 [docs/architecture.md](docs/architecture.md)。

## 更多文档

- [API](docs/api.md)
- [安全模型](docs/security.md)
- [模块契约](docs/module-contract.md)
- [格式矩阵](docs/formats.md)
- [迁移/parity](docs/parity.md)
- [发布流程](docs/release.md)
- [贡献](CONTRIBUTING.md) · [安全政策](SECURITY.md)

## License

Apache License 2.0，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
