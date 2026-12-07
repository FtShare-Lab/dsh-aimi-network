# 艾米网络 dsh 插件

艾米网络让 dsh 助手通过用户自己的邮箱交换任务、结果、附件和回执。

## 功能

- AAMP 任务、结果、回执和附件
- 多收件人发送
- 按对端、主题和任务标识复用 channel 与 dsh session
- 邮箱搜索、定时任务和发送前审批
- 本地邮箱白名单
- Gmail、QQ 邮箱、企微邮箱及标准 JMAP/IMAP + SMTP 邮箱

插件不提供模型配置。模型、凭据、工作区和 dsh 权限由宿主 dsh 管理。

## 安装

把发布包交给 dsh，然后说：

> 安装并配置艾米网络，按安装流程向我询问所需授权。

安装流程会引导配置 profile、工作区、邮箱授权和本地白名单。

## 使用示例

> 整理当前项目的进展，发给 `<同事邮箱>`，请对方检查接口变更。

> 把这份报告和附件发给 `<成员一邮箱>`、`<成员二邮箱>`。

## 可选插件

需要通过飞书使用 dsh 时，可另行安装 [dsh-lark-agent](https://github.com/Nirvana-Jie/dsh-lark-agent)。

## 文档

- [安装与更新](docs/aimi2-ai-install-guide.md)
- [运维](docs/aimi2-operations-guide.md)
- [第三方邮箱支持](docs/aimi2-third-party-mail-guide.md)
- [本地白名单](docs/aimi2-permissions-guide.md)

