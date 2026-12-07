import { randomUUID } from 'node:crypto'
import { ImapAampClient } from '../packages/dsh-aamp-adapter/src/imap-client.ts'
import { fetchOAuthEmail, gmailOAuthDefaults, refreshOAuthToken, revokeOAuthToken } from '../packages/dsh-aamp-adapter/src/oauth.ts'

function required(name) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required variable ${name}`)
  return value
}

function number(name, fallback) {
  const value = process.env[name]
  return value === undefined ? fallback : Number(value)
}

function boolean(name, fallback) {
  const value = process.env[name]
  return value === undefined ? fallback : value !== 'false'
}

const clientId = required('AMI_LIVE_OAUTH_CLIENT_ID')
const clientSecret = process.env.AMI_LIVE_OAUTH_CLIENT_SECRET?.trim() || undefined
const gmailDefaults = gmailOAuthDefaults()
const oauth = {
  clientId,
  authorizationUrl: process.env.AMI_LIVE_OAUTH_AUTHORIZATION_URL || gmailDefaults.authorizationUrl,
  tokenUrl: process.env.AMI_LIVE_OAUTH_TOKEN_URL || gmailDefaults.tokenUrl,
  revokeUrl: process.env.AMI_LIVE_OAUTH_REVOKE_URL || gmailDefaults.revokeUrl,
  scopes: process.env.AMI_LIVE_OAUTH_SCOPES || gmailDefaults.scopes,
  userInfoUrl: process.env.AMI_LIVE_OAUTH_USERINFO_URL || gmailDefaults.userInfoUrl,
  redirectUri: process.env.AMI_LIVE_OAUTH_REDIRECT_URI || 'http://127.0.0.1/ami2-oauth-test-callback',
  ...(clientSecret ? { clientSecret } : {}),
}

async function mailbox(prefix) {
  const email = required(`AMI_LIVE_${prefix}_EMAIL`).toLowerCase()
  const refreshToken = process.env[`AMI_LIVE_${prefix}_REFRESH_TOKEN`]?.trim()
  let accessToken = process.env[`AMI_LIVE_${prefix}_ACCESS_TOKEN`]?.trim()
  let refreshed = false
  if (refreshToken) {
    const token = await refreshOAuthToken(oauth, refreshToken)
    accessToken = token.access_token
    refreshed = true
  }
  if (!accessToken) throw new Error(`Set AMI_LIVE_${prefix}_ACCESS_TOKEN or AMI_LIVE_${prefix}_REFRESH_TOKEN`)
  const identity = await fetchOAuthEmail(oauth, accessToken)
  if (identity !== email) throw new Error(`OAuth identity does not match AMI_LIVE_${prefix}_EMAIL`)
  return { email, accessToken, refreshToken, refreshed }
}

function clientOptions(prefix, account) {
  return {
    email: account.email,
    smtpHost: process.env[`AMI_LIVE_${prefix}_SMTP_HOST`] || 'smtp.gmail.com',
    smtpPort: number(`AMI_LIVE_${prefix}_SMTP_PORT`, 587),
    smtpSecure: boolean(`AMI_LIVE_${prefix}_SMTP_SECURE`, false),
    imapHost: process.env[`AMI_LIVE_${prefix}_IMAP_HOST`] || 'imap.gmail.com',
    imapPort: number(`AMI_LIVE_${prefix}_IMAP_PORT`, 993),
    imapSecure: boolean(`AMI_LIVE_${prefix}_IMAP_SECURE`, true),
    tlsRejectUnauthorized: boolean('AMI_LIVE_TLS_VERIFY', true),
    reconnectInterval: 1000,
    pollInterval: 500,
    auth: async () => ({ mode: 'oauth2', value: account.accessToken }),
  }
}

function waitForEvent(client, event, predicate, label) {
  const timeout = number('AMI_LIVE_TIMEOUT_MS', 120000)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), timeout)
    client.on(event, value => {
      if (!predicate(value)) return
      clearTimeout(timer)
      resolve(value)
    })
  })
}

const sender = await mailbox('SENDER')
const receiver = await mailbox('RECEIVER')
const senderClient = new ImapAampClient(clientOptions('SENDER', sender))
const receiverClient = new ImapAampClient(clientOptions('RECEIVER', receiver))
const taskId = `ami2-live-oauth-${randomUUID()}`
let receivedResult

try {
  await Promise.all([senderClient.connect(), receiverClient.connect()])
  await Promise.all([senderClient.verifySmtp(), receiverClient.verifySmtp(), senderClient.verifyImap(), receiverClient.verifyImap()])
  const dispatch = waitForEvent(receiverClient, 'task.dispatch', value => value.taskId === taskId, 'AAMP dispatch')
  const result = waitForEvent(senderClient, 'task.result', value => value.taskId === taskId, 'AAMP result')
  await senderClient.sendTask({
    to: receiver.email,
    taskId,
    title: 'OAuth mailbox integration',
    bodyText: 'OAuth SMTP and IMAP integration check',
    attachments: [{ filename: 'oauth-check.txt', contentType: 'text/plain', content: Buffer.from('oauth-check') }],
  })
  const receivedTask = await dispatch
  const attachment = receivedTask.attachments?.find(value => value.filename === 'oauth-check.txt')
  if (!attachment) throw new Error('OAuth AAMP attachment was not received')
  const downloaded = await receiverClient.downloadBlob(attachment.blobId)
  if (downloaded.toString('utf8') !== 'oauth-check') throw new Error('OAuth AAMP attachment content was not received')
  await receiverClient.sendResult({ taskId, to: sender.email, status: 'completed', output: 'oauth-result', inReplyTo: receivedTask.messageId })
  receivedResult = await result
  if (receivedResult.output !== 'oauth-result') throw new Error('OAuth AAMP result was not received')
  await receiverClient.reconcileRecentEmails(100, { includeHistorical: true })
  await senderClient.reconcileRecentEmails(100, { includeHistorical: true })

  if (process.env.AMI_LIVE_REVOKE === 'true') {
    await Promise.all([revokeOAuthToken(sender.accessToken, oauth.revokeUrl), revokeOAuthToken(receiver.accessToken, oauth.revokeUrl)])
  }

  console.log(JSON.stringify({
    status: 'passed',
    identity: 'passed',
    refreshed: sender.refreshed || receiver.refreshed,
    smtp: 'passed',
    imap: 'passed',
    aamp: 'passed',
    attachment: 'passed',
    result: 'passed',
    revoked: process.env.AMI_LIVE_REVOKE === 'true',
  }))
} finally {
  senderClient.disconnect()
  receiverClient.disconnect()
}
