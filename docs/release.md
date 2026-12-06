# 发布流程

`hhub-preview` 是独立 git 仓库（不在 HHub 的 hgit 快照里）。发布前必须在**有 HHub 源码**
的机器上跑实时 parity；公开 CI 拉不到 HHub（主体不是公开仓库），CI 只跑本库自测。

## 1. 准备版本

1. `package.json` 的 `version` 改成 `x.y.z`；
2. `CHANGELOG.md` 加 `## x.y.z — YYYY-MM-DD` 条目；
3. 更新 README/格式矩阵/roadmap/parity 里受影响的描述；
4. 提交这些改动。

## 2. 发布门禁

```bash
HHUB_ROOT=/home/heavenly-hound/HHub npm run release:check
```

它会依次：

- 校验 `version` 是 `x.y.z`；
- 校验 CHANGELOG 有对应版本；
- 要求 HHub 源码存在（`HHUB_ROOT`，默认仓库上一级）；
- 要求 git 工作区干净；
- 跑 `npm test`；
- 跑 `npm run parity`（实时 HHub 对比，当前 45/45；浏览器层 79/79 另跑 `npm run parity:browser`）；
- 检查 `vx.y.z` tag 不存在。

当前最近发布：**v1.1.0（2026-12-06）**。

任一步失败即停止，不生成 tag。

## 3. 打 tag / 发布

```bash
git tag vx.y.z
git push origin main --tags
gh release create vx.y.z --title "vx.y.z" --notes "..."
```

## 4. 发布后

- 在 HHub `docs/5-hhub-preview仓库.md` / `docs/00-交接索引.md` 记录新提交与版本；
- 若 parity 覆盖新增格式，更新 `docs/parity.md` 的清单；
- 下一轮从 `main` 继续，发布 tag 不再移动。
