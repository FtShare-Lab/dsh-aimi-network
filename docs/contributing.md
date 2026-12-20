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

## 发布 npm 包

`dsh-release` 分支配置了自动发布流程。每次推送到该分支都会先执行类型检查、自动化测试、打包和发布包审计，全部通过后发布 `packages/dsh-ami-bundle`。

在仓库 CI 设置名为 `NPM_TOKEN` 的 masked secret，令牌需要拥有该 npm 包的发布权限。npm 不允许重复发布相同版本，修改代码时同步递增 `packages/dsh-ami-bundle/package.json` 的版本号。
