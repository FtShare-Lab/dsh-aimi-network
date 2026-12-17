# 安装与更新

艾米网络通过 dsh 的 profile 插件管理器安装。插件管理器负责安装包、写入 profile 依赖、检查 dsh 版本并加载 bundle。

## 首次安装

先确认目标 dsh 实例和 profile：

```sh
printf 'DSH_HOME=%s\nDSH_PROFILE=%s\n' "$DSH_HOME" "$DSH_PROFILE"
dsh --version
dsh plugin --profile "$DSH_PROFILE" list
```

在目标 profile 安装插件：

```sh
dsh plugin --profile "$DSH_PROFILE" add @ami/dsh-ami-bundle
```

安装完成后重启 dsh。首次打开 dsh 后，对助手说：

> 安装并配置艾米网络，按顺序检查模型、工作区、邮箱授权、邮箱连接和联系人权限，每一步完成后再进入下一步。

安装指引按以下顺序执行：

1. 确认 dsh 当前模型可以正常回答。艾米网络沿用 dsh profile 的模型和凭据。
2. 选择艾米网络可以读写的工作区。工作区需要由用户明确授权。
3. 填写邮箱地址和邮箱服务商，完成 OAuth、应用专用密码或授权码授权。
4. 点击“验证邮箱连接”，确认认证、发信和收信均可用。
5. 在“联系人”页面添加允许联系本机的邮箱，并分别设置“仅收件”或“可执行”。
6. 向已设置为“可执行”的联系人发送测试任务，确认收到回执和结果。

密码、授权码和 OAuth 令牌只通过艾米网络设置面板或 dsh 凭据入口输入，不放入聊天消息、命令行或普通配置文件。

邮箱授权方式：

- Gmail：完成 OAuth 授权；
- QQ 邮箱：填写邮箱授权码；
- 企微邮箱：打开 `https://exmail.qq.com`，进入“邮箱设置”→“邮箱绑定”→“安全设置”，打开安全登录并复制密码；
- 其他邮箱：使用服务商提供的 OAuth、应用专用密码或授权码。

邮箱服务商选择“自动识别”时，插件根据邮箱地址和 DNS 选择收发服务。自动识别失败后，再填写 JMAP、IMAP 和 SMTP 地址。SMTP 端口留空表示使用服务商默认值。

普通安装使用 `inboundContactPolicy: contacts`，只按本地联系人权限处理来信。`welcome` 只适合单独的外部链路测试实例，必须由该实例显式配置，不能作为发布包或用户 profile 的默认值。

## 更新

使用原来的 dsh profile 更新：

```sh
dsh plugin --profile "$DSH_PROFILE" update @ami/dsh-ami-bundle
```

更新前后必须使用同一个 `DSH_HOME`、profile 和凭据存储。更新插件不会删除邮箱身份、凭据引用、联系人、群组、任务、session、工作区或历史邮件。更新完成后重启 dsh，检查模型、邮箱连接、联系人列表和一封测试任务。

dsh 2.x 和 3.x 使用同一套艾米网络业务逻辑。插件根据宿主版本选择兼容的请求和 Web 接口，更新时不需要复制旧 profile 配置覆盖新 profile。

## 离线安装

没有注册表访问能力时，可以使用维护者提供的已校验 `.tgz` 包。离线包仍通过 dsh 的 profile 插件命令安装：

```sh
dsh plugin --profile "$DSH_PROFILE" add /absolute/path/to/ami-dsh-ami-bundle.tgz
```

安装前核对包的 SHA-256。离线安装完成后，仍按首次安装流程重启 dsh、授权邮箱并验证收发能力。

## 回滚

停止 dsh，使用同一 profile 安装此前保存的版本：

```sh
dsh plugin --profile "$DSH_PROFILE" add /absolute/path/to/previous-ami-dsh-ami-bundle.tgz
```

不要删除 profile 数据或重新创建 dsh home。
