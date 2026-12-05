# HHub adapter 原型

`src/adapters/hhub.js` 解决的是“宿主记录 → 本库 rec”的最后一公里。它**不依赖 HHub 代码**，
只要求宿主注入能力；可以用于 HHub，也可以用于任何 IndexedDB/后端存储的宿主。

## 宿主能力

| 方法 | 必需 | 说明 |
|---|---|---|
| `loadBlob(rec)` | ✅ | 返回 `Blob`；HHub 里是 IndexedDB 取 blob |
| `listArchive(rec)` | 归档可选 | 返回 `[{path,dir,size}]` |
| `extractArchive(rec, path)` | 归档可选 | 返回 `Blob` |
| `renderMarkdown(text, ctx)` | 可选 | 返回 DOM 节点；HHub 可接自己的 renderer |
| `highlight(text, ext, ctx)` | 可选 | 返回 DOM 节点；HHub 可接 syntect 结果 |

## 用法

```js
import { createHHubAdapter } from 'hhub-preview';

const hhub = createHHubAdapter({
  loadBlob: (rec) => HHubFiles.getBlob(rec.key),
  listArchive: (rec) => post('/api/file/archive/list', {
    conversation_id: rec.conversationId,
    message_id: rec.messageId,
    archive_paths: rec.archiveChain || [],
  }).then(d => d.entries),
  extractArchive: (rec, path) => postBlob('/api/file/archive/extract', {
    conversation_id: rec.conversationId,
    message_id: rec.messageId,
    archive_paths: (rec.archiveChain || []).concat([path]),
  }),
  renderMarkdown: (text) => {
    const el = document.createElement('div');
    window.HHubMarkdown.renderInto(el, text); // HHub 自己的异步渲染
    return el;
  },
});

await hhub.mount(document.querySelector('#viewer'), fileRecord);
```

## 注意

- adapter 只做映射/注入，不实现授权、密码、7z 解包；这些仍是宿主责任；
- `renderMarkdown`/`highlight` 返回的 DOM 由宿主保证安全（核心只负责挂载）；
- HHub 退出该能力时，不需要把 HHub 的业务代码搬进本库；
- 本适配器是**原型**：尚未接入 HHub 运行时，也还没有 parity 测试。
