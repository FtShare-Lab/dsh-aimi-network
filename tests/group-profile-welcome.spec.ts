import { describe, expect, it, vi } from 'vitest'
import DshAampAdapter from '../packages/dsh-aamp-adapter/src/service.ts'

function tableFor(records: Map<string, any>) {
  return {
    get: (key: string) => records.get(key),
    put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    update: vi.fn(async (key: string, update: (value: any) => any) => {
      const current = records.get(key)
      if (current !== undefined) records.set(key, update(current))
    }),
    entries: () => records.entries(),
  }
}

describe('group profile and receive-only default reply', () => {
  it('stores a free-form local group profile and exposes it as read-only context', async () => {
    const groups = new Map([['bob@example.test\ngroup-1', {
      ownerEmail: 'bob@example.test', groupId: 'group-1', name: 'Team', groupOwnerEmail: 'alice@example.test',
      localRole: 'member', version: 1, members: [
        { email: 'alice@example.test', role: 'owner', status: 'active' },
        { email: 'bob@example.test', role: 'member', status: 'active' },
      ], ownerPublicKey: 'key', state: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }]])
    const profiles = new Map()
    const contacts = new Map([
      ['alice@example.test', { ownerEmail: 'bob@example.test', senderEmail: 'alice@example.test', permission: 'receive', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }],
    ])
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      domainReady: Promise.resolve(),
      startPromise: Promise.resolve(),
      domain: { table: (name: string) => name === 'groups' ? tableFor(groups) : name === 'group_profiles' ? tableFor(profiles) : tableFor(contacts) },
      ownerEmail: () => 'bob@example.test',
      requireConfiguredEmail: () => 'bob@example.test',
    })

    await expect(adapter.saveGroupProfile('group-1', '这是本地维护的协作说明。\n\n先确认接口，再提交代码。')).resolves.toMatchObject({ groupId: 'group-1', content: expect.stringContaining('协作说明') })
    await expect(adapter.getGroupProfile('group-1')).resolves.toMatchObject({ content: expect.stringContaining('先确认接口') })
    const context = await adapter.groupProfileContext('group-1')
    expect(context).toContain('Team')
    expect(context).toContain('这是本地维护的协作说明。')
    expect(context).toContain('alice@example.test')
  })

  it('replies to an unlisted receive-only dispatch only when a default reply is configured', async () => {
    const deliveries = new Map<string, any>()
    const sendResult = vi.fn().mockResolvedValue(undefined)
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test', defaultReply: '链路已打通' },
      activeDispatches: new Map(),
      domain: { table: (name: string) => name === 'deliveries' ? tableFor(deliveries) : tableFor(new Map()) },
      ownerEmail: () => 'bob@example.test',
      requireConfiguredEmail: () => 'bob@example.test',
      requireClient: () => ({ sendResult }),
      ctx: { logger: { warn: vi.fn() } },
      processDispatch: vi.fn(),
      authorizeInboundDispatch: vi.fn(),
      sendValidatedDispatchAck: vi.fn(),
      resolveAgent: vi.fn(),
    })
    const task = {
      protocolVersion: '1.1', intent: 'task.dispatch', taskId: 'welcome-task', messageId: 'incoming-message',
      from: 'external@example.test', to: 'bob@example.test', title: 'Hello', subject: 'Hello', bodyText: 'Can you receive this?',
      attachments: [{ filename: 'secret.txt', contentType: 'text/plain', size: 12, blobId: 'blob-1' }],
    }

    await adapter.handleDispatch(task)
    await adapter.handleDispatch(task)

    expect(sendResult).toHaveBeenCalledTimes(1)
    expect(sendResult).toHaveBeenCalledWith(expect.objectContaining({
      to: 'external@example.test', taskId: 'welcome-task', output: '链路已打通',
      rawBodyText: '链路已打通', inReplyTo: 'incoming-message',
    }))
    expect(deliveries.get('incoming-message')).toMatchObject({ mailbox: 'inbox', status: 'delivered', bodyText: 'Can you receive this?' })
    expect(deliveries.get('incoming-message').attachments).toEqual([{ filename: 'secret.txt', contentType: 'text/plain', size: 12, blobId: 'blob-1' }])
    expect(deliveries.get('default-reply:incoming-message')).toMatchObject({ mailbox: 'outbox', intent: 'task.result', output: '链路已打通' })
    expect(adapter.processDispatch).not.toHaveBeenCalled()
    expect(adapter.authorizeInboundDispatch).not.toHaveBeenCalled()
    expect(adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
    expect(adapter.resolveAgent).not.toHaveBeenCalled()
  })

  it('does not reply when the receive-only default reply is empty', async () => {
    const deliveries = new Map<string, any>()
    const sendResult = vi.fn().mockResolvedValue(undefined)
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test', defaultReply: '' },
      activeDispatches: new Map(),
      domain: { table: (name: string) => name === 'deliveries' ? tableFor(deliveries) : tableFor(new Map()) },
      ownerEmail: () => 'bob@example.test',
      requireConfiguredEmail: () => 'bob@example.test',
      requireClient: () => ({ sendResult }),
      ctx: { logger: { warn: vi.fn() } },
      processDispatch: vi.fn(),
      authorizeInboundDispatch: vi.fn(),
      sendValidatedDispatchAck: vi.fn(),
      resolveAgent: vi.fn(),
    })
    await adapter.handleDispatch({
      protocolVersion: '1.1', intent: 'task.dispatch', taskId: 'no-reply-task', messageId: 'no-reply-message',
      from: 'external@example.test', to: 'bob@example.test', title: 'Hello', subject: 'Hello', bodyText: 'No reply',
    })
    expect(sendResult).not.toHaveBeenCalled()
    expect(deliveries.get('no-reply-message')).toMatchObject({ mailbox: 'inbox', status: 'delivered' })
  })

  it('keeps executable contacts on the agent path even when a default reply is configured', async () => {
    const deliveries = new Map<string, any>()
    const sendResult = vi.fn().mockResolvedValue(undefined)
    const processDispatch = vi.fn().mockResolvedValue(undefined)
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test', defaultReply: '不应自动回复' },
      activeDispatches: new Map(),
      domain: { table: (name: string) => name === 'deliveries' ? tableFor(deliveries) : tableFor(new Map()) },
      ownerEmail: () => 'bob@example.test',
      contactPermission: () => 'execute',
      requireClient: () => ({ sendResult }),
      authorizeInboundDispatch: vi.fn().mockResolvedValue({ groupIds: [] }),
      sendValidatedDispatchAck: vi.fn().mockResolvedValue(undefined),
      processDispatch,
      ctx: { logger: { warn: vi.fn() } },
    })

    await adapter.handleDispatch({
      protocolVersion: '1.1', intent: 'task.dispatch', taskId: 'execute-task', messageId: 'execute-message',
      from: 'trusted@example.test', to: 'bob@example.test', title: 'Execute', subject: 'Execute', bodyText: 'Run this',
    })

    expect(adapter.sendValidatedDispatchAck).toHaveBeenCalledTimes(1)
    expect(processDispatch).toHaveBeenCalledTimes(1)
    expect(sendResult).not.toHaveBeenCalled()
    expect(deliveries.size).toBe(0)
  })
})
