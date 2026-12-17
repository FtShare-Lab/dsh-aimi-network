---
name: ami-network-update
description: 从 dsh profile 的 npm 注册表更新艾米网络插件，保留本地身份、联系人、任务、session 和历史数据。
---

# 更新艾米网络

当用户说“更新艾米网络插件”或“把艾米网络更新到最新版本”时使用本流程。

## 检查实例

所有命令必须针对当前运行的 dsh 实例。先读取：

```sh
printf 'DSH_HOME=%s\nDSH_PROFILE=%s\n' "$DSH_HOME" "$DSH_PROFILE"
dsh --version
dsh plugin --profile "$DSH_PROFILE" list
```

如果 `DSH_HOME` 或 profile 不是当前实例使用的值，先从启动配置确定正确值。不要使用默认 profile，也不要创建新的 dsh home。

## 更新

使用 dsh 的 profile 插件命令更新注册表中的包：

```sh
dsh plugin --profile "$DSH_PROFILE" update @ami/dsh-ami-bundle
```

dsh 会使用当前 profile 的 npm 注册表和回退注册表解析包，并在加载 profile 时根据包的 `peerDependencies` 检查宿主模块版本。包的 `engines.dsh` 记录支持范围，供发布校验和包管理器提示使用。不要直接执行项目级 `npm install`，不要手工替换 profile 的 `node_modules`。

更新过程必须保留：

- `DSH_HOME` 和 profile；
- 邮箱身份、凭据引用和邮箱授权；
- 联系人、群组和联系人权限；
- 任务、session、邮件和个人记忆；
- 已授权工作区和 dsh 模型配置。

更新完成后重启 dsh，检查插件版本、艾米网络面板、邮箱连接、联系人列表和一封测试任务。dsh 2.x 和 3.x 使用同一套艾米网络业务逻辑，插件按宿主版本选择兼容接口。

## 注册表无法访问

先检查 dsh 使用的 npm 注册表和网络连接。需要镜像时，在 dsh profile 的包管理配置中设置可信的 npm 镜像，再重新运行更新命令。

没有注册表访问能力时，使用经过 SHA-256 校验的离线包：

```sh
dsh plugin --profile "$DSH_PROFILE" add /absolute/path/to/ami-dsh-ami-bundle.tgz
```

离线包安装后仍要重启 dsh，并检查邮箱连接和历史数据。

## 失败与回滚

更新失败时保留当前已安装版本，不删除 profile 数据。需要回滚时，停止 dsh，在同一 profile 安装此前保存的 `.tgz` 包，再按原方式启动并检查邮箱身份、联系人、任务和 session。
