import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { SmtpSender } from 'aamp-sdk'

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const from = process.env.GREENMAIL_FROM || 'alice@localhost'
const to = process.env.GREENMAIL_TO || 'bob@localhost'
const password = required('GREENMAIL_PASSWORD')
const smtpHost = process.env.GREENMAIL_SMTP_HOST || '127.0.0.1'
const smtpPort = Number(process.env.GREENMAIL_SMTP_PORT || 8102)
const imapHost = process.env.GREENMAIL_IMAP_HOST || '127.0.0.1'
const imapPort = Number(process.env.GREENMAIL_IMAP_PORT || 8103)
const taskId = `ami2-greenmail-${Date.now()}`

const sender = new SmtpSender({
  host: smtpHost,
  port: smtpPort,
  user: from,
  password,
  rejectUnauthorized: false,
})

const receipt = await sender.sendTask({
  to,
  taskId,
  title: 'AMI2 GreenMail integration test',
  bodyText: `GreenMail integration task ${taskId}`,
})

const imap = new ImapFlow({
  host: imapHost,
  port: imapPort,
  secure: false,
  auth: {
    user: process.env.GREENMAIL_IMAP_USER || to,
    pass: password,
  },
  logger: false,
})

try {
  await imap.connect()
  const lock = await imap.getMailboxLock('INBOX')
  try {
    const uids = await imap.search({ all: true })
    if (uids.length === 0) throw new Error('GreenMail INBOX is empty after SMTP delivery')
    const message = await imap.fetchOne(uids.at(-1), { source: true })
    if (!message?.source) throw new Error('GreenMail did not return the delivered message source')
    const parsed = await simpleParser(message.source)
    const intent = parsed.headers.get('x-aamp-intent')
    const parsedTaskId = parsed.headers.get('x-aamp-taskid')
    if (intent !== 'task.dispatch') throw new Error(`Unexpected AAMP intent: ${String(intent)}`)
    if (parsedTaskId !== taskId) throw new Error(`Unexpected AAMP task id: ${String(parsedTaskId)}`)
    if (!parsed.text?.includes(taskId)) throw new Error('Delivered body does not contain the task id')
    console.log(`GreenMail integration passed: ${receipt.taskId} (${receipt.messageId})`)
  } finally {
    lock.release()
  }
} finally {
  await imap.logout().catch(() => {})
}
