import { describe, expect, it } from 'vitest'
import net from 'node:net'
import { ImapAampClient } from '../src/imap-client.ts'

function smtpTestServer() {
  let message = ''
  const server = net.createServer(socket => {
    socket.setEncoding('utf8')
    socket.write('220 mailbox.test ESMTP\r\n')
    let dataMode = false
    let buffer = ''
    socket.on('data', chunk => {
      buffer += chunk
      while (true) {
        const end = buffer.indexOf('\r\n')
        if (end < 0) break
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (dataMode) {
          if (line === '.') {
            dataMode = false
            socket.write('250 2.0.0 queued\r\n')
          } else {
            message += `${line}\n`
          }
          continue
        }
        const command = line.toUpperCase()
        if (command.startsWith('EHLO') || command.startsWith('HELO')) socket.write('250-mailbox.test\r\n250 AUTH PLAIN XOAUTH2\r\n')
        else if (command.startsWith('AUTH')) socket.write('235 2.7.0 authenticated\r\n')
        else if (command.startsWith('MAIL FROM') || command.startsWith('RCPT TO')) socket.write('250 2.1.0 accepted\r\n')
        else if (command === 'DATA') { dataMode = true; socket.write('354 end with <CR><LF>.<CR><LF>\r\n') }
        else if (command === 'RSET') socket.write('250 reset\r\n')
        else if (command === 'QUIT') { socket.write('221 closing\r\n'); socket.end() }
        else socket.write('250 ok\r\n')
      }
    })
  })
  return { server, get message() { return message } }
}

describe('SMTP transport for IMAP mailboxes', () => {
  it('sends an AAMP dispatch with MIME attachments through the configured SMTP service', async () => {
    const fixture = smtpTestServer()
    await new Promise<void>((resolve, reject) => {
      fixture.server.once('error', reject)
      fixture.server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = fixture.server.address()
    if (!address || typeof address === 'string') throw new Error('SMTP fixture did not bind')
    const client = new ImapAampClient({
      email: 'sender@example.test',
      smtpHost: '127.0.0.1',
      smtpPort: address.port,
      smtpSecure: false,
      imapHost: '127.0.0.1',
      imapPort: address.port,
      tlsRejectUnauthorized: false,
      reconnectInterval: 10,
      auth: async () => ({ mode: 'password', value: 'app-password' }),
    })
    try {
      const receipt = await client.sendTask({
        to: 'recipient@example.test',
        taskId: 'task-smtp-fixture',
        title: 'SMTP fixture',
        bodyText: 'third-party mailbox transport',
        attachments: [{ filename: 'report.txt', contentType: 'text/plain', content: Buffer.from('attachment') }],
      })
      expect(receipt.taskId).toBe('task-smtp-fixture')
      expect(fixture.message).toMatch(/X-AAMP-Intent: task\.dispatch/i)
      expect(fixture.message).toMatch(/X-AAMP-TaskId: task-smtp-fixture/i)
      expect(fixture.message).toContain('report.txt')
    } finally {
      client.disconnect()
      await new Promise<void>(resolve => fixture.server.close(() => resolve()))
    }
  })
})
