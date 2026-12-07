---
name: git-collaboration
description: Use when an A2A task requires changing or reviewing a Git repository.
---

# Git 协作规范

在处理需要修改 Git 仓库的协作任务前，先确认当前工作区、仓库根目录和当前分支。一个工作区只使用一套 Git，不在同一任务中混用嵌套仓库或其他工作区。

如果仓库包含 `dev-docs/git-development-and-collaboration.md`，先读取该文档；它是开发者、用户 Agent 和维护者 dsh 共同遵循的主规范。本文是其中的执行摘要，发生冲突时以仓库中的开发协作文档为准。

## 任务分支

- 每个协作任务使用 `task/<taskId 前 8 位>` 分支。
- 已经在正确任务分支时继续使用；如果分支存在但属于其他任务，停止并汇报。
- 开始开发前必须 `git fetch origin --prune`，将任务分支从最新 `origin/master` 创建或更新；不能从过期本地 `master` 开始新功能。
- 不自动 rebase、stash 后继续或 force-push。
- `master` 是维护者维护的正式主分支。用户分支不能直接替换 `master`，应向维护者 dsh 发起合并请求；维护者 dsh 按开发协作文档自动检查和合并，不等待人类审批。

## 提交与回执

- 提交说明第一行写简短变更，第二行写完整 task ID。
- 提交正文记录变更范围、验证命令、版本号和回退方式；发布变更必须递增插件版本并记录发布包校验值。
- 提交前检查 staged 文件，只提交任务需要的源码和文档。
- 推送前运行 `npm run verify:merge`，然后只推送自己的 `task/<taskId 前 8 位>` 分支；不要推送 `master`。
- 回执固定包含：完成内容、验证结果、提交 ID、工作区、阻塞项。

## AAMP 合并请求

开发分支推送成功后，使用 `aamp_send_task` 向维护者的实际 dsh 邮箱发送合并请求。请求中必须给出仓库、源分支、目标 `master`、基础提交、最新提交、提交范围、变更摘要和验证结果，并明确要求维护者 dsh 在最新 `master` 上预演合并。

维护者 dsh 会在隔离 worktree 中检查并运行 `npm run verify:merge`，通过后合入 `master`，再运行 `npm run verify:master` 并推送。测试失败、冲突无法安全解决或发现无关文件时，不合并并通过 `aamp_reply` 返回原因；流程不等待人类审批。

## 合并前检查

- 向维护者 dsh 提交合并请求前，运行 `npm run verify:merge`。
- 维护者 dsh 合并到 `master` 前必须在隔离工作树中从最新 `origin/master` 预演合并并完成同一检查；失败时不合并并回复原因。
- 合并后在 `master` 运行 `npm run verify:master`，确认主分支仍可发布。

## 边界

- 不提交凭据、密码、日志、运行数据、缓存、渲染产物和本地绝对路径。
- 发现冲突、未知改动或仓库边界不清时停止操作，说明问题并等待确认。
- 用户 Agent 推送自己已完成检查的任务分支是本流程的一部分；推送前确认远程仓库和分支。用户 Agent 不推送 `master`，维护者 dsh 只在合并检查通过后推送 `master`。
