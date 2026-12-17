# 安装与更新

把发布包交给 dsh，然后说：

> 安装并配置艾米网络，按安装流程完成模型检查、邮箱授权、工作区配置和联系人设置。

## 首次安装

安装前先读取当前 dsh 的版本、profile 和 `DSH_HOME`：

```sh
printf 'DSH_HOME=%s\nDSH_PROFILE=%s\n' "$DSH_HOME" "$DSH_PROFILE"
dsh --version
dsh plugin --profile "$DSH_PROFILE" list
```

2.x 和 3.x 使用同一套艾米网络业务逻辑，插件只在宿主接口处选择对应的兼容路径。

安装流程只需要确认五项：

1. dsh profile；
2. 当前 dsh 模型是否可以正常回答；
3. 艾米网络可以读写的工作区绝对路径；
4. 邮箱地址和邮箱服务商；
5. 允许向本机发起请求的联系人邮箱。

艾米网络沿用当前 dsh profile 的模型，不单独配置模型。若模型还不能正常回答，先完成 dsh 的模型登录和选择。

将 archive 换成已校验的发布包绝对路径。脚本读取目标 dsh 版本，通过 `dsh plugin --profile` 安装并核对文件。多实例环境用 `DSH_BIN` 指向目标 dsh 可执行文件。

```sh
archive=/absolute/path/to/ami-dsh-ami-bundle.tgz
installer=$(mktemp -d)/install.mjs
tar -xOf "$archive" package/skills/ami-install/dsh-host-compat.mjs > "$installer"
node "$installer" "$archive"
```

不要使用 npm、pnpm 或手工复制源码安装插件。

安装流程会完成邮箱授权和连接验证：

- Gmail 使用 OAuth 授权；
- QQ 邮箱使用邮箱授权码；企微邮箱使用安全登录密码。获取方式是打开 `https://exmail.qq.com`，进入“邮箱设置”→“邮箱绑定”→“安全设置”，打开“安全登录”，复制密码后填写到插件；
- 其他邮箱使用服务商支持的密码、应用专用密码或 OAuth；
- 选择自动识别时，根据邮箱地址和 DNS 选择收发服务。

不需要提前填写 JMAP、IMAP 或 SMTP 地址。自动识别失败时，安装流程才会要求填写这些地址和端口。SMTP 端口留空表示自动使用邮箱服务商的默认值。

密码、授权码和 OAuth 令牌通过 dsh 凭据入口保存，不经过聊天、命令行或普通配置文件。

邮箱验证通过后，在艾米网络的“联系人”页面添加邮箱。双方需要互相执行任务时，各自在本地将对方设为“可执行”。“仅收件”只显示来信，不触发助手。

安装完成后重启目标 dsh，确认模型、邮箱连接、艾米网络面板和测试任务回执正常。

默认 `inboundContactPolicy` 为 `contacts`。需要把某个实例作为外部链路测试入口时，在该实例的插件配置中设置 `inboundContactPolicy: welcome`；普通实例保持默认值。

## 更新

使用原来的 `DSH_HOME`、profile、邮箱、工作区和凭据存储，用新包重复上面的安装命令。

更新前确认启动环境使用原来的 `DSH_HOME`、`DSH_PROFILE` 和邮箱凭据引用。不要删除或重建原 profile，不要删除邮箱凭据、个人记忆、任务记录、session 或联系人列表。

安装完成后按原方式重启 dsh，再检查模型、邮箱连接、联系人列表和艾米网络面板。

更新会自动创建 `group_profiles` 表。已有联系人、群组、profile、邮件、任务和 session 数据继续使用，profile 内容不会被同步或重置。

从 2.x 升级到 3.x 时，保持原来的 `DSH_HOME` 和 profile，按 3.x 的插件加载方式重载。不要用旧配置文件覆盖新 profile；邮箱身份、凭据、联系人、任务历史和 session 从原数据目录保留。

## 回滚

停止 dsh，使用更新前的旧包通过同一 profile 安装，再按原方式启动。不要删除 profile 数据。
