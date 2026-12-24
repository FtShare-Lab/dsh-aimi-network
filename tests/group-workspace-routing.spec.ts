import { describe, expect, it, vi } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import DshAampAdapter from '../packages/dsh-aamp-adapter/src/service.ts'
import { groupSchema } from '../packages/dsh-aamp-adapter/src/storage.ts'

function table(records: Map<string, any>) {
  return {
    get: (key: string) => records.get(key),
    put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    delete: vi.fn(async (key: string) => { records.delete(key) }),
    entries: () => records.entries(),
  }
}

function group(groupId: string, workspacePath?: string) {
  return {
    ownerEmail: 'bob@example.test',
    groupId,
    name: groupId,
    groupOwnerEmail: 'bob@example.test',
    localRole: 'owner' as const,
    version: 1,
    members: [
      { email: 'bob@example.test', role: 'owner' as const, status: 'active' as const },
      { email: 'alice@example.test', role: 'member' as const, status: 'active' as const },
    ],
    state: 'active' as const,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...(workspacePath ? { workspacePath } : {}),
  }
}

describe('local group workspace routing', () => {
  it('keeps old group records valid and stores the binding by groupId', async () => {
    const parsed = groupSchema.parse(group('group-old'))
    expect(parsed.workspacePath).toBeUndefined()

    const groups = new Map([['bob@example.test\ngroup-new', group('group-new')]])
    const root = await mkdtemp(join(tmpdir(), 'ami-group-workspace-'))
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      domain: { table: (name: string) => name === 'groups' ? table(groups) : table(new Map()) },
      ownerEmail: () => 'bob@example.test',
      requireConfiguredEmail: () => 'bob@example.test',
      groups: () => table(groups),
      groupKey: (id: string) => `bob@example.test\n${id}`,
      ctx: { workspaceRegistry: {
        resolveByPath: vi.fn().mockResolvedValue({ path: root, id: 'workspace-a' }),
        create: vi.fn(),
      } },
      groupView: (value: any) => value,
    })

    const result = await adapter.setGroupWorkspace('group-new', root)
    expect(result.workspacePath).toBe(root)
    expect(groups.get('bob@example.test\ngroup-new')).toMatchObject({ workspacePath: root })
    expect(groupSchema.parse(groups.get('bob@example.test\ngroup-new')).workspacePath).toBe(root)
    await expect(adapter.groupWorkspacePath('group-new')).resolves.toBe(root)

    const restarted = Object.create(DshAampAdapter.prototype) as any
    Object.assign(restarted, {
      domain: { table: (name: string) => name === 'groups' ? table(groups) : table(new Map()) },
      groups: () => table(groups),
      groupKey: (id: string) => `bob@example.test\n${id}`,
      ctx: { workspaceRegistry: { resolveByPath: vi.fn(async (path: string) => ({ path, id: 'restored-workspace' })), create: vi.fn() } },
    })
    await expect(restarted.groupWorkspacePath('group-new')).resolves.toBe(root)

    await adapter.setGroupWorkspace('group-new', '')
    expect(groups.get('bob@example.test\ngroup-new')).not.toHaveProperty('workspacePath')
    await expect(adapter.groupWorkspacePath('group-new')).resolves.toBeUndefined()
  })

  it('selects separate native workspace paths for separate groups', async () => {
    const groups = new Map([
      ['bob@example.test\ngroup-a', group('group-a', '/work/a')],
      ['bob@example.test\ngroup-b', group('group-b', '/work/b')],
      ['bob@example.test\ngroup-c', group('group-c')],
      ['bob@example.test\ngroup-c', group('group-c')],
    ])
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      domain: { table: (name: string) => name === 'groups' ? table(groups) : table(new Map()) },
      groups: () => table(groups),
      groupKey: (id: string) => `bob@example.test\n${id}`,
      ctx: { workspaceRegistry: {
        resolveByPath: vi.fn(async (path: string) => ({ path, id: path })),
        create: vi.fn(),
      } },
    })

    await expect(adapter.groupWorkspacePath('group-a')).resolves.toBe('/work/a')
    await expect(adapter.groupWorkspacePath('group-b')).resolves.toBe('/work/b')
  })

  it('creates inbound sessions in the native workspace selected by each explicit groupId', async () => {
    const groups = new Map([
      ['bob@example.test\ngroup-a', group('group-a', '/work/a')],
      ['bob@example.test\ngroup-b', group('group-b', '/work/b')],
      ['bob@example.test\ngroup-c', group('group-c')],
    ])
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>()
    const channels = new Map<string, any>()
    const sessionCreate = vi.fn().mockResolvedValue(undefined)
    const sessionRename = vi.fn()
    const followup = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test', agentPreset: 'ami', maxAttachmentBytes: 1024, groupPolicy: 'off' },
      domain: { table: (name: string) => name === 'groups' ? table(groups) : name === 'deliveries' ? table(deliveries) : name === 'threads' ? table(threads) : table(channels) },
      ctx: {
        agentPresets: { resolve: vi.fn().mockResolvedValue({ id: 'ami' }) },
        workspaceRegistry: { resolveByPath: vi.fn(async (path: string) => ({ id: `workspace:${path}`, path })), create: vi.fn() },
        sessionController: { create: sessionCreate },
        sessionTitle: { rename: sessionRename },
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
        logger: { warn: vi.fn() },
      },
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session: {}, followup } }),
      applyInboundPermissions: vi.fn(),
      groupProfileContext: vi.fn().mockResolvedValue(undefined),
      recordAampConversation: vi.fn(),
      contactPermission: () => 'execute',
      senderIsAllowed: () => true,
      defaultWorkspacePath: vi.fn().mockResolvedValue('/default'),
    })

    for (const [groupId, taskId] of [['group-a', 'inbound-a'], ['group-b', 'inbound-b'], ['group-c', 'inbound-c']]) {
      await adapter.dispatchInbound({
        protocolVersion: '1.1', taskId, messageId: `${taskId}-message`, intent: 'task.dispatch',
        from: 'alice@example.test', to: 'bob@example.test', title: `Task ${groupId}`, subject: `Task ${groupId}`,
        bodyText: 'run in the group workspace', dispatchContext: { 'ami.groupId': groupId },
      })
    }
    expect(sessionCreate).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'workspace:/work/a' }))
    expect(sessionCreate).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'workspace:/work/b' }))
    expect(sessionCreate).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'workspace:/default' }))
    expect([...threads.values()]).toEqual(expect.arrayContaining([
      expect.objectContaining({ taskId: 'inbound-a', groupId: 'group-a', workspacePath: '/work/a' }),
      expect.objectContaining({ taskId: 'inbound-b', groupId: 'group-b', workspacePath: '/work/b' }),
      expect.objectContaining({ taskId: 'inbound-c', groupId: 'group-c', workspacePath: '/default' }),
    ]))
  })

  it('carries the selected groupId and its workspace into an outbound AAMP task', async () => {
    const groups = new Map([['bob@example.test\ngroup-a', group('group-a', '/work/a')]])
    const client = { sendTask: vi.fn().mockResolvedValue({ taskId: 'task-a', messageId: 'message-a' }) }
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>()
    const channels = new Map<string, any>()
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      client,
      config: { email: 'bob@example.test' },
      domain: { table: (name: string) => name === 'groups' ? table(groups) : table(name === 'deliveries' ? deliveries : name === 'threads' ? threads : channels) },
      groups: () => table(groups),
      groupKey: (id: string) => `bob@example.test\n${id}`,
      ctx: { workspaceRegistry: { resolveByPath: vi.fn(async (path: string) => ({ path, id: path })), create: vi.fn() }, sessions: { get: () => undefined } },
      findThread: vi.fn().mockReturnValue(undefined),
      ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-a', channelKey: 'group-a-key', sessionId: 'session-a', lastMessageAt: '2026-01-01T00:00:00.000Z' }),
      defaultWorkspacePath: vi.fn().mockResolvedValue('/default'),
      deliveries: () => table(deliveries),
      threads: () => table(threads),
      channels: () => table(channels),
      recordAampConversation: vi.fn(),
    })

    await adapter.executeTaskSend({
      input: { to: 'alice@example.test', title: 'In group A', bodyText: 'work', groupId: 'group-a', workspacePath: '/outside' },
      email: 'bob@example.test',
      title: 'In group A',
      recipients: ['alice@example.test'],
      groupContexts: [{ email: 'bob@example.test', groupIds: ['group-a'], groupNames: ['group-a'], resolvedAt: '' }],
      bodies: [{ bodyText: 'work' }],
      origin: 'user',
    })

    expect(adapter.ensureChannel).toHaveBeenCalledWith(expect.objectContaining({ workspacePath: '/work/a', groupId: 'group-a' }))
    expect(client.sendTask).toHaveBeenCalledWith(expect.objectContaining({ dispatchContext: { 'ami.groupId': 'group-a' } }))
    expect(deliveries.get('message-a')).toMatchObject({ groupId: 'group-a', workspacePath: '/work/a' })

    client.sendTask.mockResolvedValueOnce({ taskId: 'task-legacy', messageId: 'message-legacy' })
    await adapter.executeTaskSend({
      input: { to: 'alice@example.test', title: 'Legacy route', bodyText: 'old task' },
      email: 'bob@example.test',
      title: 'Legacy route',
      recipients: ['alice@example.test'],
      groupContexts: [{ email: 'bob@example.test', groupIds: ['group-a'], groupNames: ['group-a'], resolvedAt: '' }],
      bodies: [{ bodyText: 'old task' }],
      origin: 'user',
    })
    expect(adapter.ensureChannel).toHaveBeenLastCalledWith(expect.objectContaining({ workspacePath: '/default' }))
    expect(client.sendTask.mock.calls.at(-1)?.[0].dispatchContext).toBeUndefined()
  })

  it('rejects a forged groupId before an inbound session is created', async () => {
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { groupPolicy: 'off' },
      groupDirectoryConfigured: () => false,
      groupDirectoryRequired: () => false,
      localGroupContext: () => ({ email: 'bob@example.test', groupIds: ['group-a'], groupNames: ['A'], resolvedAt: '' }),
      senderIsAllowed: () => true,
      ctx: { logger: { warn: vi.fn() } },
    })

    await expect(adapter.authorizeInboundDispatch({
      taskId: 'task-forged', messageId: 'message-forged', intent: 'task.dispatch', protocolVersion: '1.1',
      from: 'alice@example.test', to: 'bob@example.test', title: 'forged', subject: 'forged', bodyText: 'x',
      dispatchContext: { 'ami.groupId': 'group-b' },
    }, false)).resolves.toBeUndefined()
  })

  it('records a receive-only grouped task without entering the agent path', async () => {
    const deliveries = new Map<string, any>()
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test', defaultReply: '' },
      startPromise: Promise.resolve(),
      activeDispatches: new Map(),
      activeInbound: new Map(),
      deliveries: () => table(deliveries),
      deliveryKey: (messageId: string) => messageId,
      hasDeliveredInboundDispatch: () => false,
      contactPermission: () => 'receive',
      senderIsAllowed: () => false,
      authorizeInboundDispatch: vi.fn().mockResolvedValue({ groupIds: ['group-a'] }),
      inboxAttachments: vi.fn().mockResolvedValue([]),
      requireConfiguredEmail: () => 'bob@example.test',
      requireClient: vi.fn(),
      ctx: { logger: { warn: vi.fn() } },
    })

    await adapter.handleDispatch({
      taskId: 'receive-group-task', messageId: 'receive-group-message', intent: 'task.dispatch', protocolVersion: '1.1',
      from: 'alice@example.test', to: 'bob@example.test', title: 'Read only', subject: 'Read only', bodyText: 'mail',
      dispatchContext: { 'ami.groupId': 'group-a' },
    })

    expect(deliveries.get('receive-group-message')).toMatchObject({ groupId: 'group-a', blockedReason: '联系人权限为仅收件，未触发 Agent。' })
    expect(adapter.requireClient).not.toHaveBeenCalled()
  })
})
