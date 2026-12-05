# 格式矩阵（v0.1）

## 已内置模块

| kind | 模块 | 说明 | 上限 |
|---|---|---|---|
| `text` | `viewers/text.js` | 纯文本，`pre` + `textContent` | 20MB |
| `code` | `viewers/code.js` | 复用 text；高亮由宿主覆盖或后续模块提供 | 20MB |
| `image` | `viewers/image.js` | `<img>` + `blob:`；PNG/JPEG/GIF/WebP/AVIF/BMP/ICO/SVG | 浏览器 |
| `json` | `viewers/json.js` | 可折叠树；对象/数组/原始值 | 20000 节点 |
| `xml` | `viewers/xml.js` | DOMParser 树 + 属性 | 20000 元素 |
| `hex` | `viewers/hex.js` | 16 字节/行 + ASCII；未知二进制兜底 | 1MB 显示 |

## 已分类但未内置

| kind | 典型格式 | 现状 |
|---|---|---|
| `markdown` | `.md/.markdown` | 未注册时退化为 text；渲染器待迁移 |
| `html` | `.html/.htm/.mhtml` | 未注册；需宿主沙箱/消毒 |
| `pdf` | `.pdf` | 未注册；计划 PDF.js 可选模块 |
| `archive` | `.zip/.7z/.rar/.tar…` | 未注册；需宿主 adapter |
| `video` / `audio` | `.mp4/.webm/.mp3…` | 未注册；计划原生播放模块 |
| `model` 等 | `.glb/.gltf/.obj…` | 未分类；后续 registry 扩展 |

## 分类规则

1. 扩展名优先（小写，不带点）；
2. 代码特殊文件名（`.env`、`Makefile`、`CMakeLists.txt`、`requirements*.txt`）判为 code；
3. `fileType` 兜底：`image/video/audio/archive/text`；
4. 含 NUL/未知扩展名默认 `hex`；
5. 扩展名清单来自 HHub `preview/code_registry.json`（170 ext / 49 files）。

## 文本解码

默认 UTF-8（`Blob.text()`）。GBK/UTF-16 等编码由宿主解码后注册/覆盖模块，
核心不引入编码库。
