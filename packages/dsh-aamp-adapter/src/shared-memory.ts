import type { GroupContext } from './group-context.ts'
import { sharedMemoryEndpointCandidates } from './utils.ts'

export interface SharedMemoryItem {
  id?: string
  memory?: string
  score?: number
  metadata?: Record<string, unknown>
  [key: string]: unknown
}

export interface SharedMemoryStatus {
  configured: boolean
  connected: boolean
  error?: string
}

export interface SharedMemoryRequest {
  messageId: string
  taskId: string
  intent: string
  from: string
  to: string
  title?: string
  bodyText?: string
  output?: string
  question?: string
  blockedReason?: string
  occurredAt: string
  channelId?: string
  sessionId?: string
}

type FetchLike = typeof fetch

export class SharedMemoryBridge {
  private lastError: string | undefined
  private connected = false
  private lastProbeAt = 0
  private probePromise: Promise<void> | undefined

  constructor(
    private readonly baseUrl: () => string | undefined,
    private readonly apiKey: () => Promise<string | undefined>,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  status(): SharedMemoryStatus {
    return {
      configured: Boolean(this.baseUrl()?.trim()),
      connected: this.connected,
      ...(this.lastError ? { error: this.lastError } : {}),
    }
  }

  /** Probe the service health endpoint so status reflects availability after startup. */
  async probe(): Promise<SharedMemoryStatus> {
    if (!this.baseUrl()?.trim()) return this.status()
    const now = Date.now()
    if (now - this.lastProbeAt < 10_000) return this.status()
    if (this.probePromise === undefined) {
      this.probePromise = (async () => {
        try {
          await this.request('/health', { method: 'GET' })
        } catch {
          // request() stores the connection error for the status view.
        } finally {
          this.lastProbeAt = Date.now()
          this.probePromise = undefined
        }
      })()
    }
    await this.probePromise
    return this.status()
  }

  async search(context: GroupContext, query: string, limit = 10): Promise<SharedMemoryItem[]> {
    const params = new URLSearchParams({
      app_id: 'ami2',
      user_id: this.scope(context),
      query: query.trim(),
      limit: String(Math.max(1, Math.min(50, limit))),
    })
    const body = await this.request('/v1/memories/?' + params.toString(), { method: 'GET' }, context)
    if (Array.isArray(body)) return body as SharedMemoryItem[]
    if (isRecord(body) && Array.isArray(body.results)) return body.results as SharedMemoryItem[]
    if (isRecord(body) && Array.isArray(body.memories)) return body.memories as SharedMemoryItem[]
    return []
  }

  async add(context: GroupContext, text: string, source: Record<string, unknown>): Promise<unknown> {
    return this.request('/v1/memories/', {
      method: 'POST',
      body: JSON.stringify({
        messages: [{ role: 'user', content: text }],
        user_id: this.scope(context),
        app_id: 'ami2',
        metadata: {
          ...source,
          groupId: context.groupIds[0],
          groupNames: context.groupNames,
        },
      }),
    }, context)
  }

  /** Record raw AAMP activity in Mem0's native Requests collection. */
  async recordRequest(context: GroupContext, request: SharedMemoryRequest): Promise<unknown> {
    return this.request('/v1/requests/', {
      method: 'POST',
      body: JSON.stringify({
        app_id: 'ami2',
        user_id: this.scope(context),
        ...request,
      }),
    }, context)
  }

  async listRequests(context: GroupContext, limit = 200): Promise<Record<string, unknown>[]> {
    const params = new URLSearchParams({
      app_id: 'ami2',
      user_id: this.scope(context),
      limit: String(Math.max(1, Math.min(1000, limit))),
    })
    const body = await this.request('/v1/requests/?' + params.toString(), { method: 'GET' }, context)
    if (Array.isArray(body)) return body.filter(isRecord)
    if (isRecord(body) && Array.isArray(body.results)) return body.results.filter(isRecord)
    return []
  }

  async listEntities(context: GroupContext): Promise<Record<string, unknown>[]> {
    const params = new URLSearchParams({ app_id: 'ami2', user_id: this.scope(context) })
    const body = await this.request('/v1/entities/?' + params.toString(), { method: 'GET' }, context)
    if (Array.isArray(body)) return body.filter(isRecord)
    if (isRecord(body) && Array.isArray(body.results)) return body.results.filter(isRecord)
    return []
  }

  async update(context: GroupContext, memoryId: string, text: string, source: Record<string, unknown>): Promise<unknown> {
    return this.request('/v1/memories/' + encodeURIComponent(memoryId) + '/', {
      method: 'PUT',
      body: JSON.stringify({
        text,
        user_id: this.scope(context),
        app_id: 'ami2',
        metadata: {
          ...source,
          groupId: context.groupIds[0],
          groupNames: context.groupNames,
        },
      }),
    }, context)
  }

  async delete(context: GroupContext, memoryId: string): Promise<unknown> {
    return this.request('/v1/memories/' + encodeURIComponent(memoryId) + '/', {
      method: 'DELETE',
      body: JSON.stringify({
        user_id: this.scope(context),
        app_id: 'ami2',
      }),
    }, context)
  }

  private scope(context: GroupContext): string {
    const groupId = context.groupIds[0]?.trim()
    if (!groupId) throw new Error('shared memory requires a verified group context')
    return 'group:' + groupId
  }

  private async request(path: string, init: RequestInit, context?: GroupContext): Promise<unknown> {
    const configured = this.baseUrl()?.trim()
    if (!configured) throw new Error('shared memory is not configured')
    const apiKey = await this.apiKey()
    const headers = new Headers(init.headers)
    headers.set('accept', 'application/json')
    headers.set('content-type', 'application/json')
    if (context !== undefined) {
      headers.set('x-ami-mailbox', context.email)
      headers.set('x-ami-group-id', context.groupIds[0] ?? '')
    }
    if (apiKey) headers.set('authorization', 'Bearer ' + apiKey)
    let response: Response | undefined
    let lastError: unknown
    for (const candidate of sharedMemoryEndpointCandidates(configured)) {
      try {
        response = await this.fetchImpl(candidate.replace(/\/$/, '') + path, { ...init, headers })
        break
      } catch (error) {
        lastError = error
      }
    }
    if (response === undefined) {
      this.connected = false
      this.lastError = lastError instanceof Error ? lastError.message : String(lastError)
      throw lastError instanceof Error ? lastError : new Error(String(lastError))
    }
    if (!response.ok) {
      this.connected = false
      this.lastError = 'Mem0 HTTP ' + response.status
      throw new Error(this.lastError)
    }
    this.connected = true
    this.lastError = undefined
    if (response.status === 204) return undefined
    return response.json()
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
