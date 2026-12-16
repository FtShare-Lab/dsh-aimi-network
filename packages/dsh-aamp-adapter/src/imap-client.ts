import { ImapFlow, type FetchMessageObject } from 'imapflow'
import { simpleParser, type ParsedMail } from 'mailparser'
import { createTransport, type Transporter } from 'nodemailer'
import { randomUUID } from 'node:crypto'
import {
  AAMP_PROTOCOL_VERSION,
  buildAckHeaders,
  buildDispatchHeaders,
  buildResultHeaders,
  parseAampHeaders,
  type AampClientEvents,
  type AampMessage,
  type AampAttachment,
  type ReceivedAttachment,
  type SendResultOptions,
  type SendTaskOptions,
  type TaskAck,
  type TaskDispatch,
  type TaskHelp,
  type TaskResult,
} from 'aamp-sdk'
import { parseGroupMail, type GroupMailMessage } from './group-protocol.ts'

export type MailboxAuth =
  | { mode: 'password'; value: string }
  | { mode: 'oauth2'; value: string }

export interface ImapClientOptions {
  email: string
  smtpHost: string
  smtpPort: number
  smtpSecure?: boolean
  imapHost: string
  imapPort: number
  imapSecure?: boolean
  imapMailbox?: string
  tlsRejectUnauthorized: boolean
  reconnectInterval: number
  auth: () => Promise<MailboxAuth>
  pollInterval?: number
}

type MailEvent = keyof AampClientEvents
type MailListener<K extends MailEvent> = AampClientEvents[K]
type GroupMailListener = (message: GroupMailMessage) => void | Promise<void>

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function headerMap(parsed: ParsedMail): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, value] of parsed.headers.entries()) {
    if (typeof value === 'string') result[name.toLowerCase()] = value.trim()
  }
  return result
}

function firstAddress(value: { value?: Array<{ address?: string }> } | undefined): string {
  return value?.value?.find(item => typeof item.address === 'string')?.address?.trim() ?? ''
}

function receivedAt(message: FetchMessageObject): string {
  const value = message.internalDate
  return value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString() : new Date().toISOString()
}

function attachmentRecord(attachment: ParsedMail['attachments'][number], blobId: string): ReceivedAttachment {
  return {
    filename: attachment.filename || 'attachment',
    contentType: attachment.contentType || 'application/octet-stream',
    size: attachment.size ?? attachment.content.byteLength,
    blobId,
  }
}

function taskMessageWithMetadata(message: AampMessage, received: string, attachments: ReceivedAttachment[]): AampMessage {
  const value = message as AampMessage & { receivedAt?: string; attachments?: ReceivedAttachment[] }
  value.receivedAt = received
  if (attachments.length > 0) value.attachments = attachments
  return value
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * AAMP transport for providers that expose SMTP submission and IMAP but not
 * JMAP. It keeps protocol parsing and SMTP formatting beside the existing
 * SDK client, so the dsh adapter does not need a second task protocol.
 */
export class ImapAampClient {
  private readonly options: ImapClientOptions
  private imap: ImapFlow | undefined
  private running = false
  private connecting: Promise<void> | undefined
  private pollTimer: ReturnType<typeof setTimeout> | undefined
  private pollInFlight = false
  private groupRefresh?: Promise<void>
  private readonly pendingGroups = new Set<Promise<void>>()
  private readonly mailboxCursors = new Map<string, { validity: string; lastUid: number; backlog: Set<number>; retry: Set<number> }>()
  private readonly pendingMessages = new Map<string, Promise<void>>()
  private reconcileQueue: Promise<unknown> = Promise.resolve()
  private connected = false
  private readonly seenMessageIds = new Set<string>()
  private readonly blobs = new Map<string, Buffer>()
  private readonly listeners = new Map<string, Set<(...args: never[]) => void>>()
  private readonly groupListeners = new Set<GroupMailListener>()

  /** The adapter uses this narrow seam for its validated ACK path. */
  readonly smtpSender = { sendAck: (input: { to: string; taskId: string; inReplyTo?: string }) => this.sendAck(input) }

  constructor(options: ImapClientOptions) {
    this.options = options
  }

  on<K extends MailEvent>(event: K, listener: MailListener<K>): this {
    const entries = this.listeners.get(event) ?? new Set()
    entries.add(listener as (...args: never[]) => void)
    this.listeners.set(event, entries)
    return this
  }

  onGroupMessage(listener: GroupMailListener): this {
    this.groupListeners.add(listener)
    return this
  }

  private emit<K extends MailEvent>(event: K, ...args: Parameters<MailListener<K>>): void {
    for (const listener of this.listeners.get(event) ?? []) {
      try { listener(...args as never[]) } catch { /* listeners are isolated */ }
    }
  }

  private async createSmtp(): Promise<Transporter> {
    const auth = await this.options.auth()
    return createTransport({
      host: this.options.smtpHost,
      port: this.options.smtpPort,
      secure: this.options.smtpSecure ?? this.options.smtpPort === 465,
      auth: auth.mode === 'oauth2'
        ? { type: 'OAuth2', user: this.options.email, accessToken: auth.value }
        : { user: this.options.email, pass: auth.value },
      tls: { rejectUnauthorized: this.options.tlsRejectUnauthorized },
    })
  }

  private async sendMail(input: {
    to: string
    subject: string
    text: string
    headers: Record<string, string>
    taskId?: string
    inReplyTo?: string
    attachments?: AampAttachment[]
  }): Promise<string> {
    const transport = await this.createSmtp()
    try {
      const info = await transport.sendMail({
        from: this.options.email,
        to: input.to,
        subject: input.subject,
        text: input.text,
        headers: input.headers,
        ...(input.inReplyTo ? { inReplyTo: input.inReplyTo, references: input.inReplyTo } : {}),
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      })
      return info.messageId || `<aamp-${randomUUID()}@local>`
    } finally {
      transport.close()
    }
  }

  async sendRawMail(input: {
    to: string
    subject: string
    text: string
    headers: Record<string, string>
  }): Promise<string> {
    return this.sendMail(input)
  }

  async sendTask(options: SendTaskOptions): Promise<{ taskId: string; messageId: string }> {
    const taskId = options.taskId ?? randomUUID()
    const text = options.rawBodyText ?? [
      `Task: ${options.title}`,
      `Task ID: ${taskId}`,
      `Priority: ${options.priority ?? 'normal'}`,
      options.expiresAt ? `Expires At: ${options.expiresAt}` : 'Expires At: none',
      options.bodyText ?? '',
      '',
      '--- This email was sent by AAMP. Reply directly to submit your result. ---',
    ].join('\n')
    const messageId = await this.sendMail({
      to: options.to,
      subject: `[AAMP Task] ${options.title.replace(/[\r\n]/g, ' ').trim()}`,
      text,
      headers: buildDispatchHeaders({ ...options, taskId }),
      taskId,
      ...(options.attachments?.length ? { attachments: options.attachments } : {}),
    })
    return { taskId, messageId }
  }

  async sendResult(options: SendResultOptions): Promise<void> {
    const text = options.rawBodyText ?? [
      'AAMP Task Result', '',
      `Task ID: ${options.taskId}`,
      `Status: ${options.status}`, '',
      'Output:', options.output,
      options.errorMsg ? `\nError: ${options.errorMsg}` : '',
    ].filter(value => value !== '').join('\n')
    await this.sendMail({
      to: options.to,
      subject: `[AAMP Result] Task ${options.taskId} — ${options.status}`,
      text,
      headers: buildResultHeaders(options),
      taskId: options.taskId,
      ...(options.inReplyTo ? { inReplyTo: options.inReplyTo } : {}),
      ...(options.attachments?.length ? { attachments: options.attachments } : {}),
    })
  }

  async sendAck(options: { to: string; taskId: string; inReplyTo?: string }): Promise<void> {
    await this.sendMail({
      to: options.to,
      subject: `[AAMP ACK] Task ${options.taskId}`,
      text: '',
      headers: buildAckHeaders(options),
      taskId: options.taskId,
      ...(options.inReplyTo ? { inReplyTo: options.inReplyTo } : {}),
    })
  }

  private async connectImap(): Promise<void> {
    if (this.imap?.usable) return
    if (this.connecting) return this.connecting
    this.connecting = (async () => {
      const auth = await this.options.auth()
      const client = new ImapFlow({
        // Folder polling owns this connection. Entering IDLE between scans
        // can strand the entire scan queue if the provider never answers DONE.
        disableAutoIdle: true,
        socketTimeout: 30_000,
        host: this.options.imapHost,
        port: this.options.imapPort,
        secure: this.options.imapSecure ?? this.options.imapPort === 993,
        auth: auth.mode === 'oauth2'
          ? { user: this.options.email, accessToken: auth.value }
          : { user: this.options.email, pass: auth.value },
        logger: false,
        tls: { rejectUnauthorized: this.options.tlsRejectUnauthorized },
      })
      client.on('error', error => {
        this.emit('error', error instanceof Error ? error : new Error(String(error)))
      })
      client.on('exists', ({ count, prevCount }) => {
        if (this.imap !== client || !this.running || this.pollInFlight || count <= prevCount) return
        clearTimeout(this.pollTimer)
        this.pollTimer = undefined
        this.armPoll(0)
      })
      await client.connect()
      this.imap = client
      this.connected = true
      this.emit('connected')
    })().catch(error => {
      this.connected = false
      this.imap = undefined
      throw error
    }).finally(() => { this.connecting = undefined })
    return this.connecting
  }

  async connect({ initialScan = true } = {}): Promise<void> {
    await this.connectImap()
    if (initialScan) this.startPolling()
  }

  startPolling(): void {
    if (!this.imap?.usable) return
    this.running = true
    this.armPoll(0)
  }

  private armPoll(delay = this.options.pollInterval ?? 5000): void {
    if (!this.running || this.pollTimer !== undefined) return
    this.pollTimer = setTimeout(() => {
      this.pollTimer = undefined
      void this.poll().catch(error => {
        this.emit('error', new Error(`IMAP polling failed: ${describeError(error)}`))
        this.connected = false
        void this.reconnect()
      })
    }, delay)
  }

  private async reconnect(): Promise<void> {
    if (!this.running) return
    try { this.imap?.close() } catch { /* already closed */ }
    this.imap = undefined
    await sleep(this.options.reconnectInterval)
    if (!this.running) return
    try {
      await this.connectImap()
      this.armPoll(0)
    } catch (error) {
      this.emit('disconnected', describeError(error))
      this.armPoll(this.options.reconnectInterval)
    }
  }

  private async poll(): Promise<void> {
    if (!this.running || this.pollInFlight) return
    this.pollInFlight = true
    try {
      await this.connectImap()
      await this.reconcileRecentEmails(50, { includeHistorical: false })
    } finally {
      this.pollInFlight = false
      this.armPoll()
    }
  }

  disconnect(): void {
    this.running = false
    if (this.pollTimer !== undefined) clearTimeout(this.pollTimer)
    this.pollTimer = undefined
    this.connected = false
    try { this.imap?.logout() } catch { /* already closed */ }
    this.imap = undefined
  }

  isConnected(): boolean { return this.connected && this.imap?.usable === true }

  async verifySmtp(): Promise<boolean> {
    const transport = await this.createSmtp()
    try { await transport.verify(); return true } finally { transport.close() }
  }

  async verifyImap(): Promise<boolean> {
    const auth = await this.options.auth()
    const client = new ImapFlow({
      host: this.options.imapHost,
      port: this.options.imapPort,
      secure: this.options.imapSecure ?? this.options.imapPort === 993,
      auth: auth.mode === 'oauth2'
        ? { user: this.options.email, accessToken: auth.value }
        : { user: this.options.email, pass: auth.value },
      verifyOnly: true,
      logger: false,
      tls: { rejectUnauthorized: this.options.tlsRejectUnauthorized },
    })
    try {
      await client.connect()
      return true
    } finally {
      await client.logout().catch(() => {})
    }
  }

  reconcileRecentEmails(limit = 50, opts?: { includeHistorical?: boolean; newOnly?: boolean }): Promise<number> {
    const pending = this.reconcileQueue.catch(() => {}).then(() => this.scanMailboxes(limit, opts))
    this.reconcileQueue = pending
    return pending
  }

  refreshGroups(): Promise<void> {
    return this.groupRefresh ??= this.reconcileRecentEmails(50, { newOnly: true }).then(async () => {
      await Promise.all(this.pendingGroups)
    }).finally(() => { this.groupRefresh = undefined })
  }

  private async scanMailboxes(limit: number, opts?: { includeHistorical?: boolean; newOnly?: boolean }): Promise<number> {
    await this.connectImap()
    const client = this.imap
    if (!client) throw new Error('IMAP connection is unavailable')
    const excluded = new Set(['\\sent', '\\drafts', '\\trash', '\\junk', '\\all'])
    const folders = await client.list()
    const paths = new Set(['INBOX'])
    for (const folder of folders) {
      const flags = [...folder.flags].map(flag => flag.toLowerCase())
      if (flags.includes('\\noselect') || flags.includes('\\nonexistent')) continue
      if (excluded.has((folder.specialUse ?? '').toLowerCase()) || flags.some(flag => excluded.has(flag))) continue
      paths.add(folder.path)
    }
    let count = 0
    const failures: Error[] = []
    // Scan the inbox first during initial reconciliation.
    const order = opts?.includeHistorical ? paths : [...paths].reverse()
    for (const path of order) {
      try {
        const lock = await client.getMailboxLock(path, { readOnly: true })
        try {
          const validity = String(client.mailbox && client.mailbox.uidValidity)
          let cursor = this.mailboxCursors.get(path)
          if (!cursor || cursor.validity !== validity) {
            cursor = { validity, lastUid: 0, backlog: new Set(), retry: new Set() }
            this.mailboxCursors.set(path, cursor)
          }
          const current = cursor
          const previousUid = current.lastUid
          const incremental = !opts?.includeHistorical && previousUid > 0 && (opts?.newOnly || (!current.retry.size && !current.backlog.size))
          const uids = await client.search(incremental ? { uid: `${current.lastUid + 1}:*` } : { all: true }, { uid: true })
          const available = uids || []
          if (!incremental) {
            const existing = new Set(available)
            for (const uid of current.retry) if (!existing.has(uid)) current.retry.delete(uid)
            for (const uid of current.backlog) if (!existing.has(uid)) current.backlog.delete(uid)
          }
          for (const uid of available) {
            if (opts?.includeHistorical || uid > current.lastUid) current.backlog.add(uid)
          }
          for (const uid of available) current.lastUid = Math.max(current.lastUid, uid)
          // Retain the entire backlog, but give new mail priority over old mail.
          const batch = [...current.backlog].sort((a, b) => b - a).slice(0, Math.max(1, limit))
          const list = opts?.newOnly && previousUid > 0 ? batch.filter(uid => uid > previousUid) : [...new Set([...current.retry, ...batch])]
          if (list.length === 0) continue
          // Ordinary mail may have large attachments. Inspect headers in one
          // request before downloading complete AAMP messages.
          const headers = await client.fetchAll(list, { uid: true, headers: ['X-AAMP-Intent', 'X-AAMP-TaskId', 'X-Ami-Protocol'] }, { uid: true })
          const byUid = new Map(headers.map(message => [message.uid, message]))
          for (const uid of list) {
            const retry = (error: unknown) => {
              current.retry.add(uid)
              this.emit('error', new Error(`IMAP message ${path}/${uid} will be retried: ${describeError(error)}`))
            }
            try {
              const headerMessage = byUid.get(uid)
              if (!headerMessage?.headers) { current.retry.add(uid); continue }
              const headerText = headerMessage.headers.toString('utf8')
              const isAamp = /^x-aamp-intent:/im.test(headerText) && /^x-aamp-taskid:/im.test(headerText)
              const isGroup = /^x-ami-protocol:\s*group\.v1/im.test(headerText)
              if (!isAamp && !isGroup) {
                current.backlog.delete(uid)
                current.retry.delete(uid)
                count += 1
                continue
              }
              const message = await client.fetchOne(uid, { uid: true, source: true, internalDate: true }, { uid: true })
              if (!message || !message.source) { current.retry.add(uid); continue }
              current.retry.delete(uid)
              if (isGroup) await this.processGroupRawMessage(message, JSON.stringify([path, validity]), retry)
              else await this.processRawMessage(message, JSON.stringify([path, validity]), retry)
              current.backlog.delete(uid)
              count += 1
            } catch (error) {
              retry(error)
            }
          }
        } finally {
          lock.release()
        }
      } catch (error) {
        failures.push(new Error(`IMAP folder ${path}: ${describeError(error)}`))
      }
    }
    if (failures.length) throw new AggregateError(failures, failures.map(error => error.message).join('; '))
    return count
  }

  async downloadBlob(blobId: string): Promise<Buffer> {
    const content = this.blobs.get(blobId)
    if (!content) throw new Error(`IMAP attachment is no longer available: ${blobId}`)
    return content
  }

  private async processRawMessage(message: FetchMessageObject, scope: string, retry: (error: unknown) => void): Promise<void> {
    const parsed = await simpleParser(message.source as Buffer)
    const headers = headerMap(parsed)
    const messageId = headers['message-id']?.trim() || `<imap-${Buffer.from(scope).toString('base64url')}-${message.uid}@local>`
    if (this.seenMessageIds.has(messageId)) return
    const active = this.pendingMessages.get(messageId)
    if (active) { void active.catch(retry); return }
    const from = firstAddress(parsed.from)
    const to = this.options.email
    let subject = parsed.subject ?? headers.subject ?? ''
    let bodyText = parsed.text ?? ''
    let effectiveHeaders = headers
    let effectiveFrom = from
    let effectiveAttachments = parsed.attachments.map((attachment, index) => {
      const blobId = `imap:${scope}:${message.uid}:${index}`
      this.blobs.set(blobId, attachment.content)
      return attachmentRecord(attachment, blobId)
    })
    if (!headers['x-aamp-intent'] || !headers['x-aamp-taskid']) return
    const parsedMessage = parseAampHeaders({ from: effectiveFrom, to, messageId, subject, headers: effectiveHeaders, bodyText })
    if (!parsedMessage) return
    if ('bodyText' in parsedMessage) parsedMessage.bodyText = bodyText
    const received = receivedAt(message)
    const result = taskMessageWithMetadata(parsedMessage, received, effectiveAttachments)
    // Agent execution may take minutes. Track completion without holding the
    // mailbox lock or preventing other folders and replies from being read.
    const pending = this.emitMessage(result).then(() => {
      this.seenMessageIds.add(messageId)
    }).finally(() => { this.pendingMessages.delete(messageId) })
    this.pendingMessages.set(messageId, pending)
    void pending.catch(retry)
  }

  private async processGroupRawMessage(message: FetchMessageObject, scope: string, retry: (error: unknown) => void): Promise<void> {
    const parsed = await simpleParser(message.source as Buffer)
    const headers = headerMap(parsed)
    const messageId = headers['message-id']?.trim() || `<imap-${Buffer.from(scope).toString('base64url')}-${message.uid}@local>`
    if (this.seenMessageIds.has(messageId)) return
    const active = this.pendingMessages.get(messageId)
    if (active) { void active.catch(retry); return }
    const envelope = parseGroupMail({ bodyText: parsed.text ?? '', headers })
    if (!envelope) return
    const messageData: GroupMailMessage = {
      messageId,
      from: firstAddress(parsed.from),
      to: this.options.email,
      subject: parsed.subject ?? headers.subject ?? '',
      bodyText: parsed.text ?? '',
      headers,
      receivedAt: receivedAt(message),
    }
    const pending = Promise.all([...this.groupListeners].map(listener => listener(messageData))).then(() => {
      this.seenMessageIds.add(messageId)
    }).finally(() => {
      this.pendingMessages.delete(messageId)
      this.pendingGroups.delete(pending)
    })
    this.pendingGroups.add(pending)
    this.pendingMessages.set(messageId, pending)
    void pending.catch(retry)
  }

  private async emitMessage(message: AampMessage): Promise<void> {
    if (!('intent' in message)) return
    for (const listener of this.listeners.get(message.intent) ?? []) {
      await listener(message as never)
    }
  }
}

export { AAMP_PROTOCOL_VERSION }
