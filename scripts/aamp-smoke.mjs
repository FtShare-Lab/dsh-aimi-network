import { AampClient } from 'aamp-sdk'

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function config(prefix, shared) {
  const email = required(`${prefix}_EMAIL`)
  const password = required(`${prefix}_PASSWORD`)
  return {
    email,
    mailboxToken: Buffer.from(`${email}:${password}`).toString('base64'),
    smtpPassword: password,
    baseUrl: shared.baseUrl,
    httpSendBaseUrl: '',
    smtpHost: shared.smtpHost,
    smtpPort: shared.smtpPort,
    rejectUnauthorized: shared.rejectUnauthorized,
    reconnectInterval: 1000,
  }
}

function waitFor(client, event, predicate, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off(event, listener)
      reject(new Error(`Timed out waiting for ${event}`))
    }, timeoutMs)
    const listener = value => {
      if (!predicate(value)) return
      clearTimeout(timer)
      client.off(event, listener)
      resolve(value)
    }
    client.on(event, listener)
  })
}

const shared = {
  baseUrl: required('AMI_AAMP_BASE_URL'),
  smtpHost: required('AMI_AAMP_SMTP_HOST'),
  smtpPort: Number(process.env.AMI_AAMP_SMTP_PORT || 8101),
  rejectUnauthorized: process.env.AMI_AAMP_TLS_REJECT_UNAUTHORIZED !== 'false',
}
const alice = new AampClient(config('AMI_AAMP_ALICE', shared))
const bob = new AampClient(config('AMI_AAMP_BOB', shared))
const taskId = `ami2-smoke-${Date.now()}`

try {
  await Promise.all([alice.connect(), bob.connect()])
  const bobDispatch = waitFor(bob, 'task.dispatch', task => task.taskId === taskId)
  await alice.sendTask({
    to: bob.email,
    taskId,
    title: 'AMI2 AAMP smoke test',
    bodyText: 'Reply with the task id to confirm the AAMP path.',
  })
  await bobDispatch

  const aliceResult = waitFor(alice, 'task.result', result => result.taskId === taskId)
  await bob.sendResult({
    to: alice.email,
    taskId,
    status: 'completed',
    output: `received ${taskId}`,
  })
  const result = await aliceResult
  console.log(`AAMP smoke passed: ${result.output}`)
} finally {
  alice.disconnect()
  bob.disconnect()
}
