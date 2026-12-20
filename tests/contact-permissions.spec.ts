import { describe, expect, it, vi } from 'vitest'
import DshAampAdapter from '../packages/dsh-aamp-adapter/src/service.ts'

function adapter(records: Array<{ senderEmail: string; permission?: 'receive' | 'execute' }>) {
  const rows = new Map(records.map(record => [record.senderEmail, {
    ownerEmail: 'bob@example.test',
    senderEmail: record.senderEmail,
    ...(record.permission ? { permission: record.permission } : {}),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }]))
  const value = Object.create(DshAampAdapter.prototype) as { config: { email: string }; domain: unknown; senderIsAllowed(sender: string): boolean; contactPermission(sender: string): string | undefined }
  Object.assign(value, {
    config: { email: 'bob@example.test' },
    domain: { table: () => ({ entries: () => rows.entries() }) },
  })
  return value
}

describe('contact permissions', () => {
  it('keeps one contact identity while separating receiving from execution', () => {
    const value = adapter([
      { senderEmail: 'receive@example.test', permission: 'receive' },
      { senderEmail: 'execute@example.test', permission: 'execute' },
    ])
    expect(value.contactPermission('receive@example.test')).toBe('receive')
    expect(value.senderIsAllowed('receive@example.test')).toBe(false)
    expect(value.contactPermission('execute@example.test')).toBe('execute')
    expect(value.senderIsAllowed('execute@example.test')).toBe(true)
  })

  it('preserves old allowlist records as executable contacts', () => {
    const value = adapter([{ senderEmail: 'legacy@example.test' }])
    expect(value.contactPermission('legacy@example.test')).toBe('execute')
    expect(value.senderIsAllowed('legacy@example.test')).toBe(true)
  })

  it('records receive-only tasks without acknowledging or executing them', async () => {
    const deliveries = new Map<string, any>()
    const put = async (key: string, value: any) => { deliveries.set(key, value) }
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      domain: { table: (name: string) => name === 'deliveries' ? {
        get: (key: string) => deliveries.get(key),
        put,
      } : { entries: () => [] } },
      activeDispatches: new Map(),
      ownerEmail: () => 'bob@example.test',
      contactPermission: () => 'receive',
      ctx: { logger: { warn: () => {} } },
      sendValidatedDispatchAck: vi.fn(),
      processDispatch: vi.fn(),
    })

    await adapter.handleDispatch({
      protocolVersion: '0.3',
      intent: 'task.dispatch',
      taskId: 'receive-only-task',
      messageId: 'receive-only-message',
      from: 'alice@example.test',
      to: 'bob@example.test',
      title: 'Read only',
      subject: 'Read only',
      bodyText: 'Visible in the mailbox',
    })

    expect(deliveries.get('receive-only-message')).toMatchObject({
      mailbox: 'inbox',
      status: 'delivered',
      blockedReason: '联系人权限为仅收件，未触发 Agent。',
    })
    expect(adapter.processDispatch).not.toHaveBeenCalled()
    expect(adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
  })
})
