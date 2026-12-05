# sql.js 1.13.0（SQLite → WebAssembly）

- 上游：https://github.com/sql-js/sql.js
- 包：`sql.js@1.13.0` 的 `dist/sql-wasm.js` + `dist/sql-wasm.wasm`
- 许可：MIT（见同目录 `LICENSE`）
- 下载日期：2026-12-01
- SHA-256：
  - `sql-wasm.js`：`694ca5b36aa3e6e71f417819d7df390b65343665fcfa5c69015ca33d93d291b3`
  - `sql-wasm.wasm`：`0734155c83e493983d1f2ff5b09a4fab6e35a32e9449c7e4e545756439f62d73`

前端只在打开 SQLite 文件预览时动态加载 `sql-wasm.js`，由它再取 `sql-wasm.wasm`；
数据库整包在内存中打开，SQL 只读执行，不写回原文件。
