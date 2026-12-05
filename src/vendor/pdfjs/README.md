# PDF.js

- 版本：**4.10.38**
- 来源：
  - <https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs>
  - <https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs>
  - 落地时改名为 `.js`，避免部分静态服务器把 `.mjs` 当 `application/octet-stream`。
- 许可：Apache-2.0，见同目录 `LICENSE`
- 只读预览；按需动态 import，worker 走同源 `/static/js/vendor/pdfjs/pdf.worker.min.js`。
- 不做表单/签名/脚本执行；`isEvalSupported:false`、`useSystemFonts:true`。
