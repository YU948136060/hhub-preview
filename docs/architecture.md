# 架构

## 1. 目标

- **薄核心**：分类、注册表、挂载/清理、错误呈现；
- **模块化**：每个格式一个模块，按需加载，可被宿主覆盖；
- **无构建**：浏览器原生 ESM，零运行时依赖；
- **安全默认**：只读、不联网、不执行、不用 `innerHTML` 渲染文件内容。

非目标：不在本仓库实现后端转换、账号/权限、聊天 UI、文件存储；这些由宿主提供。

## 2. 数据流

```
File/Blob
  │  rec = { name, size, blob, fileType? }
  ▼
classify.previewKind(name, fileType)
  │  { kind: 'json' }
  ▼
registry.get(kind) ── 未注册且是文本类 ──→ text 模块（退化为纯文本）
  │
  ▼
module.render(ctx) → DOM（追加到 ctx.root）
  │
  ▼
mount 返回 { kind, destroy }
```

`mount(container, rec, opts)` 负责：

1. 清空容器，创建 `.hpv-root` / `.hpv-foot`；
2. 分类并取模块；
3. 构造 `ctx`（`rec`、`kind`、`root`、`foot`、`setFoot`、`opts`）；
4. `await module.render(ctx)`，把返回值（可选清理函数）记住；
5. 返回 `{ kind, destroy }`；模块抛错时在 root 里显示 `.hpv-error`。

`destroy(container)` 调用清理由 `mount` 记录的清理函数，然后清空容器。
同一个容器重复 `mount` 会先清理上一次。

## 3. 宿主职责

| 能力 | 说明 |
|---|---|
| 文件来源 | 提供 `Blob`；本库不 fetch、不读磁盘 |
| 文字解码 | 默认 UTF-8；需要 GBK/UTF-16 时宿主自行解码后注册模块 |
| 高亮 | 本库不内置高亮；可用 `opts.highlight` 或覆盖 `code` 模块 |
| 网络 | 本库不发请求；需要远程资源的模块（如 PDF.js worker）由宿主提供 URL/CSP |
| 消毒 | 自定义模块若生成 HTML，必须自行消毒；核心只保证自己的 `textContent` |
| 主题 | 可选 `src/hhub-preview.css`，宿主可用 CSS 变量覆盖 |

## 4. 清理与资源

- `image` 模块创建 `blob:` URL，`render` 返回清理函数回收；
- 模块可返回函数，或实现 `destroy(ctx)`（返回函数优先）；
- 定时器/事件监听/Worker 由模块自己在清理函数里释放；
- `mount` 失败也会记录清理函数（如果模块已部分创建资源，模块应在 `catch` 内自行清理，
  或在返回函数中做幂等清理）。

## 5. 安全模型

1. 分类只按文件名/fileType，不解析内容；
2. 文本、JSON、XML 全部 `textContent`，从不把文件内容拼 HTML；
3. 不 fetch、不 eval、不 `new Function`；
4. 大小/节点/字节上限见 [formats.md](formats.md)；
5. 自定义模块的信任边界在宿主：注册即代表宿主接受该模块的执行行为。

## 6. 与 HHub 的迁移策略

HHub 的预览模块在 `static/js/social/preview/`，带 `?v=` 缓存参数、`window.HHub*`
全局和 `file_preview.js` 的 DOM 约定。迁移顺序：

1. **纯数据/解析逻辑**（无 DOM、无网络）→ 直接复制 + 改 import + 补 Node 测试；
2. **DOM 渲染模块** → 去掉 `?v=`、去掉 HHub 全局，改成 `render(ctx)` 契约；
3. **重依赖模块**（PDF.js/Three/SheetJS）→ 可选 peer 模块，由宿主提供 vendor URL；
4. **后端依赖模块**（Office/归档/7z）→ 通过宿主 adapter 注入，不进核心；
5. **HHub 侧**继续保留完整实现；迁移完成前不做双向同步，避免两套逻辑漂移。

每个迁移模块必须带：夹具、纯逻辑单测、模块契约测试（至少一次 mount/destroy）。
