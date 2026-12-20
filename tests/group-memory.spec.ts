import { describe, expect, it, vi } from 'vitest'
import { GroupAccessDeniedError, GroupDirectoryUnavailableError, GroupResolver } from '../packages/dsh-aamp-adapter/src/group-context.ts'
import { SharedMemoryBridge } from '../packages/dsh-aamp-adapter/src/shared-memory.ts'

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('A2A group authorization', () => {
  const groups = [
    { id: 'group-zk', name: 'team-alpha', members: ['leader@example.test', 'member@example.test'] },
    { id: 'group-test', name: 'test', members: ['test@example.test'] },
  ]

  it('allows members of the same group and rejects cross-group exchange', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ groups }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'member@example.test', { fetchImpl })
    await expect(resolver.assertExchange('member@example.test', ['leader@example.test'])).resolves.toMatchObject({ groupIds: ['group-zk'] })
    await expect(resolver.assertExchange('member@example.test', ['test@example.test'])).rejects.toBeInstanceOf(GroupAccessDeniedError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('does not authorize from an expired cache', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ groups }))
      .mockRejectedValueOnce(new Error('directory offline'))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'member@example.test', { fetchImpl, ttlMs: 1 })
    await resolver.groups()
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(resolver.resolveCached()).toBeUndefined()
    await expect(resolver.resolve()).rejects.toBeInstanceOf(GroupDirectoryUnavailableError)
  })

  it('keeps group ids server-derived when resolving a mailbox', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ groups }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'test@example.test', { fetchImpl })
    await expect(resolver.resolve('test@example.test')).resolves.toEqual(expect.objectContaining({
      email: 'test@example.test',
      groupIds: ['group-test'],
      groupNames: ['test'],
    }))
  })

  it('returns the group shared by the specific sender and recipient', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ groups: [
      { id: 'group-a', name: 'A', members: ['multi@example.test', 'a@example.test'] },
      { id: 'group-b', name: 'B', members: ['multi@example.test', 'b@example.test'] },
    ] }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'multi@example.test', { fetchImpl })
    await expect(resolver.exchangeContext('multi@example.test', 'b@example.test')).resolves.toMatchObject({ groupIds: ['group-b'], groupNames: ['B'] })
  })

  it('expands a group mailbox into its current members for delivery', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ groups: [{
      id: 'group-zk', name: 'team-alpha', emailAddress: 'team-alpha@example.test', members: ['a@example.test', 'b@example.test'],
    }] }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'sender@example.test', { fetchImpl })
    await expect(resolver.expandRecipients(['team-alpha@example.test', 'a@example.test'])).resolves.toEqual(['a@example.test', 'b@example.test'])
  })

  it('ignores malformed directory entries instead of granting an implicit group', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ groups: [{ id: 'group-test', name: 'test', members: ['test@example.test'] }, { id: 'missing-name' }] }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'test@example.test', { fetchImpl })
    await expect(resolver.resolve()).resolves.toMatchObject({ groupIds: ['group-test'] })
  })

  it('checks a directed conversation grant only after common-group access fails', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ groups }))
      .mockResolvedValueOnce(response({ allowed: true }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'member@example.test', { fetchImpl })
    await expect(resolver.exchangeContext('member@example.test', 'test@example.test')).resolves.toMatchObject({ groupIds: ['group-zk'], targetGroupId: 'group-test', memoryAuthorized: false })
    expect(fetchImpl.mock.calls[1]?.[1]).toMatchObject({ method: 'POST' })
    expect(JSON.parse(fetchImpl.mock.calls[1]?.[1]?.body as string)).toMatchObject({ subjectEmail: 'member@example.test', targetGroupId: 'group-test', kind: 'conversation' })
  })

  it('keeps memory grants independent from conversation grants', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ groups }))
      .mockResolvedValueOnce(response({ allowed: true }))
    const resolver = new GroupResolver(() => 'http://stalwart.test', () => 'member@example.test', { fetchImpl })
    await expect(resolver.authorizeMemory('member@example.test', 'group-test')).resolves.toMatchObject({ groupIds: ['group-test'], targetGroupId: 'group-test' })
    expect(JSON.parse(fetchImpl.mock.calls[1]?.[1]?.body as string).kind).toBe('memory')
  })
})

describe('Mem0 shared memory bridge', () => {
  const context = {
    email: 'member@example.test',
    groupIds: ['group-zk'],
    groupNames: ['team-alpha'],
    resolvedAt: '2026-11-05T00:00:00.000Z',
  }

  it('forces the group scope into every request', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [{ id: 'memory-1', memory: 'decision' }] }))
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => 'secret', fetchImpl)
    const result = await bridge.search(context, 'decision')
    expect(result).toHaveLength(1)
    const request = fetchImpl.mock.calls[0]?.[0]
    expect(String(request)).toContain('app_id=ami2')
    expect(String(request)).toContain('user_id=group%3Agroup-zk')
    const headers = fetchImpl.mock.calls[0]?.[1]?.headers as Headers
    expect(headers.get('authorization')).toBe('Bearer secret')
  })

  it('reports failures without affecting an independent local layer', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('mem0 offline'))
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => undefined, fetchImpl)
    await expect(bridge.search(context, 'anything')).rejects.toThrow('mem0 offline')
    expect(bridge.status()).toMatchObject({ configured: true, connected: false, error: 'mem0 offline' })
  })

  it('probes Mem0 health so a fresh adapter reports the service as connected', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ ok: true, service: 'mem0' }))
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => 'secret', fetchImpl)

    expect(bridge.status()).toMatchObject({ configured: true, connected: false })
    await expect(bridge.probe()).resolves.toMatchObject({ configured: true, connected: true })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe('http://mem0.test/health')
    await bridge.probe()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('keeps the server-derived group scope when caller metadata is forged', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [] }))
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => undefined, fetchImpl)
    await bridge.add(context, 'team decision', { groupId: 'forged-group', sourceMessageId: 'message-1' })
    const body = JSON.parse(fetchImpl.mock.calls[0]?.[1]?.body as string)
    expect(body.user_id).toBe('group:group-zk')
    expect(body.metadata.groupId).toBe('group-zk')
  })

  it('records AAMP activity and reads native Requests and Entities in the same group scope', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ id: 'aamp:1', method: 'AAMP', created_at: '2026-11-05T00:00:00.000Z' }))
      .mockResolvedValueOnce(response({ results: [{ id: 'aamp:1' }] }))
      .mockResolvedValueOnce(response({ results: [{ id: 'group:group-zk', type: 'user' }] }))
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => undefined, fetchImpl)
    await bridge.recordRequest(context, {
      messageId: 'message-1',
      taskId: 'task-1',
      intent: 'task.dispatch',
      from: context.email,
      to: 'leader@example.test',
      bodyText: 'progress',
      occurredAt: '2026-11-05T00:00:00.000Z',
    })
    const requestBody = JSON.parse(fetchImpl.mock.calls[0]?.[1]?.body as string)
    expect(requestBody).toMatchObject({ app_id: 'ami2', user_id: 'group:group-zk', messageId: 'message-1', taskId: 'task-1' })
    expect(requestBody).not.toHaveProperty('memoryType')
    await expect(bridge.listRequests(context)).resolves.toEqual([{ id: 'aamp:1' }])
    await expect(bridge.listEntities(context)).resolves.toEqual([{ id: 'group:group-zk', type: 'user' }])
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain('user_id=group%3Agroup-zk')
    expect(String(fetchImpl.mock.calls[2]?.[0])).toContain('/v1/entities/')
  })

  it('does not call Mem0 without a verified group scope', async () => {
    const fetchImpl = vi.fn()
    const bridge = new SharedMemoryBridge(() => 'http://mem0.test', async () => undefined, fetchImpl)
    await expect(bridge.search({ ...context, groupIds: [], groupNames: [] }, 'anything')).rejects.toThrow('verified group context')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
