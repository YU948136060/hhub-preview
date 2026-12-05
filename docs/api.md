# API

## 入口

```js
import {
  mount, destroy,
  previewKind, formatBytes,
  register, unregister, get, has, list,
  createHHubAdapter, mountHHub, toPreviewRec, createArchiveAdapter,
} from 'hhub-preview';
```

`import 'hhub-preview'` 会注册全部内置模块；也可以按需：

```js
import { mount } from 'hhub-preview';
import 'hhub-preview/builtins';          // 只注册内置模块
```

## mount

```js
const result = await mount(container, rec, opts);
// { kind: 'json', destroy: Function, error?: Error }
```

- `container`: HTMLElement；会被清空，重复 mount 先清理上一次；
- `rec`: `{ name, size?, blob?, fileType? }`；
- `opts`: 原样传给模块：
  - `highlight(text, ext, ctx)` → DOM 节点（代码高亮）
  - `renderMarkdown(text, ctx)` → DOM 节点
  - `renderHtml(html, ctx)` → DOM 节点（Notebook HTML 输出）
  - `archive = { list(rec), extract(rec, path) }`
  - `maxTextBytes`
- 返回的 `destroy` 或顶层 `destroy(container)` 回收对象 URL/FontFace/iframe 等。

## 分类

```js
previewKind('a.json')            // { kind:'json' }
previewKind('a.yaml','text')     // { kind:'code', code:true }
previewKind('a.unknown')         // { kind:'hex' }
```

`formatBytes(n)`、`extOf(name)`、`baseName(name)`、`isCodeName(name)`、`isTextKind(kind)`。

## 注册表

```js
register(kind, { render(ctx), destroy?(ctx) }, { replace: true });
unregister(kind);
get(kind); has(kind); list();
```

模块契约见 [module-contract.md](module-contract.md)。

## HHub adapter

```js
const hhub = createHHubAdapter(host);
await hhub.mount(container, rec);
hhub.destroy(container);
```

`host`：`loadBlob(rec)` 必需；`listArchive`/`extractArchive`/`renderMarkdown`/`highlight` 可选。
详见 [adapters/hhub.md](adapters/hhub.md)。

## 错误

- 模块 `render` 抛错：核心在容器内渲染 `.hpv-error`，返回 `error`；
- 分类未注册且非文本类：显示“未注册预览模块”；
- 不抛出未捕获异常到页面（调用方仍应处理返回值）。

## 版本

语义化版本；`0.x` 期间 API 可能调整，`1.0` 后按 semver。发布门禁见 [release.md](release.md)。
