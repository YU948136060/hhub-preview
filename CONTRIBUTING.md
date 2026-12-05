# Contributing

## 约束

- 浏览器原生 ESM，**无构建步骤**、无运行时框架；
- 新模块必须有 `render(ctx)`，遵循 [docs/module-contract.md](docs/module-contract.md)；
- 文件内容不得进入 `innerHTML`；需要 HTML 的模块必须自己消毒；
- 新 vendor 必须记录来源/许可证/SHA-256，且按需懒加载。

## 开发

```bash
npm test                 # node --test，无依赖
HHUB_ROOT=/path/to/HHub npm run parity
HHUB_ROOT=/path/to/HHub npm run release:check
```

## 提交

- 一个提交只做一件事；
- 格式迁移附夹具与测试；
- 改变行为时更新 `CHANGELOG.md`；
- 发布按 [docs/release.md](docs/release.md)。
