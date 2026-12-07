import { SmtpSender } from 'aamp-sdk'

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const sender = new SmtpSender({
  host: process.env.GREENMAIL_SMTP_HOST || '127.0.0.1',
  port: Number(process.env.GREENMAIL_SMTP_PORT || 8102),
  user: required('GREENMAIL_FROM'),
  password: required('GREENMAIL_PASSWORD'),
  rejectUnauthorized: false,
})

const receipt = await sender.sendTask({
  to: required('GREENMAIL_TO'),
  title: 'AMI2 GreenMail SMTP smoke test',
  bodyText: 'Accepted by GreenMail SMTP; parser conformance is covered by npm run test:conformance.',
})

console.log(`GreenMail SMTP accepted AAMP task ${receipt.taskId} (${receipt.messageId})`)
