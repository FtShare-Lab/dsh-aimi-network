import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { simpleParser } from 'mailparser'
import { AampClient } from 'aamp-sdk'
import { senderIsAllowed } from '../packages/dsh-aamp-adapter/src/local-allowlist.ts'

const DOMAIN = 'example.test'
function json(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(value))
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', chunk => { body += chunk })
    request.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}) } catch (error) { reject(error) }
    })
    request.on('error', reject)
  })
}

async function listenInRange(server, start = 8200, end = 8999) {
  for (let port = start; port <= end; port += 1) {
    try {
      await new Promise((resolve, reject) => {
        const onError = error => { server.off('listening', onListening); reject(error) }
        const onListening = () => { server.off('error', onError); resolve() }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(port, '127.0.0.1')
      })
      return port
    } catch (error) {
      if (error?.code !== 'EADDRINUSE') throw error
    }
  }
  throw new Error('No free port in the isolated test range')
}

function closeServer(server) {
  return new Promise(resolve => server.close(() => resolve()))
}

function accountFromAuth(request, service) {
  const header = request.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Basic ')) return undefined
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8')
  const separator = decoded.indexOf(':')
  if (separator <= 0) return undefined
  const email = decoded.slice(0, separator).toLowerCase()
  const password = decoded.slice(separator + 1)
  if (email === service.admin.email && password === service.admin.password) return service.admin
  const account = service.accounts.get(email)
  return account?.password === password ? account : undefined
}

function addressList(value) {
  return value?.value?.map(item => ({ email: item.address, name: item.name })) ?? []
}

class IsolatedMailService {
  constructor({ adminEmail, adminPassword }) {
    this.admin = { id: 'account-admin', email: adminEmail, password: adminPassword }
    this.accounts = new Map()
    this.records = new Map()
    this.blobs = new Map()
    this.state = 0
    this.accountSequence = 0
    this.mailSequence = 0
    this.blobSequence = 0
    this.accounts.set(adminEmail, this.admin)
    this.accountsById = new Map([...this.accounts.values()].map(account => [account.id, account]))
    this.accountRecords = new Map()
    this.accountRecords.set('account-admin', { id: 'account-admin', '@type': 'User', name: adminEmail.split('@')[0], emailAddress: adminEmail })
    this.http = createServer((request, response) => { void this.handleHttp(request, response) })
    this.smtp = net.createServer(socket => this.handleSmtp(socket))
  }

  async start() {
    this.httpPort = await listenInRange(this.http, 8210)
    this.smtpPort = await listenInRange(this.smtp, 8211)
    return this
  }

  async stop() {
    await Promise.all([closeServer(this.http), closeServer(this.smtp)])
  }

  baseUrl() { return `http://127.0.0.1:${this.httpPort}` }

  addAccount({ email, password }) {
    const id = `account-${++this.accountSequence}`
    const account = { id, email, password }
    this.accounts.set(email, account)
    this.accountsById.set(id, account)
    this.accountRecords.set(id, {
      id,
      '@type': 'User',
      name: email.split('@')[0],
      emailAddress: email,
    })
    return account
  }

  accountForId(id) { return this.accountsById.get(id) }

  recordsFor(account) {
    return [...this.records.values()]
      .filter(record => record.owner === account.email)
      .sort((left, right) => right.email.receivedAt.localeCompare(left.email.receivedAt))
  }

  async handleHttp(request, response) {
    const url = new URL(request.url, this.baseUrl())
    const account = accountFromAuth(request, this)
    if (url.pathname === '/.well-known/jmap' || url.pathname === '/jmap/session') {
      if (!account) { response.writeHead(401); response.end(); return }
      json(response, 200, this.session(account))
      return
    }
    if (url.pathname.startsWith('/jmap/download/')) {
      if (!account) { response.writeHead(401); response.end(); return }
      const blobId = decodeURIComponent(url.pathname.split('/')[4] || '')
      const blob = this.blobs.get(blobId)
      if (!blob) { response.writeHead(404); response.end(); return }
      response.writeHead(200, { 'content-type': blob.type })
      response.end(blob.content)
      return
    }
    if (url.pathname.startsWith('/jmap/upload/')) {
      if (!account) { response.writeHead(401); response.end(); return }
      const chunks = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const blobId = `blob-${++this.blobSequence}`
      const content = Buffer.concat(chunks)
      this.blobs.set(blobId, { content, type: request.headers['content-type'] || 'application/octet-stream' })
      json(response, 201, { accountId: account.id, blobId, type: request.headers['content-type'] || 'application/octet-stream', size: content.length })
      return
    }
    if (url.pathname !== '/jmap/' || request.method !== 'POST') {
      response.writeHead(404); response.end(); return
    }
    if (!account) { response.writeHead(401); response.end(); return }
    try {
      const body = await readJson(request)
      const calls = Array.isArray(body.methodCalls) ? body.methodCalls : []
      const methodResponses = calls.map(([method, args, tag]) => [method, this.jmapMethod(method, args || {}, account), tag])
      json(response, 200, { methodResponses })
    } catch (error) {
      json(response, 400, { error: String(error?.message || error) })
    }
  }

  session(account) {
    return {
      capabilities: { 'urn:ietf:params:jmap:core': {}, 'urn:ietf:params:jmap:mail': {} },
      accounts: { [account.id]: { name: account.email, isPrimary: true, accountCapabilities: {} } },
      primaryAccounts: { 'urn:ietf:params:jmap:mail': account.id, 'urn:ietf:params:jmap:principals': account.id },
      username: account.email,
      apiUrl: `${this.baseUrl()}/jmap/`,
      downloadUrl: `${this.baseUrl()}/jmap/download/{accountId}/{blobId}/{name}`,
      uploadUrl: `${this.baseUrl()}/jmap/upload/{accountId}/`,
      eventSourceUrl: `${this.baseUrl()}/jmap/eventsource`,
      state: String(this.state),
    }
  }

  jmapMethod(method, args, account) {
    if (method === 'x:Domain/get') return { accountId: account.id, state: 'domain-1', list: [{ id: 'domain-1', name: DOMAIN }] }
    if (method === 'x:Account/get') {
      const ids = Array.isArray(args.ids) ? new Set(args.ids) : undefined
      return { accountId: account.id, state: 'accounts-1', list: [...this.accountRecords.values()].filter(item => !ids || ids.has(item.id)) }
    }
    if (method === 'x:Account/set') return this.accountSet(args)
    if (method === 'Principal/get') return { accountId: account.id, state: 'principals-1', list: [...this.accountRecords.values()] }
    if (method === 'Principal/query') return { accountId: account.id, queryState: 'principals-1', ids: [...this.accountRecords.keys()] }
    if (method === 'x:MailingList/get') return { accountId: account.id, state: 'lists-1', list: [] }
    if (method === 'Email/get') {
      if (Array.isArray(args.ids) && args.ids.length === 0) return { accountId: account.id, state: String(this.state), list: [] }
      const ids = Array.isArray(args.ids) ? new Set(args.ids) : undefined
      return { accountId: account.id, state: String(this.state), list: this.recordsFor(account).filter(item => !ids || ids.has(item.email.id)).map(item => item.email) }
    }
    if (method === 'Email/changes') return { accountId: account.id, oldState: String(args.sinceState || 0), newState: String(this.state), hasMoreChanges: false, created: [] }
    if (method === 'Email/query') return { accountId: account.id, queryState: String(this.state), canCalculateChanges: true, ids: this.recordsFor(account).slice(0, Number(args.limit || 20)).map(item => item.email.id) }
    if (method === 'Mailbox/get') return { accountId: account.id, state: 'mailboxes-1', list: [{ id: 'mb-inbox', role: 'inbox' }, { id: 'mb-sent', role: 'sent' }] }
    if (method === 'Email/set') return this.emailSet(args, account)
    if (method === 'Email/import') return this.emailImport(args, account)
    return { type: 'unknownMethod', description: method }
  }

  accountSet(args) {
    const created = {}
    for (const [key, value] of Object.entries(args.create || {})) {
      const email = `${value.name}@${DOMAIN}`.toLowerCase()
      const password = value.credentials?.['0']?.secret || randomUUID()
      this.addAccount({ email, password })
      const record = [...this.accountRecords.values()].find(item => item.emailAddress === email)
      created[key] = { id: record.id }
    }
    for (const [id, value] of Object.entries(args.update || {})) {
      const account = this.accountForId(id)
      if (account && value.credentials?.['0']?.secret) account.password = value.credentials['0'].secret
    }
    return { accountId: 'account-admin', oldState: 'accounts-1', newState: 'accounts-1', created, updated: Object.fromEntries(Object.keys(args.update || {}).map(id => [id, null])) }
  }

  emailSet(args, account) {
    const created = {}
    for (const [key, value] of Object.entries(args.create || {})) {
      const body = value.bodyValues?.body?.value || ''
      const record = this.recordFromFields(account.email, {
        from: value.from?.[0]?.email || account.email,
        to: value.to?.[0]?.email || account.email,
        subject: value.subject || '',
        text: body,
        headers: Object.entries(value).filter(([name]) => name.startsWith('header:')).map(([name, field]) => ({ name: name.split(':')[1], value: String(field).trim() })),
        mailbox: 'sent',
      })
      created[key] = { id: record.id }
    }
    return { accountId: account.id, oldState: String(this.state - Object.keys(created).length), newState: String(this.state), created }
  }

  emailImport(args, account) {
    const imported = {}
    for (const [key, value] of Object.entries(args.emails || {})) {
      const blob = this.blobs.get(value.blobId)
      if (!blob) continue
      void this.storeRaw(account.email, blob.content, 'sent')
      imported[key] = { id: [...this.records.values()].at(-1)?.id }
    }
    return { accountId: account.id, oldState: String(this.state), newState: String(this.state), imported }
  }

  recordFromFields(owner, fields) {
    const id = `mail-${++this.mailSequence}`
    const messageId = fields.messageId || `<${id}@${DOMAIN}>`
    const email = {
      id,
      blobId: fields.blobId || id,
      threadId: `thread-${id}`,
      mailboxIds: { [fields.mailbox === 'sent' ? 'mb-sent' : 'mb-inbox']: true },
      subject: fields.subject,
      from: [{ email: fields.from }],
      to: [{ email: fields.to }],
      messageId: [messageId],
      headers: fields.headers || [],
      receivedAt: fields.receivedAt || new Date().toISOString(),
      size: Buffer.byteLength(fields.text || ''),
      textBody: [{ partId: 'body', type: 'text/plain' }],
      bodyValues: { body: { value: fields.text || '' } },
      attachments: fields.attachments || [],
      owner,
    }
    this.records.set(id, { owner, email })
    this.state += 1
    return email
  }

  async storeRaw(recipient, raw, mailbox = 'inbox') {
    const parsed = await simpleParser(raw)
    const attachments = []
    for (const attachment of parsed.attachments || []) {
      const blobId = `blob-${++this.blobSequence}`
      this.blobs.set(blobId, { content: Buffer.from(attachment.content), type: attachment.contentType })
      attachments.push({ blobId, type: attachment.contentType, name: attachment.filename || null, size: attachment.size })
    }
    const headers = [...parsed.headers.entries()].map(([name, value]) => ({ name, value: typeof value === 'string' ? value : String(value) }))
    const record = this.recordFromFields(recipient, {
      from: parsed.from?.value?.[0]?.address || '',
      to: parsed.to?.value?.[0]?.address || recipient,
      subject: parsed.subject || '',
      text: parsed.text || '',
      headers,
      messageId: parsed.messageId || undefined,
      attachments,
      mailbox,
    })
    this.records.get(record.id).raw = Buffer.from(raw)
    return record
  }

  handleSmtp(socket) {
    socket.on('error', () => {})
    let authenticated
    let state = 'command'
    let data = ''
    let recipients = []
    let loginStep = ''
    socket.setEncoding('utf8')
    socket.write('220 isolated-mail ESMTP\r\n')
    const reply = text => socket.write(`${text}\r\n`)
    const handleLine = async line => {
      const trimmed = line.trim()
      if (loginStep === 'user') { loginStep = 'password'; socket.write('334 UGFzc3dvcmQ6\r\n'); socket.__loginUser = Buffer.from(trimmed, 'base64').toString(); return }
      if (loginStep === 'password') {
        const password = Buffer.from(trimmed, 'base64').toString()
        const account = this.accounts.get(String(socket.__loginUser || '').toLowerCase())
        if (!account || account.password !== password) { reply('535 5.7.8 Authentication credentials invalid'); loginStep = ''; return }
        authenticated = account; loginStep = ''; reply('235 2.7.0 Authentication successful'); return
      }
      const [command, ...rest] = trimmed.split(/\s+/)
      const argument = rest.join(' ')
      switch (command.toUpperCase()) {
        case 'EHLO':
        case 'HELO': reply('250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 10485760'); break
        case 'AUTH': {
          const parts = argument.split(/\s+/)
          if (parts[0]?.toUpperCase() === 'PLAIN' && parts[1]) {
            const pieces = Buffer.from(parts[1], 'base64').toString().split('\0')
            const account = this.accounts.get((pieces[1] || '').toLowerCase())
            if (!account || account.password !== pieces[2]) { reply('535 5.7.8 Authentication credentials invalid'); break }
            authenticated = account; reply('235 2.7.0 Authentication successful'); break
          }
          if (parts[0]?.toUpperCase() === 'LOGIN') { loginStep = 'user'; reply('334 VXNlcm5hbWU6'); break }
          reply('504 5.5.4 Authentication type unavailable'); break
        }
        case 'MAIL': reply(authenticated ? '250 2.1.0 Ok' : '530 5.7.0 Authentication required'); break
        case 'RCPT': {
          if (!authenticated) { reply('530 5.7.0 Authentication required'); break }
          const match = argument.match(/<([^>]+)>/)
          const recipient = (match?.[1] || '').toLowerCase()
          if (!this.accounts.has(recipient)) { reply('550 5.1.1 User unknown'); break }
          recipients.push(recipient); reply('250 2.1.5 Ok'); break
        }
        case 'DATA': if (!recipients.length) reply('503 5.5.1 Need RCPT TO first'); else { state = 'data'; reply('354 End data with <CR><LF>.<CR><LF>') } break
        case 'RSET': recipients = []; reply('250 2.0.0 Ok'); break
        case 'QUIT': reply('221 2.0.0 Bye'); socket.end(); break
        default: reply('250 2.0.0 Ok')
      }
    }
    socket.on('data', chunk => {
      if (state === 'data') {
        data += chunk
        const end = data.search(/\r?\n\.\r?\n/)
        if (end < 0) return
        const raw = data.slice(0, end).replace(/\r?\n\.\./g, '\r\n.')
        data = ''
        state = 'command'
        void Promise.all(recipients.map(recipient => this.storeRaw(recipient, Buffer.from(raw), 'inbox'))).then(() => reply('250 2.0.0 Ok'))
        recipients = []
        return
      }
      const lines = data + chunk
      const split = lines.split(/\r?\n/)
      data = split.pop() || ''
      for (const line of split) void handleLine(line)
    })
  }
}

async function requestJson(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers: { 'content-type': 'application/json', ...(options.headers || {}) } })
  const body = await response.json().catch(() => ({}))
  return { response, body }
}

async function waitFor(url, predicate = response => response.ok, timeout = 30_000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url)
      if (await predicate(response)) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error(`Timed out waiting for ${new URL(url).pathname}`)
}

function mailboxToken(email, password) { return Buffer.from(`${email}:${password}`).toString('base64') }

async function run() {
  const runtime = await mkdtemp(join(tmpdir(), 'ami2-open-source-it-'))
  const seed = randomBytes(5).toString('hex')
  const adminEmail = 'admin-' + seed + '@' + DOMAIN
  const adminPassword = randomUUID()
  const memberA = 'member-a-' + seed + '@' + DOMAIN
  const memberB = 'member-b-' + seed + '@' + DOMAIN
  const memberC = 'member-c-' + seed + '@' + DOMAIN
  const passwords = {
    [adminEmail]: adminPassword,
    [memberA]: randomUUID(),
    [memberB]: randomUUID(),
    [memberC]: randomUUID(),
  }
  const mail = new IsolatedMailService({ adminEmail, adminPassword })
  mail.addAccount({ email: memberA, password: passwords[memberA] })
  mail.addAccount({ email: memberB, password: passwords[memberB] })
  mail.addAccount({ email: memberC, password: passwords[memberC] })
  try {
    await mail.start()

    const groupRoute = await requestJson(mail.baseUrl(), '/register/api/groups')
    assert.equal(groupRoute.response.status, 404)
    const allowlist = [memberA]
    assert.equal(senderIsAllowed(memberA, allowlist), true)
    assert.equal(senderIsAllowed(memberC, allowlist), false)
    allowlist.splice(0, 1)
    assert.equal(senderIsAllowed(memberA, allowlist), false)
    allowlist.push(memberA)
    assert.equal(senderIsAllowed(memberA, allowlist), true)

    const clientA = new AampClient({
      email: memberA,
      mailboxToken: mailboxToken(memberA, passwords[memberA]),
      baseUrl: mail.baseUrl(),
      httpSendBaseUrl: '',
      smtpHost: '127.0.0.1',
      smtpPort: mail.smtpPort,
      smtpPassword: passwords[memberA],
      reconnectInterval: 250,
      persistSentCopy: false,
      rejectUnauthorized: false,
    })
    const clientB = new AampClient({
      email: memberB,
      mailboxToken: mailboxToken(memberB, passwords[memberB]),
      baseUrl: mail.baseUrl(),
      httpSendBaseUrl: '',
      smtpHost: '127.0.0.1',
      smtpPort: mail.smtpPort,
      smtpPassword: passwords[memberB],
      reconnectInterval: 250,
      persistSentCopy: false,
      rejectUnauthorized: false,
    })
    const received = []
    clientA.on('task.result', result => received.push(result))
    clientA.on('error', () => {})
    clientB.on('error', () => {})
    clientB.on('task.dispatch', async task => {
      await clientB.sendResult({
        to: memberA,
        taskId: task.taskId,
        status: 'completed',
        output: 'completed in the same task line',
        inReplyTo: task.messageId,
        attachments: [{ filename: 'result.txt', contentType: 'text/plain', content: Buffer.from('result attachment') }],
      })
    })
    await Promise.all([clientA.connect(), clientB.connect()])
    const sent = await clientA.sendTask({
      to: memberB,
      taskId: 'task-line-1',
      title: 'task line',
      bodyText: 'dispatch body',
      sessionKey: 'stable-task-line',
      attachments: [{ filename: 'input.txt', contentType: 'text/plain', content: Buffer.from('input attachment') }],
    })
    assert.equal(sent.taskId, 'task-line-1')
    await clientB.reconcileRecentEmails(20, { includeHistorical: true })
    await waitForResult(
      () => clientA.reconcileRecentEmails(20, { includeHistorical: true }),
      () => received.length > 0,
    )
    const result = received[0]
    assert.equal(result.taskId, 'task-line-1')
    assert.equal(result.output, 'completed in the same task line')
    const taskRecord = [...mail.records.values()].find(item => item.email.from?.[0]?.email === memberA && item.email.subject.includes('task line'))
    assert.ok(taskRecord)
    assert.ok(taskRecord.raw.includes(Buffer.from('dispatch body')))
    const plaintextMail = await simpleParser(taskRecord.raw)
    assert.equal(plaintextMail.subject, '[AAMP Task] task line')
    assert.equal(plaintextMail.text.includes('dispatch body'), true)
    const inputAttachment = taskRecord.email.attachments?.[0]
    assert.ok(inputAttachment)
    const downloaded = await clientB.downloadBlob(inputAttachment.blobId, inputAttachment.name)
    assert.equal(downloaded.toString(), 'input attachment')
    const burst = await Promise.all(Array.from({ length: 12 }, (_, index) => clientA.sendTask({
      to: memberB,
      taskId: 'burst-task-' + index,
      title: 'concurrent task line',
      bodyText: 'concurrent body ' + index,
      sessionKey: 'concurrent-line-' + index,
    })))
    assert.equal(new Set(burst.map(item => item.taskId)).size, 12)
    await waitForResult(
      () => clientA.reconcileRecentEmails(50, { includeHistorical: true }),
      () => received.length >= 13,
    )
    const receivedAfterBurst = received.length
    await clientB.reconcileRecentEmails(50, { includeHistorical: true })
    await clientA.reconcileRecentEmails(50, { includeHistorical: true })
    assert.equal(received.length, receivedAfterBurst)
    clientA.disconnect()
    clientB.disconnect()

    console.log(JSON.stringify({
      status: 'ok',
      checks: [
        'third-party-mail-authentication',
        'local-allowlist-authorization-and-revocation',
        'no-group-directory-dependency',
        'aamp-smtp-jmap',
        'plaintext-subject-body-attachments',
        'concurrent-aamp-delivery-and-reconcile-idempotency',
        'task-line-protocol-fields',
      ],
      ports: { mailHttp: mail.httpPort, mailSmtp: mail.smtpPort },
    }, null, 2))
  } finally {
    await mail.stop()
    await rm(runtime, { recursive: true, force: true })
  }
}

async function waitForResult(action, predicate) {
  const started = Date.now()
  while (Date.now() - started < 10_000) {
    await action()
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for AAMP result')
}

await run()
