import type { GroupMailMessage } from './group-protocol.ts'
import { mailboxRoute, type MailMessage, type MailMessageListener } from './mail-message.ts'
import type { MailboxAuth } from './imap-client.ts'

interface JmapEmail {
  id?: string
  mailboxIds?: Record<string, boolean>
  messageId?: string[]
  subject?: string
  from?: Array<{ email?: string }>
  to?: Array<{ email?: string }>
  headers?: Array<{ name?: string; value?: string }>
  receivedAt?: string
  textBody?: Array<{ partId?: string }>
  bodyValues?: Record<string, { value?: string }>
  attachments?: Array<{ blobId?: string; name?: string; type?: string; size?: number }>
}

interface JmapGroupClientOptions {
  baseUrl: string
  email: string
  auth: () => Promise<MailboxAuth>
  pollInterval: number
}

type Listener = (message: GroupMailMessage) => void | Promise<void>

function authHeader(email: string, auth: MailboxAuth): string {
  if (auth.mode === 'oauth2') return `Bearer ${auth.value}`
  return `Basic ${Buffer.from(`${email}:${auth.value}`).toString('base64')}`
}

function headerMap(email: JmapEmail): Record<string, string> {
  return Object.fromEntries((email.headers ?? [])
    .filter(header => typeof header.name === 'string' && typeof header.value === 'string')
    .map(header => [header.name!.toLowerCase(), header.value!.trim()]))
}

/** Reads ordinary and group-control mail beside the existing AAMP JMAP client. */
export class JmapGroupClient {
  private readonly options: JmapGroupClientOptions
  private readonly listeners = new Set<Listener>()
  private readonly mailListeners = new Set<MailMessageListener>()
  private readonly scannedIds = new Set<string>()
  private readonly seen = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private running = false
  private refreshing?: Promise<void>

  constructor(options: JmapGroupClientOptions) {
    this.options = { ...options, baseUrl: options.baseUrl.replace(/\/$/, '') }
  }

  onGroupMessage(listener: Listener): this {
    this.listeners.add(listener)
    return this
  }

  onMailMessage(listener: MailMessageListener): this {
    this.mailListeners.add(listener)
    return this
  }

  async start(): Promise<void> {
    this.running = true
    await this.refresh()
  }

  refresh(): Promise<void> {
    return this.refreshing ??= this.poll().finally(() => { this.refreshing = undefined; this.schedule() })
  }

  stop(): void {
    this.running = false
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }

  private schedule(): void {
    if (!this.running || this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.refresh().catch(() => {})
    }, this.options.pollInterval)
  }

  private async call(methodCalls: Array<[string, Record<string, unknown>, string]>): Promise<Array<[string, unknown, string]>> {
    const auth = await this.options.auth()
    const response = await fetch(`${this.options.baseUrl}/jmap/`, {
      method: 'POST',
      headers: { Authorization: authHeader(this.options.email, auth), 'Content-Type': 'application/json' },
      body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls }),
    })
    if (!response.ok) throw new Error(`JMAP group mailbox scan failed: ${response.status}`)
    const body = await response.json() as { methodResponses?: Array<[string, unknown, string]> }
    return body.methodResponses ?? []
  }

  private async poll(): Promise<void> {
    if (!this.running) return
    const sessionResponse = await fetch(`${this.options.baseUrl}/.well-known/jmap`, {
      headers: { Authorization: authHeader(this.options.email, await this.options.auth()) },
    })
    if (!sessionResponse.ok) throw new Error(`JMAP group session failed: ${sessionResponse.status}`)
    const session = await sessionResponse.json() as { primaryAccounts?: Record<string, string>; accounts?: Record<string, unknown> }
    const accountId = session.primaryAccounts?.['urn:ietf:params:jmap:mail'] ?? Object.keys(session.accounts ?? {})[0]
    if (!accountId) throw new Error('JMAP group mailbox has no mail account')
    const pageSize = 50
    const pending: string[] = []
    let position = 0
    const scanned = new Set<string>()
    // Exclude special folders in the query so sent mail is not downloaded
    // on every poll. A message moved to an incoming folder remains eligible.
    const mailboxes = await this.call([['Mailbox/get', { accountId, properties: ['id', 'role'] }, 'folders']])
    const folders = mailboxes.find(([name]) => name === 'Mailbox/get')?.[1] as { list?: { id: string; role: string }[] } | undefined
    const excluded = new Set(folders?.list?.filter(folder => ['sent', 'drafts', 'trash', 'junk'].includes(folder.role)).map(folder => folder.id))
    const filter = excluded.size ? { inMailboxOtherThan: [...excluded] } : undefined
    while (this.running) {
      const responses = await this.call([
        ['Email/query', { accountId, filter, sort: [{ property: 'receivedAt', isAscending: false }], position, limit: pageSize }, 'groupQuery'],
      ])
      const query = responses.find(([name]) => name === 'Email/query')?.[1] as { ids?: string[]; limit?: number } | undefined
      if (!query?.ids) throw new Error('JMAP mailbox scan: missing Email/query result')
      const ids = query.ids
      if (!ids.length || ids.every(id => scanned.has(id) || this.scannedIds.has(id))) break
      for (const id of ids) {
        if (!scanned.has(id) && !this.scannedIds.has(id)) pending.push(id)
        scanned.add(id)
      }
      if (ids.length < (query?.limit ?? pageSize)) break
      position += ids.length
    }

    // Fetch only unseen messages, in arrival order. Commit the cursor after
    // the whole scan so that a failed batch can retry without losing older mail.
    const completed: string[] = []
    while (pending.length && this.running) {
      const ids = pending.splice(-pageSize)
      const fetched = await this.call([
        ['Email/get', {
          accountId, ids,
          properties: ['id', 'mailboxIds', 'subject', 'from', 'to', 'headers', 'messageId', 'receivedAt', 'textBody', 'bodyValues', 'attachments'],
          fetchTextBodyValues: true,
        }, 'groupGet'],
      ])
      const list = (fetched.find(([name]) => name === 'Email/get')?.[1] as { list?: JmapEmail[] } | undefined)?.list
      if (!list) throw new Error('JMAP mailbox scan: missing Email/get result')
      for (const email of list.sort((a, b) => Date.parse(a.receivedAt ?? '') - Date.parse(b.receivedAt ?? ''))) {
        if (!this.running) return
        const folders = Object.keys(email.mailboxIds ?? {})
        if (folders.length && folders.every(id => excluded.has(id))) continue
        await this.receive(email)
        if (email.id) completed.push(email.id)
      }
    }
    for (const id of completed) this.scannedIds.add(id)
  }

  private async receive(email: JmapEmail): Promise<void> {
    const messageId = email.messageId?.[0] || email.id
    if (!messageId || this.seen.has(messageId)) return
    const bodyText = (email.textBody ?? []).map(part => email.bodyValues?.[part.partId ?? '']?.value ?? '').join('\n')
    const attachments = (email.attachments ?? []).flatMap(item => item.blobId ? [{
      blobId: item.blobId, filename: item.name || 'attachment',
      contentType: item.type || 'application/octet-stream', size: item.size ?? 0,
    }] : [])
    const message: MailMessage = {
      messageId, from: email.from?.[0]?.email || 'unknown@local', to: this.options.email,
      subject: email.subject ?? '', bodyText, headers: headerMap(email),
      receivedAt: email.receivedAt ?? new Date().toISOString(),
      ...(attachments.length ? { attachments } : {}),
    }
    const route = mailboxRoute(message)
    if (route === 'group') {
      for (const listener of this.listeners) await listener(message)
    } else if (route === 'mail') {
      for (const listener of this.mailListeners) await listener(message)
    }
    this.seen.add(messageId)
  }
}
