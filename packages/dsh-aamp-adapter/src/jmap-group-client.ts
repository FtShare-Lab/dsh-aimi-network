import { parseGroupMail, type GroupMailMessage } from './group-protocol.ts'
import type { MailboxAuth } from './imap-client.ts'

interface JmapEmail {
  id?: string
  messageId?: string[]
  subject?: string
  from?: Array<{ email?: string }>
  to?: Array<{ email?: string }>
  headers?: Array<{ name?: string; value?: string }>
  receivedAt?: string
  textBody?: Array<{ partId?: string }>
  bodyValues?: Record<string, { value?: string }>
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

/** Reads ordinary group-control mail beside the existing AAMP JMAP client. */
export class JmapGroupClient {
  private readonly options: JmapGroupClientOptions
  private readonly listeners = new Set<Listener>()
  private seen = new Set<string>()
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
    const responses = await this.call([
      ['Email/query', { accountId, sort: [{ property: 'receivedAt', isAscending: false }], limit: 50 }, 'groupQuery'],
    ])
    const query = responses.find(([name]) => name === 'Email/query')?.[1] as { ids?: string[] } | undefined
    const ids = query?.ids ?? []
    if (ids.length === 0) return
    const fetched = await this.call([
      ['Email/get', { accountId, ids, properties: ['id', 'subject', 'from', 'to', 'headers', 'messageId', 'receivedAt', 'textBody', 'bodyValues'], fetchTextBodyValues: true, maxBodyValueBytes: 262144 }, 'groupGet'],
    ])
    const list = (fetched.find(([name]) => name === 'Email/get')?.[1] as { list?: JmapEmail[] } | undefined)?.list ?? []
    for (const email of list.sort((left, right) => Date.parse(left.receivedAt ?? '') - Date.parse(right.receivedAt ?? ''))) {
      const headers = headerMap(email)
      const messageId = email.messageId?.[0] ?? email.id ?? ''
      if (!messageId || this.seen.has(messageId)) continue
      const bodyPart = email.textBody?.[0]?.partId
      const bodyText = bodyPart ? email.bodyValues?.[bodyPart]?.value ?? '' : ''
      if (!parseGroupMail({ bodyText, headers })) continue
      const message: GroupMailMessage = {
        messageId,
        from: email.from?.[0]?.email ?? '',
        to: email.to?.[0]?.email ?? this.options.email,
        subject: email.subject ?? '',
        bodyText,
        headers,
        receivedAt: email.receivedAt ?? new Date().toISOString(),
      }
      for (const listener of this.listeners) await listener(message)
      this.seen.add(messageId)
    }
  }
}
