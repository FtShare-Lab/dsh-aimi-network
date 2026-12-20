# 贡献代码

从最新 `origin/master` 创建分支，在本仓库完成修改和测试后提交 Pull Request。不要直接把个人分支推送到 `master`。

```sh
git fetch origin --prune
git switch -c feature/<name> origin/master
cd aimi-network-plugin
pnpm install --frozen-lockfile
pnpm run verify
```

提交前运行 `git diff --check`，并确认没有凭据、运行数据、本地路径、内部地址或临时服务文件。发布包使用 `pnpm run pack:release` 构建，使用 `pnpm run verify:release` 审计。
