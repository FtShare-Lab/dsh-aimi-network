import { readFileSync, writeFileSync } from 'node:fs'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'

const evidencePath = process.env.AIMI_LIVE_EVIDENCE_PATH || '/tmp/aimi-network-folder-live-evidence.json'
const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'))
const taskId = process.argv[2] || evidence.beforeTaskId
const host = process.env.AIMI_IMAP_HOST
const user = process.env.AIMI_IMAP_USER
const password = process.env.AIMI_IMAP_PASSWORD
if (!host || !user || !password) {
  throw new Error('Set AIMI_IMAP_HOST, AIMI_IMAP_USER, and AIMI_IMAP_PASSWORD before running this live check.')
}
const client = new ImapFlow({ host, port: Number(process.env.AIMI_IMAP_PORT || 993), secure: true, auth: { user, pass: password }, logger: false })
try {
  await client.connect()
  const folders = await client.list()
  console.log('folders', JSON.stringify(folders.map(x => ({ path: x.path, specialUse: x.specialUse, flags: [...x.flags] }))))
  const hits = []
  for (const folder of folders.filter(x => ![...x.flags].some(f => f.toLowerCase() === '\\noselect'))) {
    const lock = await client.getMailboxLock(folder.path, { readOnly: true })
    try {
      const uids = await client.search({ since: new Date(evidence.sentAt * 1000), header: { 'X-AAMP-TaskId': taskId } }, { uid: true })
      console.log('folder', folder.path, 'messages', client.mailbox && client.mailbox.exists, 'candidates', uids.length)
      for (const uid of uids || []) {
        const m = await client.fetchOne(uid, { uid: true, source: true }, { uid: true })
        if (!m?.source) continue
        const parsed = await simpleParser(m.source)
        if (parsed.headers.get('x-aamp-taskid') !== taskId) continue
        hits.push({ folder: folder.path, uid, intent: parsed.headers.get('x-aamp-intent'), taskId: parsed.headers.get('x-aamp-taskid'), from: parsed.from?.text, messageId: parsed.messageId })
      }
    } finally { lock.release() }
  }
  evidence.mailboxChecks ??= []
  evidence.mailboxChecks.push({ host, taskId, hits, time: new Date().toISOString() })
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2))
  console.log('hits', JSON.stringify(hits))
} finally { await client.logout().catch(() => {}) }
