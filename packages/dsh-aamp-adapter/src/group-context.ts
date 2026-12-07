import { createPublicKey, verify } from 'node:crypto'
import { readFile } from 'node:fs/promises'

export interface GroupDirectoryEntry {
  id: string
  name: string
  emailAddress?: string
  members: string[]
}

export interface GroupContext {
  email: string
  groupIds: string[]
  groupNames: string[]
  resolvedAt: string
  /** When a memory operation explicitly targets another group, this is the verified scope. */
  targetGroupId?: string
  /** Cross-group conversation authorization does not imply memory access. */
  memoryAuthorized?: boolean
}

export interface GroupDirectoryResponse {
  groups: GroupDirectoryEntry[]
}

export interface GroupManifestGrant {
  subjectEmail: string
  targetGroupId: string
  conversation?: boolean
  memory?: boolean
}

export interface SignedGroupManifest {
  version: number
  issuedAt: string
  expiresAt: string
  groups: GroupDirectoryEntry[]
  grants?: GroupManifestGrant[]
  signature: string
}

export class GroupAccessDeniedError extends Error {
  readonly code = 'AAMP_GROUP_ACCESS_DENIED'
  constructor(message = 'AAMP group policy denied this operation') {
    super(message)
    this.name = 'GroupAccessDeniedError'
  }
}

export class GroupDirectoryUnavailableError extends Error {
  readonly code = 'AAMP_GROUP_DIRECTORY_UNAVAILABLE'
  constructor(message = 'AAMP group directory is unavailable') {
    super(message)
    this.name = 'GroupDirectoryUnavailableError'
  }
}

type FetchLike = typeof fetch

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

function normalizeGroup(value: GroupDirectoryEntry): GroupDirectoryEntry {
  return {
    id: String(value.id).trim(),
    name: String(value.name).trim(),
    ...(typeof value.emailAddress === 'string' && value.emailAddress.trim() ? { emailAddress: value.emailAddress.trim() } : {}),
    members: Array.isArray(value.members)
      ? value.members.filter(item => typeof item === 'string').map(normalizeEmail)
      : [],
  }
}

function parseGroup(value: Record<string, unknown>): GroupDirectoryEntry | undefined {
  if (typeof value.id !== 'string' || typeof value.name !== 'string') return undefined
  return normalizeGroup({
    id: value.id,
    name: value.name,
    ...(typeof value.emailAddress === 'string' ? { emailAddress: value.emailAddress } : {}),
    members: Array.isArray(value.members) ? value.members.filter((item): item is string => typeof item === 'string') : [],
  })
}

function normalizeGrant(value: unknown): GroupManifestGrant | undefined {
  if (!isRecord(value) || typeof value.subjectEmail !== 'string' || typeof value.targetGroupId !== 'string') return undefined
  return {
    subjectEmail: normalizeEmail(value.subjectEmail),
    targetGroupId: value.targetGroupId.trim(),
    ...(value.conversation === true ? { conversation: true } : {}),
    ...(value.memory === true ? { memory: true } : {}),
  }
}

function manifestPayload(value: Pick<SignedGroupManifest, 'version' | 'issuedAt' | 'expiresAt' | 'groups' | 'grants'>): Buffer {
  const groups = value.groups
    .map(group => ({
      id: group.id,
      name: group.name,
      ...(group.emailAddress ? { emailAddress: group.emailAddress } : {}),
      members: [...group.members].map(normalizeEmail).sort(),
    }))
    .sort((left, right) => left.id.localeCompare(right.id))
  const grants = [...(value.grants ?? [])]
    .map(grant => ({
      subjectEmail: normalizeEmail(grant.subjectEmail),
      targetGroupId: grant.targetGroupId,
      ...(grant.conversation === true ? { conversation: true } : {}),
      ...(grant.memory === true ? { memory: true } : {}),
    }))
    .sort((left, right) => `${left.subjectEmail}:${left.targetGroupId}`.localeCompare(`${right.subjectEmail}:${right.targetGroupId}`))
  return Buffer.from(JSON.stringify({ version: value.version, issuedAt: value.issuedAt, expiresAt: value.expiresAt, groups, grants }), 'utf8')
}

export function signedGroupManifestPayload(value: Pick<SignedGroupManifest, 'version' | 'issuedAt' | 'expiresAt' | 'groups' | 'grants'>): Buffer {
  return manifestPayload(value)
}

export function verifySignedGroupManifest(value: unknown, publicKey: string, now = Date.now()): { groups: GroupDirectoryEntry[]; grants: GroupManifestGrant[]; version: number } {
  if (!isRecord(value) || typeof value.version !== 'number' || !Number.isInteger(value.version) || value.version < 1) {
    throw new GroupDirectoryUnavailableError('group manifest has an invalid version')
  }
  if (typeof value.issuedAt !== 'string' || typeof value.expiresAt !== 'string' || typeof value.signature !== 'string') {
    throw new GroupDirectoryUnavailableError('group manifest is missing signed metadata')
  }
  const issuedAt = Date.parse(value.issuedAt)
  const expiresAt = Date.parse(value.expiresAt)
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= issuedAt || expiresAt <= now) {
    throw new GroupDirectoryUnavailableError('group manifest is expired or has invalid dates')
  }
  const groups = Array.isArray(value.groups)
    ? value.groups.filter(isRecord).map(parseGroup).filter((group): group is GroupDirectoryEntry => group !== undefined && group.id !== '' && group.name !== '')
    : []
  if (groups.length === 0) throw new GroupDirectoryUnavailableError('group manifest has no groups')
  const grants = Array.isArray(value.grants)
    ? value.grants.map(normalizeGrant).filter((grant): grant is GroupManifestGrant => grant !== undefined && grant.targetGroupId !== '')
    : []
  let key: ReturnType<typeof createPublicKey>
  try {
    key = createPublicKey(publicKey)
  } catch (error) {
    throw new GroupDirectoryUnavailableError(`group manifest public key is invalid: ${error instanceof Error ? error.message : String(error)}`)
  }
  const signature = Buffer.from(value.signature, 'base64')
  const payload = manifestPayload({ version: value.version, issuedAt: value.issuedAt, expiresAt: value.expiresAt, groups, grants })
  if (!verify(null, payload, key, signature)) throw new GroupDirectoryUnavailableError('group manifest signature verification failed')
  return { groups, grants, version: value.version }
}

export class GroupResolver {
  private cache: GroupDirectoryEntry[] | undefined
  private cacheExpiresAt = 0
  private refreshInFlight: Promise<GroupDirectoryEntry[]> | undefined
  private manifestGrants: GroupManifestGrant[] | undefined
  private manifestVersion: number | undefined

  constructor(
    private readonly baseUrl: () => string,
    private readonly currentEmail: () => string | undefined,
    private readonly options: {
      ttlMs?: number
      fetchImpl?: FetchLike
      manifestPath?: () => string
      manifestPublicKey?: () => string
    } = {},
  ) {}

  async refresh(): Promise<GroupDirectoryEntry[]> {
    if (this.refreshInFlight) return this.refreshInFlight
    const fetchImpl = this.options.fetchImpl ?? fetch
    const promise = (async () => {
      const manifestPath = this.options.manifestPath?.().trim() ?? ''
      if (manifestPath) {
        const publicKey = this.options.manifestPublicKey?.().trim() ?? ''
        if (!publicKey) throw new GroupDirectoryUnavailableError('group manifest public key is not configured')
        let raw: unknown
        try {
          raw = JSON.parse(await readFile(manifestPath, 'utf8'))
        } catch (error) {
          throw new GroupDirectoryUnavailableError(`cannot read group manifest: ${error instanceof Error ? error.message : String(error)}`)
        }
        const verified = verifySignedGroupManifest(raw, publicKey)
        this.manifestGrants = verified.grants
        this.manifestVersion = verified.version
        this.cache = verified.groups
        this.cacheExpiresAt = Date.now() + (this.options.ttlMs ?? 15_000)
        return verified.groups
      }
      const base = this.baseUrl().replace(/\/$/, '')
      let response: Response
      try {
        response = await fetchImpl(base + '/register/api/groups', {
          cache: 'no-store',
          headers: { accept: 'application/json' },
        })
      } catch (error) {
        throw new GroupDirectoryUnavailableError(error instanceof Error ? error.message : String(error))
      }
      if (!response.ok) {
        throw new GroupDirectoryUnavailableError('group directory returned HTTP ' + response.status)
      }
      let body: unknown
      try {
        body = await response.json()
      } catch {
        throw new GroupDirectoryUnavailableError('group directory returned invalid JSON')
      }
      if (!isRecord(body) || !Array.isArray(body.groups)) {
        throw new GroupDirectoryUnavailableError('group directory response has no groups')
      }
      const groups = body.groups
        .filter(isRecord)
        .map(parseGroup)
        .filter((group): group is GroupDirectoryEntry => group !== undefined && group.id !== '' && group.name !== '')
      this.cache = groups
      this.manifestGrants = undefined
      this.manifestVersion = undefined
      this.cacheExpiresAt = Date.now() + (this.options.ttlMs ?? 15_000)
      return groups
    })()
    this.refreshInFlight = promise
    try {
      return await promise
    } finally {
      if (this.refreshInFlight === promise) this.refreshInFlight = undefined
    }
  }

  invalidate(): void {
    this.cacheExpiresAt = 0
  }

  manifestInfo(): { version?: number; source: 'signed-manifest' | 'directory' | 'none' } {
    if (this.manifestVersion !== undefined) return { version: this.manifestVersion, source: 'signed-manifest' }
    if (this.cache !== undefined) return { source: 'directory' }
    return { source: 'none' }
  }

  async groups(): Promise<GroupDirectoryEntry[]> {
    if (this.cache && Date.now() < this.cacheExpiresAt) return this.cache
    return this.refresh()
  }

  async expandRecipients(recipients: string[]): Promise<string[]> {
    const groups = await this.groups()
    const expanded = new Set<string>()
    for (const recipient of recipients) {
      const normalized = normalizeEmail(recipient)
      const group = groups.find(item => item.emailAddress !== undefined && normalizeEmail(item.emailAddress) === normalized)
      if (group === undefined) {
        expanded.add(normalized)
        continue
      }
      for (const member of group.members) expanded.add(normalizeEmail(member))
    }
    return [...expanded]
  }

  async resolve(email = this.currentEmail()): Promise<GroupContext> {
    const normalized = email ? normalizeEmail(email) : ''
    if (!normalized) throw new GroupDirectoryUnavailableError('current mailbox is not configured')
    const groups = await this.groups()
    const matching = groups.filter(group => group.members.includes(normalized))
    return {
      email: normalized,
      groupIds: matching.map(group => group.id),
      groupNames: matching.map(group => group.name),
      resolvedAt: new Date().toISOString(),
    }
  }

  resolveCached(email = this.currentEmail()): GroupContext | undefined {
    const normalized = email ? normalizeEmail(email) : ''
    if (!normalized || !this.cache || Date.now() >= this.cacheExpiresAt) return undefined
    const matching = this.cache.filter(group => group.members.includes(normalized))
    return {
      email: normalized,
      groupIds: matching.map(group => group.id),
      groupNames: matching.map(group => group.name),
      resolvedAt: new Date().toISOString(),
    }
  }

  async assertExchange(sender: string, recipients: string[]): Promise<GroupContext> {
    const senderContext = await this.resolve(sender)
    if (senderContext.groupIds.length === 0) {
      throw new GroupAccessDeniedError('mailbox ' + normalizeEmail(sender) + ' does not belong to a registered group')
    }
    const groups = await this.groups()
    for (const recipient of recipients) {
      await this.buildExchangeContext(sender, recipient, senderContext, groups)
    }
    return senderContext
  }

  async exchangeContext(sender: string, recipient: string): Promise<GroupContext> {
    const groups = await this.groups()
    const senderContext = await this.resolve(sender)
    return this.buildExchangeContext(sender, recipient, senderContext, groups)
  }

  private async buildExchangeContext(sender: string, recipient: string, senderContext: GroupContext, groups: GroupDirectoryEntry[]): Promise<GroupContext> {
    const normalized = normalizeEmail(recipient)
    const recipientGroups = new Set(groups.filter(group => group.members.includes(normalized)).map(group => group.id))
    const commonGroupIds = senderContext.groupIds.filter(groupId => recipientGroups.has(groupId))
    if (commonGroupIds.length === 0) {
      const results = await Promise.all([...recipientGroups].map(groupId => this.checkPermission(senderContext.email, groupId, 'conversation')))
      const targetGroupId = [...recipientGroups].find((_groupId, index) => results[index] === true)
      if (!targetGroupId) throw new GroupAccessDeniedError('mailbox ' + normalized + ' has no group in common with ' + senderContext.email)
      return { ...senderContext, targetGroupId, memoryAuthorized: false, resolvedAt: new Date().toISOString() }
    }
    return {
      ...senderContext,
      groupIds: commonGroupIds,
      groupNames: commonGroupIds.map(groupId => groups.find(group => group.id === groupId)?.name ?? groupId),
      resolvedAt: new Date().toISOString(),
    }
  }

  async authorizeMemory(sender: string, targetGroupId: string): Promise<GroupContext> {
    const senderContext = await this.resolve(sender)
    const target = String(targetGroupId).trim()
    if (!target) throw new GroupAccessDeniedError('target group is required')
    if (senderContext.groupIds.includes(target)) {
      const group = (await this.groups()).find(item => item.id === target)
      return { ...senderContext, groupIds: [target], groupNames: [group?.name ?? target], targetGroupId: target, memoryAuthorized: true, resolvedAt: new Date().toISOString() }
    }
    const allowed = await this.checkPermission(senderContext.email, target, 'memory')
    if (!allowed) throw new GroupAccessDeniedError('cross-group shared memory permission denied')
    const group = (await this.groups()).find(item => item.id === target)
    if (!group) throw new GroupAccessDeniedError('target group is unavailable')
    return { ...senderContext, groupIds: [target], groupNames: [group.name], targetGroupId: target, memoryAuthorized: true, resolvedAt: new Date().toISOString() }
  }

  private async checkPermission(subjectEmail: string, targetGroupId: string, kind: 'conversation' | 'memory'): Promise<boolean> {
    if (this.manifestGrants !== undefined) {
      return this.manifestGrants.some(grant => normalizeEmail(grant.subjectEmail) === normalizeEmail(subjectEmail)
        && grant.targetGroupId === targetGroupId
        && grant[kind] === true)
    }
    const fetchImpl = this.options.fetchImpl ?? fetch
    try {
      const response = await fetchImpl(this.baseUrl().replace(/\/$/, '') + '/register/api/permissions/check', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ subjectEmail, targetGroupId, kind }),
      })
      if (!response.ok) return false
      const body = await response.json()
      return body?.allowed === true
    } catch {
      return false
    }
  }

  assertExchangeCached(sender: string, recipient: string): boolean {
    const senderContext = this.resolveCached(sender)
    const recipientContext = this.resolveCached(recipient)
    if (!senderContext || !recipientContext || senderContext.groupIds.length === 0 || recipientContext.groupIds.length === 0) return false
    return recipientContext.groupIds.some(groupId => senderContext.groupIds.includes(groupId))
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
