import { describe, expect, it, vi } from 'vitest'
import { allowedSenderKey, isMailboxAddress, senderIsAllowed } from '../src/local-allowlist.ts'
import DshAampAdapter from '../src/service.ts'

describe('local AAMP sender allowlist', () => {
  it('normalizes addresses and compares them case-insensitively', () => {
    expect(isMailboxAddress('person@example.test')).toBe(true)
    expect(isMailboxAddress('not an address')).toBe(false)
    expect(senderIsAllowed('  PERSON@EXAMPLE.TEST ', ['person@example.test'])).toBe(true)
    expect(senderIsAllowed('other@example.test', ['person@example.test'])).toBe(false)
  })

  it('persists, lists, and revokes only the current mailbox entries', async () => {
    const records = new Map<string, any>()
    const table = {
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      delete: vi.fn(async (key: string) => records.delete(key)),
    }
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      domain: { table: () => table },
      config: { email: 'local@example.test' },
    })

    await expect(adapter.addAllowedSender('PEER@example.test')).resolves.toEqual(['peer@example.test'])
    expect(records.get(allowedSenderKey('local@example.test', 'peer@example.test'))).toMatchObject({ ownerEmail: 'local@example.test', senderEmail: 'peer@example.test' })
    await expect(adapter.addAllowedSender('peer@example.test')).resolves.toEqual(['peer@example.test'])
    await expect(adapter.addAllowedSender('invalid')).rejects.toThrow('邮箱地址格式无效')
    await expect(adapter.removeAllowedSender('PEER@example.test')).resolves.toEqual([])
    expect(table.delete).toHaveBeenCalledWith(allowedSenderKey('local@example.test', 'peer@example.test'))
  })

  it('records an unlisted dispatch without ACK or session processing', async () => {
    const records = new Map<string, any>()
    const table = {
      entries: () => records.entries(),
      get: (key: string) => records.get(key),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    }
    const sendAck = vi.fn()
    const processDispatch = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      config: { email: 'local@example.test', groupPolicy: 'off' },
      domain: { table: () => table },
      activeDispatches: new Map(),
      ctx: { logger: { warn: vi.fn() } },
      sendValidatedDispatchAck: sendAck,
      processDispatch,
    })
    await adapter.handleDispatch({ intent: 'task.dispatch', taskId: 'blocked-task', messageId: 'blocked-message', from: 'unknown@example.test', to: 'local@example.test' })
    expect(sendAck).not.toHaveBeenCalled()
    expect(processDispatch).not.toHaveBeenCalled()
    expect([...records.values()]).toEqual([expect.objectContaining({ taskId: 'blocked-task', intent: 'task.dispatch', blockedReason: expect.stringContaining('仅收件') })])
  })
})
