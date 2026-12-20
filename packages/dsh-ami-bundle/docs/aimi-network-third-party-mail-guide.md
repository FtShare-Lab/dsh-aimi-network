# 第三方邮箱支持

插件不要求专用邮箱服务。用户在设置页授权自己的邮箱后，邮件由该邮箱服务通过 SMTP 发出，再由 JMAP 或 IMAP 收取。

## 支持矩阵

| 服务类型 | 认证 | 发信 | 收信 | AAMP 对话 |
| --- | --- | --- | --- | --- |
| Gmail | OAuth 2.0 | SMTP submission | IMAP | 支持 |
| QQ 邮箱 | 邮箱授权码 | SMTP submission | IMAP | 支持 |
| 标准 JMAP + SMTP | 密码或应用专用密码 | SMTP submission | JMAP | 支持 |
| 标准 IMAP + SMTP | 密码、应用专用密码或 OAuth 2.0 | SMTP submission | IMAP | 支持 |
| 企微邮箱（腾讯企业邮箱） | 安全登录密码 | SMTP submission | IMAP | 支持 |

插件会根据邮箱地址和 DNS 自动识别 Gmail、QQ 邮箱和企微邮箱。高级设置可以覆盖自动识别的地址。

## Gmail

在插件中填写 Gmail 地址，选择自动识别或 Gmail，点击授权邮箱完成 Google 登录。插件会核对授权返回的邮箱地址后保存令牌。

访问令牌和刷新令牌只保存到 dsh 凭据存储。撤销授权会删除本地令牌并停止该邮箱连接。

## 通用邮箱

QQ 邮箱使用 `imap.qq.com:993` 和 `smtp.qq.com:465`。企微邮箱使用 `imap.exmail.qq.com:993` 和 `smtp.exmail.qq.com:465`。自动识别成功时无需填写这些地址。

企微邮箱的密码获取方式：打开 `https://exmail.qq.com`，进入“邮箱设置”→“邮箱绑定”→“安全设置”，打开“安全登录”，复制页面显示的密码，填写到艾米网络插件的密码输入框。企微邮箱这里使用安全登录密码，不使用“授权码”名称。

标准 JMAP + SMTP 服务填写 JMAP 地址、SMTP 主机和端口。标准 IMAP + SMTP 服务将收件协议设为 IMAP，并填写 IMAP 主机、端口和 TLS，SMTP 仍需单独配置。

连接状态分别反映认证、发信、收信和完整 AAMP 能力。只有发信和收信都可用时，才能建立 AAMP 对话。

