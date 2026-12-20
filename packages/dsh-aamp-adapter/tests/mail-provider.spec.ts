import { describe, expect, it } from 'vitest'
import { mailProviderDefaults, resolveMailProvider, resolveMailTransport } from '../src/mail-provider.ts'

describe('邮箱服务商连接配置', () => {
  it('识别 Gmail、QQ 和企微邮箱的默认服务', async () => {
    await expect(resolveMailProvider('person@gmail.com')).resolves.toBe('gmail')
    await expect(resolveMailProvider('person@qq.com')).resolves.toBe('qq')
    await expect(resolveMailProvider('person@company.example', 'auto', async () => [{ exchange: 'mxbiz1.qq.com', priority: 10 }])).resolves.toBe('wecom')
  })

  it('显式服务商优先于域名和 MX 结果', async () => {
    await expect(resolveMailProvider('person@gmail.com', 'qq', async () => [{ exchange: 'gmail-smtp-in.l.google.com', priority: 10 }])).resolves.toBe('qq')
  })

  it('为 QQ 和企微邮箱提供 IMAP/SMTP 默认端点', async () => {
    const qq = await resolveMailTransport({ email: 'person@qq.com', provider: 'auto' })
    expect(qq).toMatchObject({ provider: 'qq', smtpHost: 'smtp.qq.com', smtpPort: 465, imapHost: 'imap.qq.com', imapPort: 993, receiveProtocol: 'imap', authMode: 'password' })
    const wecom = await resolveMailTransport({ email: 'person@corp.example', provider: 'wecom' })
    expect(wecom).toMatchObject({ provider: 'wecom', smtpHost: 'smtp.exmail.qq.com', smtpPort: 465, imapHost: 'imap.exmail.qq.com', imapPort: 993, receiveProtocol: 'imap', authMode: 'password' })
    const gmail = await resolveMailTransport({ email: 'person@gmail.com', provider: 'auto' })
    expect(gmail).toMatchObject({ provider: 'gmail', smtpHost: 'smtp.gmail.com', smtpPort: 465, imapHost: 'imap.gmail.com', imapPort: 993 })
    const generic = await resolveMailTransport({ email: 'person@example.test', provider: 'generic' })
    expect(generic).toMatchObject({ provider: 'generic', smtpPort: 587 })
  })

  it('保留通用邮箱的手动端点和认证配置', async () => {
    const generic = await resolveMailTransport({
      email: 'person@example.test',
      provider: 'generic',
      smtpHost: 'smtp.example.test',
      smtpPort: 587,
      imapHost: 'imap.example.test',
      imapPort: 993,
      receiveProtocol: 'imap',
      authMode: 'password',
    })
    expect(generic).toMatchObject({ provider: 'generic', smtpHost: 'smtp.example.test', smtpPort: 587, imapHost: 'imap.example.test', imapPort: 993 })
    expect(mailProviderDefaults('gmail').authMode).toBe('oauth2')
  })
})
