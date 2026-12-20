import { describe, expect, it, vi } from 'vitest'
import { buildResultHeaders } from 'aamp-sdk'
import { ImapAampClient } from '../src/imap-client.ts'
import { createGroupEnvelope, generateGroupKeyPair, groupMailHeaders, groupMailSubject, groupMailText } from '../src/group-protocol.ts'

function mail(id: string, aamp = true): Buffer {
  const headers = aamp ? buildResultHeaders({ taskId: id, status: 'completed', output: id }) : {}
  return Buffer.from([
    'From: alice@example.test', 'To: bob@example.test', `Message-ID: <${id}@example.test>`,
    'Subject: Result', ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
    '', `Output: ${id}`,
  ].join('\r\n'))
}

function fixture(folders: Record<string, Array<{ uid: number; source: Buffer }>>) {
  let selected = 'INBOX'
  let validity = 1n
  const locks: string[] = []
  const fake = {
    usable: true,
    get mailbox() { return { uidValidity: validity } },
    list: async () => Object.keys(folders).map(path => ({ path, flags: new Set<string>(path === 'Parent' ? ['\\NoSelect'] : []), specialUse: path === 'Sent' ? '\\Sent' : undefined })),
    getMailboxLock: async (path: string) => { selected = path; locks.push(path); return { release() {} } },
    search: async () => folders[selected].map(m => m.uid),
    fetchAll: vi.fn(async (uids: number[]) => folders[selected].filter(m => uids.includes(m.uid)).map(m => ({ uid: m.uid, headers: m.source }))),
    fetchOne: vi.fn(async (uid: number) => folders[selected].find(m => m.uid === uid)),
  }
  const client = new ImapAampClient({
    email: 'bob@example.test', smtpHost: 'example.test', smtpPort: 465,
    imapHost: 'example.test', imapPort: 993, tlsRejectUnauthorized: true,
    reconnectInterval: 1, auth: async () => ({ mode: 'password', value: 'fixture' }),
  })
  Object.assign(client, { imap: fake })
  const results: string[] = []
  client.on('task.result', result => { results.push(result.taskId) })
  return { client, fake, locks, results, resetValidity: () => { validity += 1n } }
}

describe('IMAP received folders and recovery', () => {
  it('delivers ordinary group-control mail without exposing it as an AAMP task', async () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'invite',
      groupId: 'group-1',
      groupName: 'Team',
      groupOwnerEmail: 'alice@example.test',
      ownerPublicKey: keys.publicKey,
      groupVersion: 1,
      members: [{ email: 'alice@example.test', role: 'owner', status: 'active' }],
      invitationId: 'invite-1',
      targetEmail: 'bob@example.test',
      signingPrivateKey: keys.privateKey,
    })
    const source = Buffer.from([
      'From: alice@example.test', 'To: bob@example.test', 'Message-ID: <group-1@example.test>', `Subject: ${groupMailSubject(envelope)}`,
      ...Object.entries(groupMailHeaders(envelope)).map(([key, value]) => `${key}: ${value}`), '', groupMailText(envelope),
    ].join('\r\n'))
    const f = fixture({ INBOX: [{ uid: 1, source }] })
    const groups: string[] = []
    f.client.onGroupMessage(message => { groups.push(message.messageId) })
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(groups).toEqual(['<group-1@example.test>']))
    expect(f.results).toEqual([])
  })

  it('receives rule-filed replies and ignores sent copies', async () => {
    const f = fixture({ INBOX: [{ uid: 1, source: mail('inbox') }], Parent: [], HR: [{ uid: 1, source: mail('hr') }], Sent: [{ uid: 1, source: mail('sent') }] })
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(f.results.sort()).toEqual(['hr', 'inbox']))
    expect(f.locks).not.toContain('Sent')
    expect(f.locks).not.toContain('Parent')
  })

  it('reads regular mail from a backlog instead of discarding it', async () => {
    const f = fixture({ INBOX: Array.from({ length: 120 }, (_, i) => ({ uid: i + 1, source: mail(`m${i}`, i === 0) })) })
    const ordinary: string[] = []
    f.client.onMailMessage(message => { ordinary.push(message.messageId) })
    await f.client.reconcileRecentEmails(50)
    await f.client.reconcileRecentEmails(50)
    await f.client.reconcileRecentEmails(50)
    expect(f.results).toEqual(['m0'])
    expect(ordinary).toHaveLength(119)
    expect(new Set(ordinary).size).toBe(119)
    expect(f.fake.fetchOne).toHaveBeenCalledTimes(120)
  })

  it('retries failed asynchronous processing without redelivering successes', async () => {
    const f = fixture({ INBOX: [{ uid: 1, source: mail('retry') }, { uid: 2, source: mail('ok') }] })
    let attempts = 0
    const accepted: string[] = []
    f.client.on('task.result', async result => {
      await Promise.resolve()
      if (result.taskId === 'retry' && attempts++ === 0) throw new Error('temporary storage failure')
      accepted.push(result.taskId)
    })
    await f.client.reconcileRecentEmails()
    await new Promise(resolve => setTimeout(resolve, 20))
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(accepted.sort()).toEqual(['ok', 'retry']))
  })

  it('discovers new folders and resets cursors on UIDVALIDITY changes', async () => {
    const folders = { INBOX: [{ uid: 100, source: mail('old') }] } as Record<string, Array<{ uid: number; source: Buffer }>>
    const f = fixture(folders)
    await f.client.reconcileRecentEmails()
    folders.INBOX = [{ uid: 1, source: mail('new') }]
    folders.Archive = [{ uid: 1, source: mail('moved') }]
    f.resetValidity()
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(f.results.sort()).toEqual(['moved', 'new', 'old']))
  })

  it('keeps reading other mail while an agent is running, and deduplicates moved copies', async () => {
    const f = fixture({ INBOX: [{ uid: 1, source: mail('slow') }], HR: [{ uid: 1, source: mail('slow') }, { uid: 2, source: mail('other') }] })
    let finish!: () => void
    const running = new Promise<void>(resolve => { finish = resolve })
    const accepted: string[] = []
    f.client.on('task.result', async result => {
      if (result.taskId === 'slow') await running
      accepted.push(result.taskId)
    })
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(accepted).toEqual(['other']))
    finish()
    await vi.waitFor(() => expect(accepted).toEqual(['other', 'slow']))
    await f.client.reconcileRecentEmails(50, { includeHistorical: true })
    expect(accepted).toEqual(['other', 'slow'])
  })

  it('retries a failed fetch without blocking later messages', async () => {
    const f = fixture({ INBOX: [{ uid: 1, source: mail('retry-fetch') }, { uid: 2, source: mail('later') }] })
    const original = f.fake.fetchOne.getMockImplementation()!
    let fail = true
    f.fake.fetchOne.mockImplementation(async uid => {
      if (uid === 1 && fail) { fail = false; throw new Error('temporary fetch failure') }
      return original(uid)
    })
    await f.client.reconcileRecentEmails()
    expect(f.results).toEqual(['later'])
    await f.client.reconcileRecentEmails()
    expect(f.results).toEqual(['later', 'retry-fetch'])
  })

  it('prioritizes newly arriving mail without dropping the historical backlog', async () => {
    const folders = { INBOX: Array.from({ length: 120 }, (_, i) => ({ uid: i + 1, source: mail(`m${i}`) })) }
    const f = fixture(folders)
    await f.client.reconcileRecentEmails(50)
    folders.INBOX.push({ uid: 121, source: mail('new-arrival') })
    await f.client.reconcileRecentEmails(50)
    expect(f.results).toContain('new-arrival')
    await f.client.reconcileRecentEmails(50)
    expect(new Set(f.results).size).toBe(121)
  })

  it('keeps attachments distinct when folders reuse the same UID', async () => {
    const attachmentMail = (id: string, text: string) => Buffer.from(mail(id).toString().split('\r\n\r\n')[0] + '\r\n' + [
      'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=fixture', '',
      '--fixture', 'Content-Type: text/plain', '', 'Output: received',
      '--fixture', 'Content-Type: application/octet-stream',
      'Content-Disposition: attachment; filename="report.txt"', 'Content-Transfer-Encoding: base64', '',
      Buffer.from(text).toString('base64'), '--fixture--', '',
    ].join('\r\n'))
    const f = fixture({ INBOX: [{ uid: 1, source: attachmentMail('a', 'first') }], HR: [{ uid: 1, source: attachmentMail('b', 'second') }] })
    const attachments = new Map<string, string>()
    f.client.on('task.result', result => {
      attachments.set(result.taskId, result.attachments![0].blobId!)
    })
    await f.client.reconcileRecentEmails()
    await vi.waitFor(() => expect(attachments.size).toBe(2))
    expect((await f.client.downloadBlob(attachments.get('a')!)).toString()).toBe('first')
    expect((await f.client.downloadBlob(attachments.get('b')!)).toString()).toBe('second')
  })
})
