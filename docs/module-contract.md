# 模块契约

## 1. 注册

```js
import { register } from 'hhub-preview';

register('markdown', {
  async render(ctx) { /* ... */ },
  destroy(ctx) { /* 可选 */ },
});
```

- `kind` 必须与 `previewKind()` 返回的 kind 一致；
- 同名重复注册默认抛错；确要覆盖传 `{ replace: true }`；
- 模块必须有 `render(ctx)`；可以是 async；
- 模块可以返回一个清理函数（优先于 `destroy`）。

## 2. `ctx`

| 字段 | 说明 |
|---|---|
| `rec` | `{ name, size?, blob?, fileType? }`，只读；不要改 |
| `kind` | 分类结果 |
| `opts` | `mount` 的第三个参数，原样传入 |
| `root` | 已创建的 `.hpv-root` 容器，往这里追加 DOM |
| `foot` | `.hpv-foot`，通常用 `setFoot` |
| `setFoot(text)` | 设置底栏文字；自动附加“退化”提示 |

`rec.blob` 可能不存在（例如只有元数据的调用方）；模块应抛明确错误。

## 3. 生命周期

```
mount:
  destroy 旧内容
  create root/foot
  await render(ctx)
  store cleanup
destroy:
  call cleanup（幂等）
  clear container
```

- `render` 抛错：核心显示 `.hpv-error`，不会让页面白屏；
- 模块若在抛错前创建了资源，应在自己的 `try/finally` 里释放；
- `cleanup` 可能被调用一次；重复 `mount` 会先调用上一次；
- 不要依赖“容器一定还在文档里”：清理时用保存的引用。

## 4. 安全要求

- 文件内容只能进 `textContent`，不能进 `innerHTML`；
- 需要渲染 HTML 的模块（Markdown/HTML/SVG）必须自己做白名单消毒；
- 默认不 fetch；需要网络时由宿主显式传入 URL/loader；
- 大文件先检查 `blob.size`，超限给明确错误；
- 图片/Blob URL 必须回收；
- 不注册全局 `window.*`（模块只通过返回值/注册表暴露）。

## 5. 一个完整例子

```js
import { register, mount } from 'hhub-preview';

register('markdown', {
  async render(ctx) {
    if (!ctx.rec.blob) throw new Error('缺少 blob');
    const text = await ctx.rec.blob.text();
    const article = document.createElement('article');
    article.className = 'my-md';
    // 这里换成你自己的 Markdown 解析器；核心不提供解析器
    article.textContent = text;
    ctx.root.appendChild(article);
    ctx.setFoot('Markdown · ' + text.length + ' 字符');
  },
});
```

## 6. 测试建议

- 纯逻辑（分类、路径、解析）单独导出，Node 直接测；
- DOM 模块用 `node --test` + 轻量 DOM 桩，或浏览器 e2e；
- 至少覆盖：正常渲染、缺 blob、超限、`destroy` 后无残留 Blob URL。
