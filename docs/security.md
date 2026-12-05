# 安全模型

## 默认边界

- **只读**：模块只读 `Blob`，不写回文件；DB 预览用内存副本 + `PRAGMA query_only`；
- **不联网**：核心不发请求；HTML/EPUB/MOBI 章节在 `sandbox=""` iframe 中渲染，
  CSP 只允许 `data:` 图片/字体；
- **不执行**：PDF 不执行脚本；Notebook 不执行代码；SVG/Markdown HTML 不作为 HTML 插入；
- **DOM 安全**：文本/JSON/XML 树用 `textContent`；高亮/Markdown 必须由宿主返回 DOM 节点；
- **资源回收**：Blob URL、FontFace、iframe、Worker/RAF 在 `destroy` 中释放；
- **上限**：每个模块有大小/行数/节点上限，避免大文件卡死。

## 信任边界

- 宿主 adapter 的实现（授权、归档解包、Markdown 渲染器）由宿主负责安全；
- `register(kind, module)` 即宿主接受该模块的执行行为；
- 第三方 vendor（UTIF/sql.js/SheetJS/PDF.js/Three.js）只在对应格式懒加载，
  许可证与来源见 `src/vendor/*/` 与 [NOTICE](../NOTICE)。

## sandbox 细节

- HTML：`iframe sandbox=""`（无脚本/表单/弹窗/顶层导航），CSP `default-src 'none'`；
- EPUB/MOBI：同上；图片从 ZIP 内联 data:，CSS 只允许 inline；
- PDF：PDF.js `isEvalSupported:false`；表单修改只在内存，不写回。

## 报告漏洞

请使用 GitHub Security Advisories（仓库 Security 标签页）或私信维护者，
不要公开 issue 里贴利用细节。支持版本：最新 minor。
