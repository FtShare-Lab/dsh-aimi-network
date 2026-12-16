---
name: ami-network-update
description: 更新艾米网络插件，处理私有 GitLab 仓库的 SSH 认证、发布包校验、安装和 dsh 重载。
---

# 更新艾米网络

当用户说“更新艾米网络插件”“把艾米网络更新到最新版本”或要求升级艾米网络时使用本流程。

## 获取仓库

使用当前 dsh 进程的 `DSH_HOME`、profile 和系统用户环境。不要创建新的 dsh home，不要根据当前工作目录猜测目标 profile。

先记录当前运行实例的环境和已安装版本，后续所有命令都使用同一组值：

```sh
printf 'DSH_HOME=%s\nDSH_PROFILE=%s\n' "$DSH_HOME" "$DSH_PROFILE"
dsh plugin --profile "$DSH_PROFILE" list
dsh --version
```

根据版本选择兼容安装方式：2.x 使用旧版插件加载和请求鉴权接口；3.x 使用新版 Web 路由和认证 Peer。插件的业务代码保持一套，版本差异只在宿主接口适配边界处理。

如果启动环境没有提供 `DSH_HOME` 或 profile，先从当前 dsh 的启动配置和管理命令中取得，不能自行使用默认 profile。

仓库地址：

```text
[repository URL removed]
```

先尝试本机已有的 SSH agent、`~/.ssh/config` 和密钥。首次检查禁止交互输入密码：

```sh
GIT_TERMINAL_PROMPT=0 git ls-remote [repository URL removed]
```

使用 `BatchMode=yes` 和目标密钥重试时，不打印私钥内容。首次连接且主机不在 `known_hosts` 时，先用 `ssh-keyscan` 获取候选指纹，用 `ssh-keygen -lf` 展示指纹，确认后再写入本机 `known_hosts`；禁止关闭主机密钥检查。

## SSH 授权

按以下顺序处理访问失败：

1. 检查 `ssh-agent`、`~/.ssh/config` 和常见 Ed25519 密钥，避免覆盖已有密钥；
2. 有密钥但 GitLab 未授权时，读取对应 `.pub` 文件；
3. 没有可用密钥时，生成独立密钥：

   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_aimi_network -C "aimi-network-update"
   chmod 600 ~/.ssh/id_ed25519_aimi_network
   chmod 644 ~/.ssh/id_ed25519_aimi_network.pub
   ```

4. 将公钥展示给用户，引导用户在 GitLab 的 SSH Keys 页面添加。只有用户已配置 GitLab API Token 且明确授权时，才通过 API 添加公钥；没有 Token 时等待用户完成添加；
5. 重新执行 `git ls-remote`，直到确认仓库可读。

私钥只保存在本机 SSH 目录，不写入插件配置、dsh 会话、日志或 GitLab API 请求。不要把私钥粘贴到聊天中。

## 下载和安装

1. 通过 SSH 获取最新发布 tag；只选择符合 semver 的最高版本 tag；
2. 在临时目录浅克隆对应 tag，读取该 tag 中匹配的 `dist/ami-dsh-ami-bundle-*.tgz` 和同名 `.sha256` 文件；
3. 使用 `sha256sum -c` 校验摘要，再检查包名、版本号、`package/` 结构和必需的 Skill 文件；
4. 使用 dsh 标准插件安装流程更新当前 profile：

   ```sh
   archive=/absolute/path/to/ami-dsh-ami-bundle.tgz
   installer=$(mktemp -d)/install.mjs
   tar -xOf "$archive" package/skills/ami-install/dsh-host-compat.mjs > "$installer"
   node "$installer" "$archive"
   ```

5. 保留原有 `DSH_HOME`、profile、邮箱凭据、联系人、任务记录、session、工作区和个人记忆；
6. 按当前 dsh 的标准方式重载或重启，确认插件版本、艾米网络面板和本 Skill 已加载；
7. 返回旧版本、新版本、仓库 tag、校验结果和加载状态。

从 2.x 更新到 3.x 时，继续使用同一 `DSH_HOME` 和 profile，按 3.x 的插件加载方式重载。不要复制旧 profile 配置覆盖 3.x 配置；凭据、邮箱身份、联系人、任务历史和 session 保留在原数据目录中。

下载、校验或安装失败时保留当前已安装版本，并说明下一步需要用户处理的认证或环境问题。

## 失败与回滚

安装失败时不要删除旧插件。若新版本已写入但无法加载，停止 dsh，使用同一 `DSH_HOME` 和 profile 重新安装上一次通过校验的旧包，再按原方式启动并确认邮箱身份、联系人、任务记录和 session 仍可用。
