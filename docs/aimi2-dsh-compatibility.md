# dsh 2.x 与 3.x 兼容

艾米网络可以安装在 dsh 2.x 和 3.x。两个版本共用邮箱、任务、session、联系人和群组处理逻辑。

## 安装与更新

安装或更新前读取当前实例的版本、`DSH_HOME`、profile 和已安装插件：

```sh
printf 'DSH_HOME=%s\nDSH_PROFILE=%s\n' "$DSH_HOME" "$DSH_PROFILE"
dsh --version
dsh plugin --profile "$DSH_PROFILE" list
```

按[安装与更新](aimi2-ai-install-guide.md)使用 dsh profile 插件命令。安装时由 pnpm 从当前配置的 npm 注册表解析包；dsh 加载 profile 时根据包的 `peerDependencies` 检查宿主模块版本。包中的 `engines.dsh` 记录艾米网络支持的 dsh 版本范围，供发布校验和包管理器提示使用。

使用原来的 `DSH_HOME` 和 profile 安装发布包。升级宿主 dsh 时保留原数据目录，插件会继续读取邮箱凭据、联系人、任务历史和 session。

## 发布渠道

dsh 官方插件管理器使用 npm 包注册表。组合包在 `package.json` 中声明 `dsh.bundle.patch`，安装命令成功后会自动把该 patch 加入当前 profile：

```sh
dsh plugin --profile "$DSH_PROFILE" add @ami/dsh-ami-bundle
```

艾米网络发布包使用公共 npm 包配置。维护者完成构建、测试和发布校验后，在 `packages/dsh-ami-bundle` 目录执行：

```sh
npm publish --access public
```

发布后，用户直接使用上面的 dsh 命令安装；更新使用 `dsh plugin --profile "$DSH_PROFILE" update @ami/dsh-ami-bundle`。dsh 没有另一套需要手工登记的插件目录。

## 宿主差异

| 项目 | dsh 2.x | dsh 3.x |
| --- | --- | --- |
| 插件启动等待 | 通过旧版根上下文等待 Loader | 通过统一根上下文等待 Loader |
| Web 请求认证 | 插件调用 `requestRejection()` | Web 路由先完成认证并传入 Peer |
| 插件业务逻辑 | 共用 | 共用 |

插件在启动时通过宿主能力和接口判断兼容路径。3.x 路由直接使用已认证 Peer，避免重复鉴权；2.x 继续调用 `requestRejection()`。版本差异集中在适配边界，不复制任务和邮箱处理代码。

## 验证

更新后检查：

1. 艾米网络面板能显示邮箱身份和连接状态；
2. 邮箱验证、收信和发信均可用；
3. 模型可以正常回答；
4. 联系人、任务历史、session 和群组数据仍然存在；
5. 发送任务后能收到回执，回复能回到原任务线。

## 故障排查

| 现象 | 处理 |
| --- | --- |
| 升级后显示“未配置邮箱” | 核对启动时的 `DSH_HOME` 和 profile，确认原邮箱和凭据引用仍在该实例。 |
| 3.x 面板请求返回 HTTP 400 | 使用 dsh profile 插件命令更新插件并重启目标实例，确保没有继续加载旧包。 |
| HTTP 401 或 403 | 从当前实例启动时输出的登录链接进入，检查代理传递的 Host 和 Origin。 |
| 账号存在但连接异常 | 根据面板的认证、发信、收信状态检查凭据和服务地址，点击“验证邮箱连接”。 |
| 邮件可见但没有回执 | 核对收件方对发件人的权限。“仅收件”和授权前的历史任务都不会自动执行。 |
