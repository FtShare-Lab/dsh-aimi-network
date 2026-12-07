import { ImapAampClient } from '../packages/dsh-aamp-adapter/src/imap-client.ts'

function required(name) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required variable ${name}`)
  return value
}

function boolean(name, fallback) {
  const value = process.env[name]
  return value === undefined ? fallback : value !== 'false'
}

function mailbox(prefix) {
  const email = required(`${prefix}_EMAIL`).toLowerCase()
  const mode = process.env[`${prefix}_AUTH_MODE`] === 'oauth2' ? 'oauth2' : 'password'
  const value = required(`${prefix}_${mode === 'oauth2' ? 'ACCESS_TOKEN' : 'PASSWORD'}`)
  return { email, mode, value }
}

function clientOptions(prefix, account) {
  return {
    email: account.email,
    smtpHost: required(`${prefix}_SMTP_HOST`),
    smtpPort: Number(process.env[`${prefix}_SMTP_PORT`] || 587),
    smtpSecure: boolean(`${prefix}_SMTP_SECURE`, false),
    imapHost: required(`${prefix}_IMAP_HOST`),
    imapPort: Number(process.env[`${prefix}_IMAP_PORT`] || 993),
    imapSecure: boolean(`${prefix}_IMAP_SECURE`, true),
    tlsRejectUnauthorized: boolean('AMI_TEST_TLS_VERIFY', true),
    reconnectInterval: 1000,
    pollInterval: 200,
    auth: async () => ({ mode: account.mode, value: account.value }),
  }
}

function waitForEvent(client, event, predicate, label) {
  const timeout = Number(process.env.AMI_TEST_TIMEOUT_MS || 60000)
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error(`Timed out waiting for ${label}`))
    }, timeout)
    client.on(event, value => {
      if (settled || !predicate(value)) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    })
  })
}

const sender = mailbox('AMI_TEST_SENDER')
const receiver = mailbox('AMI_TEST_RECEIVER')
const taskId = `third-party-mail-${Date.now()}`
const senderClient = new ImapAampClient(clientOptions('AMI_TEST_SENDER', sender))
const receiverClient = new ImapAampClient(clientOptions('AMI_TEST_RECEIVER', receiver))
let recoveryClient
try {
  await Promise.all([senderClient.connect(), receiverClient.connect()])
  await Promise.all([senderClient.verifySmtp(), receiverClient.verifySmtp()])
  const dispatchPromise = waitForEvent(receiverClient, 'task.dispatch', value => value.taskId === taskId, 'AAMP dispatch')
  const receipt = await senderClient.sendTask({
    to: receiver.email,
    taskId,
    title: 'Third-party mailbox integration',
    bodyText: 'AAMP SMTP and IMAP integration check',
    attachments: [{ filename: 'integration.txt', contentType: 'text/plain', content: Buffer.from('attachment-check') }],
  })
  const receivedTask = await dispatchPromise
  const attachment = receivedTask.attachments?.find(value => value.filename === 'integration.txt')
  if (!attachment) throw new Error('Attachment was not received')
  const downloaded = await receiverClient.downloadBlob(attachment.blobId)
  if (downloaded.toString('utf8') !== 'attachment-check') throw new Error('Attachment content was not received')
  let dispatchCount = 1
  receiverClient.on('task.dispatch', value => { if (value.taskId === taskId) dispatchCount += 1 })
  await receiverClient.reconcileRecentEmails(100, { includeHistorical: true })
  if (dispatchCount !== 1) throw new Error('Historical reconcile emitted a duplicate dispatch')

  const resultPromise = waitForEvent(senderClient, 'task.result', value => value.taskId === taskId, 'AAMP result')
  await receiverClient.sendResult({ taskId, to: sender.email, status: 'completed', output: 'result-check', inReplyTo: receivedTask.messageId })
  await resultPromise

  receiverClient.disconnect()
  const recoveryTaskId = `${taskId}-recovery`
  const recoveryDispatch = waitForEvent(
    recoveryClient = new ImapAampClient(clientOptions('AMI_TEST_RECEIVER', receiver)),
    'task.dispatch',
    value => value.taskId === recoveryTaskId,
    'AAMP dispatch after reconnect',
  )
  await senderClient.sendTask({ to: receiver.email, taskId: recoveryTaskId, title: 'Reconnect check', bodyText: 'reconnect-check' })
  await recoveryClient.connect()
  await recoveryDispatch
  const bad = new ImapAampClient({ ...clientOptions('AMI_TEST_RECEIVER', receiver), auth: async () => ({ mode: 'password', value: 'wrong-password' }) })
  await Promise.all([
    bad.verifySmtp().then(() => { throw new Error('Invalid SMTP credentials were accepted') }, () => undefined),
    bad.verifyImap().then(() => { throw new Error('Invalid IMAP credentials were accepted') }, () => undefined),
  ])
  bad.disconnect()
  console.log(JSON.stringify({ status: 'passed', authentication: 'passed', smtp: 'passed', imap: 'passed', aamp: 'passed', attachment: 'passed', reconnect: 'passed', deduplication: 'passed', invalidCredentials: 'passed' }))
} finally {
  senderClient.disconnect()
  receiverClient.disconnect()
  recoveryClient?.disconnect()
}
