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
  private lastUid = 0
  private connected = false
  private readonly seenMessageIds = new Set<string>()
  private readonly blobs = new Map<string, Buffer>()
  private readonly listeners = new Map<string, Set<(...args: never[]) => void>>()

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

  async connect(): Promise<void> {
    this.running = true
    await this.connectImap()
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

  async reconcileRecentEmails(limit = 50, opts?: { includeHistorical?: boolean }): Promise<number> {
    await this.connectImap()
    const client = this.imap
    if (!client) throw new Error('IMAP connection is unavailable')
    const lock = await client.getMailboxLock(this.options.imapMailbox ?? 'INBOX')
    try {
      const uids = await client.search({ all: true }, { uid: true })
      const list = (uids === false || uids === undefined ? [] : uids)
        .filter(uid => opts?.includeHistorical || uid > this.lastUid)
        .slice(-Math.max(1, limit))
      for (const uid of list) {
        const message = await client.fetchOne(uid, { uid: true, source: true, internalDate: true }, { uid: true })
        if (message === false || message === undefined || !message.source) continue
        this.lastUid = Math.max(this.lastUid, uid)
        await this.processRawMessage(message)
      }
      return list.length
    } finally {
      lock.release()
    }
  }

  async downloadBlob(blobId: string): Promise<Buffer> {
    const content = this.blobs.get(blobId)
    if (!content) throw new Error(`IMAP attachment is no longer available: ${blobId}`)
    return content
  }

  private async processRawMessage(message: FetchMessageObject): Promise<void> {
    const parsed = await simpleParser(message.source as Buffer)
    const headers = headerMap(parsed)
    const messageId = headers['message-id']?.trim() || `<imap-${message.uid}@local>`
    if (this.seenMessageIds.has(messageId)) return
    const from = firstAddress(parsed.from)
    const to = this.options.email
    let subject = parsed.subject ?? headers.subject ?? ''
    let bodyText = parsed.text ?? ''
    let effectiveHeaders = headers
    let effectiveFrom = from
    let effectiveAttachments = parsed.attachments.map((attachment, index) => {
      const blobId = `imap:${message.uid}:${index}`
      this.blobs.set(blobId, attachment.content)
      return attachmentRecord(attachment, blobId)
    })
    if (!headers['x-aamp-intent'] || !headers['x-aamp-taskid']) return
    const parsedMessage = parseAampHeaders({ from: effectiveFrom, to, messageId, subject, headers: effectiveHeaders, bodyText })
    if (!parsedMessage) return
    if ('bodyText' in parsedMessage) parsedMessage.bodyText = bodyText
    const received = receivedAt(message)
    this.seenMessageIds.add(messageId)
    const result = taskMessageWithMetadata(parsedMessage, received, effectiveAttachments)
    this.emitMessage(result)
  }

  private emitMessage(message: AampMessage): void {
    if (!('intent' in message)) return
    switch (message.intent) {
      case 'task.dispatch': this.emit('task.dispatch', message as TaskDispatch); break
      case 'task.result': this.emit('task.result', message as TaskResult); break
      case 'task.help_needed': this.emit('task.help_needed', message as TaskHelp); break
      case 'task.ack': this.emit('task.ack', message as TaskAck); break
      default: break
    }
  }
}

export { AAMP_PROTOCOL_VERSION }
