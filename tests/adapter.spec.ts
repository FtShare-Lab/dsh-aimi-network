import { describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const aampGate = vi.hoisted(() => {
  const clients: Array<{
    jmapClient: { skipMail?: (headers: Record<string, string>) => boolean }
    handlers: Record<string, (payload: unknown) => void>
    reconcileRecentEmails(limit?: number, opts?: { includeHistorical?: boolean }): Promise<number>
  }> = []
  const ack = {
    messageId: 'ack-replay',
    taskId: 'task-replay',
    intent: 'task.ack',
    from: 'alice@example.test',
    to: 'bob@example.test',
  }
  const reconcileCalls: Array<{ limit?: number, opts?: { includeHistorical?: boolean } }> = []
  class AampClient {
    jmapClient: { skipMail?: (headers: Record<string, string>) => boolean } = {}
    handlers: Record<string, (payload: unknown) => void> = {}
    constructor(_config: unknown) {
      clients.push(this)
    }
    on(event: string, handler: (payload: unknown) => void) {
      this.handlers[event] = handler
    }
    async connect() {}
    async verifySmtp() { return true }
    disconnect() {}
    async reconcileRecentEmails(limit?: number, opts?: { includeHistorical?: boolean }) {
      reconcileCalls.push({ limit, opts })
      this.handlers['task.ack']?.(ack)
      return 1
    }
  }
  return { clients, reconcileCalls, AampClient }
})

vi.mock('aamp-sdk', () => ({ AampClient: aampGate.AampClient }))

import DshAampAdapter, { Config, channelKeyFor, normalizeDailyReportTime, normalizeHostSchedule, normalizeSubject, normalizeTimeZone, sameDailyReportSchedule, volatileConfigRequiresActivation } from '../packages/dsh-aamp-adapter/src/service.ts'
import { deliverySchema, threadSchema } from '../packages/dsh-aamp-adapter/src/storage.ts'
import { amiPersonaPrefix, amiPersonaSuffix, amiPresetId } from '../packages/dsh-ami-preset/src/index.ts'
import { explainSendFailure, inactiveAdapterMessage } from '../packages/dsh-aamp-adapter/src/activation-error.ts'
import { AAMP_MAX_PARTS, AAMP_MAX_SINGLE_BODY_BYTES, assemblePayloads, parseBodyPart, planBodyDelivery } from '../packages/dsh-aamp-adapter/src/body-parts.ts'
import { attachmentSize, explainConnectionFailure, preflightBaseUrl, resolveMailEndpoints } from '../packages/dsh-aamp-adapter/src/utils.ts'
import { downloadReceivedAttachments, readLocalAttachments, readStoredAttachments } from '../packages/dsh-aamp-adapter/src/attachments.ts'
import { calendarDayDistance, decideScheduledTaskGate, reconcileScheduleClock, scheduleLocalDate, scheduledTaskDue, scheduledTaskRunId, withExclusiveLock } from '../packages/dsh-aamp-adapter/src/scheduled-tasks.ts'

const nowForTest = (): string => new Date().toISOString()

describe('AAMP adapter MVP', () => {
  it('resolves the preset manifest used by the bundle skill path', () => {
    const manifest = new URL('../packages/dsh-ami-preset/package.json', import.meta.url)
    expect(existsSync(manifest)).toBe(true)
  })

  it('creates inbound sessions through the native controller to inherit model selection', async () => {
    const create = vi.fn().mockResolvedValue({})
    const rename = vi.fn()
    const put = vi.fn()
    const session = { id: 'session-test' }
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { agentPreset: 'ami', workspacePath: '/workspace' },
      ctx: {
        agentPresets: { resolve: vi.fn().mockResolvedValue({ id: 'ami' }) },
        workspaceRegistry: {
          resolveByPath: vi.fn().mockResolvedValue(undefined),
          create: vi.fn().mockResolvedValue({ id: 'workspace-test', path: '/workspace' }),
        },
        sessionController: { create },
        sessionTitle: { rename },
      },
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session } }),
      threads: () => ({ put }),
    })
    const sessionId = await adapter.createSession({ taskId: 'task-test', from: 'alice@example.test', title: 'Test' })
    expect(create).toHaveBeenCalledWith({ sessionId, workspaceId: 'workspace-test', agentPreset: 'ami' })
    expect(rename).toHaveBeenCalledWith(session, 'Test')
    expect(put).toHaveBeenCalledWith('task-test', expect.objectContaining({ sessionId, peer: 'alice@example.test' }))
  })

  it('accepts legacy model fields without exposing them in the plugin schema', () => {
    const resolved = Config({
      email: 'user@example.test',
      modelProvider: 'legacy-provider',
      model: 'legacy-model',
      modelReasoningEffort: 'high',
    })
    expect(resolved.email?.get()).toBe('user@example.test')
    expect(Object.keys(Config.dict ?? {})).not.toEqual(expect.arrayContaining(['modelProvider', 'model', 'modelReasoningEffort']))
    expect(resolved.smtpPort?.get()).toBeUndefined()
  })

  it('does not expose mail encryption settings', () => {
    expect(Object.keys(Config.dict ?? {})).not.toEqual(expect.arrayContaining(['encryptionMode', 'encryptionDirectoryUrl', 'encryptionKeyRef']))
  })

  it('defaults to direct AAMP sending and validates the three send approval modes', () => {
    expect(Config({ email: 'user@example.test' }).sendApprovalMode?.get()).toBe('none')
    expect(Config({ email: 'user@example.test' }).inboundPermissionMode?.get()).toBe('workspace')
    for (const inboundPermissionMode of ['full', 'workspace', 'approval'] as const) {
      expect(Config({ email: 'user@example.test', inboundPermissionMode }).inboundPermissionMode?.get()).toBe(inboundPermissionMode)
    }
    for (const sendApprovalMode of ['none', 'allowlisted', 'all'] as const) {
      expect(Config({ email: 'user@example.test', sendApprovalMode }).sendApprovalMode?.get()).toBe(sendApprovalMode)
    }
  })

  it('reads the current send approval mode from the live config reference', () => {
    const adapter = Object.create(DshAampAdapter.prototype) as { config: { sendApprovalMode: { get: () => string } }; sendApprovalMode: () => string }
    Object.assign(adapter, { config: { sendApprovalMode: { get: () => 'all' } } })
    expect(adapter.sendApprovalMode()).toBe('all')
  })

  it('maps inbound permission modes to the native dsh permission presets', () => {
    const adapter = Object.create(DshAampAdapter.prototype) as {
      config: { inboundPermissionMode: { get: () => string } }
      inboundPermissionPreset: () => string
    }
    for (const [mode, preset] of [
      ['full', 'danger-full-access'],
      ['workspace', 'workspace-write'],
    ] as const) {
      Object.assign(adapter, { config: { inboundPermissionMode: { get: () => mode } } })
      expect(adapter.inboundPermissionPreset()).toBe(preset)
    }
  })

  it('uses native read-only and approval events for inbound approval mode', () => {
    const permissionSet = vi.fn()
    const append = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      config: { inboundPermissionMode: { get: () => string } }
      ctx: { permissionPresets: { set: typeof permissionSet } }
      applyInboundPermissions: (session: { append: typeof append }) => void
    }
    Object.assign(adapter, {
      config: { inboundPermissionMode: { get: () => 'approval' } },
      ctx: { permissionPresets: { set: permissionSet } },
    })
    adapter.applyInboundPermissions({ append })
    expect(append).toHaveBeenCalledWith('sandbox/mode', { mode: 'read-only' })
    expect(append).toHaveBeenCalledWith('approval/policy', { policy: 'ask' })
    expect(permissionSet).not.toHaveBeenCalled()
  })

  it('does not send or record a task before approval and consumes approval once', async () => {
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>()
    const channels = new Map<string, any>()
    const client = { sendTask: vi.fn().mockResolvedValue({ taskId: 'task-approved', messageId: 'message-approved' }) }
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { records.set(key, update(records.get(key))) }),
      entries: () => records.entries(),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      client,
      config: { email: 'sender@example.test', sendApprovalMode: 'all', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      ctx: { sessions: { get: () => undefined } },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-approved', channelKey: 'key-approved', sessionId: 'session-approved', lastMessageAt: nowForTest() }),
      deliveries: () => table(deliveries),
      threads: () => table(threads),
      channels: () => table(channels),
      requireClient: () => client,
      requireConfiguredEmail: () => 'sender@example.test',
      recordAampConversation: vi.fn(),
    })

    const pending = await adapter.sendTask({ to: 'peer@example.test', title: 'Approval', bodyText: 'Sensitive content' })
    expect(pending.status).toBe('pending-approval')
    if (pending.status !== 'pending-approval') return
    expect(client.sendTask).not.toHaveBeenCalled()
    expect(deliveries).toHaveLength(0)
    await expect(adapter.listPendingSendApprovals()).resolves.toHaveLength(1)

    await adapter.approvePendingSend(pending.request.requestId)
    expect(client.sendTask).toHaveBeenCalledTimes(1)
    await expect(adapter.approvePendingSend(pending.request.requestId)).rejects.toThrow(/expired or does not exist/)
    expect(client.sendTask).toHaveBeenCalledTimes(1)
  })

  it('keeps an agent send pending until the panel decides and returns the final result', async () => {
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>()
    const channels = new Map<string, any>()
    const client = { sendTask: vi.fn().mockResolvedValue({ taskId: 'task-agent-approval', messageId: 'message-agent-approval' }) }
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { records.set(key, update(records.get(key))) }),
      entries: () => records.entries(),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(), client,
      config: { email: 'sender@example.test', sendApprovalMode: 'all', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      ctx: { sessions: { get: () => undefined } },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-agent-approval', channelKey: 'key-agent-approval', sessionId: 'session-agent-approval', lastMessageAt: nowForTest() }),
      deliveries: () => table(deliveries), threads: () => table(threads), channels: () => table(channels),
      requireClient: () => client, requireConfiguredEmail: () => 'sender@example.test', recordAampConversation: vi.fn(),
    })
    const agent = { session: {} }
    const completion = adapter.sendTask({ to: 'peer@example.test', title: 'Agent approval', bodyText: 'Wait for the user' }, undefined, { agent: agent as never, callId: 'call-pending', signal: new AbortController().signal })
    await new Promise(resolve => { setTimeout(resolve, 0) })
    const [request] = await adapter.listPendingSendApprovals()
    expect(request?.requestId).toBeTruthy()
    expect(client.sendTask).not.toHaveBeenCalled()
    await adapter.approvePendingSend(request?.requestId as string)
    await expect(completion).resolves.toMatchObject({ status: 'submitted', taskId: 'task-agent-approval' })
    expect(client.sendTask).toHaveBeenCalledTimes(1)

    const rejectedCompletion = adapter.sendTask({ to: 'peer@example.test', title: 'Agent rejection', bodyText: 'Do not send' }, undefined, { agent: agent as never, callId: 'call-rejected', signal: new AbortController().signal })
    await new Promise(resolve => { setTimeout(resolve, 0) })
    const [rejectedRequest] = await adapter.listPendingSendApprovals()
    expect(rejectedRequest?.requestId).toBeTruthy()
    adapter.rejectPendingSend(rejectedRequest?.requestId as string)
    await expect(rejectedCompletion).rejects.toThrow('rejected by the user')
    expect(client.sendTask).toHaveBeenCalledTimes(1)
  })

  it('treats the legacy allowlisted send mode as the approval mode', async () => {
    const make = (mode: 'none' | 'allowlisted' | 'all') => {
      const client = { sendTask: vi.fn().mockResolvedValue({ taskId: 'task-approval-mode', messageId: `message-${mode}` }) }
      const adapter = Object.create(DshAampAdapter.prototype)
      const table = () => ({ put: vi.fn(async () => {}), get: () => undefined, entries: () => [][Symbol.iterator]() })
      Object.assign(adapter, {
        startPromise: Promise.resolve(), client,
        config: { email: 'sender@example.test', sendApprovalMode: mode, maxAttachmentBytes: 1024, workspacePath: '/workspace' },
        ctx: { sessions: { get: () => undefined } },
        allowedSenderList: () => ['peer@example.test'],
        defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
        ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-approval-mode', channelKey: 'key-approval-mode', sessionId: 'session-approval-mode', lastMessageAt: nowForTest() }),
        deliveries: table, threads: table, channels: table,
        requireClient: () => client, requireConfiguredEmail: () => 'sender@example.test', recordAampConversation: vi.fn(),
      })
      return { adapter, client }
    }
    const direct = make('none')
    await expect(direct.adapter.sendTask({ to: 'outside@example.test', title: 'Direct', bodyText: 'no approval' })).resolves.toMatchObject({ status: 'submitted' })
    expect(direct.client.sendTask).toHaveBeenCalledTimes(1)

    const legacy = await make('allowlisted').adapter.sendTask({ to: 'peer@example.test', title: 'Legacy', bodyText: 'approval required' })
    expect(legacy.status).toBe('pending-approval')

    const all = await make('all').adapter.sendTask({ to: 'peer@example.test', title: 'All', bodyText: 'approval required' })
    expect(all.status).toBe('pending-approval')
  })

  it('uses dsh native approval when the current session exposes an interactive policy', async () => {
    const client = { sendTask: vi.fn().mockResolvedValue({ taskId: 'task-native', messageId: 'message-native' }) }
    const approval = { config: { policy: 'ask' as const }, request: vi.fn().mockResolvedValue('allowed-once') }
    const adapter = Object.create(DshAampAdapter.prototype)
    const table = () => ({ put: vi.fn(async () => {}), get: () => undefined, entries: () => [][Symbol.iterator]() })
    Object.assign(adapter, {
      startPromise: Promise.resolve(), client,
      config: { email: 'sender@example.test', sendApprovalMode: 'all', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      ctx: { get: (name: string) => name === 'approval' ? approval : undefined, sessions: { get: () => undefined } },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-native', channelKey: 'key-native', sessionId: 'session-native', lastMessageAt: nowForTest() }),
      deliveries: table, threads: table, channels: table,
      requireClient: () => client, requireConfiguredEmail: () => 'sender@example.test', recordAampConversation: vi.fn(),
    })
    const agent = { session: {} }
    const result = await adapter.sendTask({ to: 'peer@example.test', title: 'Native', bodyText: 'Approve this' }, undefined, { agent: agent as never, callId: 'call-native', signal: new AbortController().signal })
    expect(result.status).toBe('submitted')
    expect(approval.request).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'aamp_send_task',
      callId: 'call-native',
      reason: expect.stringContaining('正文：\nApprove this'),
      displayReason: expect.objectContaining({ zh: expect.stringContaining('收件人：peer@example.test') }),
    }))
    expect(client.sendTask).toHaveBeenCalledTimes(1)
  })

  it('rejects a pending reply without transport or history writes, and sends it once after approval', async () => {
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>([['task-reply', {
      taskId: 'task-reply', ownerEmail: 'sender@example.test', peer: 'peer@example.test', title: 'Reply approval',
    }]])
    const client = { sendResult: vi.fn().mockResolvedValue(undefined) }
    const attachment = { filename: 'report.txt', contentType: 'text/plain', content: Buffer.from('report'), size: 6, localPath: '/workspace/report.txt' }
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { records.set(key, update(records.get(key))) }),
      entries: () => records.entries(),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(), client,
      config: { email: 'sender@example.test', sendApprovalMode: 'all', maxAttachmentBytes: 1024 },
      ctx: { sessions: { get: () => undefined } },
      groupResolver: undefined,
      deliveries: () => table(deliveries), threads: () => table(threads), channels: () => table(new Map()),
      requireClient: () => client, requireConfiguredEmail: () => 'sender@example.test', recordAampConversation: vi.fn(),
    })

    const pending = await adapter.sendReply('task-reply', 'Sensitive reply', 'agent', [attachment])
    expect(pending.status).toBe('pending-approval')
    if (pending.status !== 'pending-approval') return
    expect(pending.request.attachmentNames).toEqual(['report.txt'])
    expect(client.sendResult).not.toHaveBeenCalled()
    adapter.rejectPendingSend(pending.request.requestId)
    expect(client.sendResult).not.toHaveBeenCalled()
    await expect(adapter.approvePendingSend(pending.request.requestId)).rejects.toThrow(/expired or does not exist/)

    const second = await adapter.sendReply('task-reply', 'Sensitive reply', 'agent', [attachment])
    expect(second.status).toBe('pending-approval')
    if (second.status !== 'pending-approval') return
    await adapter.approvePendingSend(second.request.requestId)
    await expect(adapter.approvePendingSend(second.request.requestId)).rejects.toThrow(/expired or does not exist/)
    expect(client.sendResult).toHaveBeenCalledTimes(1)
    expect(deliveries).toHaveLength(1)
  })

  it('stores regular external mail and replies through SMTP without creating a session', async () => {
    const records = new Map<string, any>()
    const table = {
      get: (key: string) => records.get(key),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      entries: () => records.entries(),
    }
    const sender = {
      sendRawMail: vi.fn().mockResolvedValue('<reply@example.test>'),
      disconnect: vi.fn(),
    }
    const adapter = Object.create(DshAampAdapter.prototype) as any
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      config: { email: 'bob@example.test', sendApprovalMode: 'none', maxAttachmentBytes: 1024 },
      deliveries: () => table,
      threads: () => ({ get: () => undefined, entries: () => new Map().entries() }),
      requireConfiguredEmail: () => 'bob@example.test',
      requireClient: () => ({ downloadBlob: vi.fn() }),
      mailTransport: vi.fn().mockResolvedValue({ smtpHost: 'smtp.example.test', smtpPort: 587 }),
      createImapClient: vi.fn().mockReturnValue(sender),
      groupDirectoryConfigured: () => false,
      localActiveGroups: () => [],
    })

    await adapter.handleOrdinaryMail({
      messageId: '<ordinary@example.test>',
      from: 'alice@example.test',
      to: 'bob@example.test',
      subject: 'Hello',
      bodyText: 'A regular message',
      headers: {},
      receivedAt: nowForTest(),
    })
    const inbound = [...records.values()][0]
    expect(inbound).toMatchObject({ intent: 'mail.message', mailbox: 'inbox', from: 'alice@example.test', bodyText: 'A regular message' })
    expect(records.size).toBe(1)

    const result = await adapter.sendReply(inbound.taskId, 'Reply from the mailbox')
    expect(result).toMatchObject({ status: 'submitted' })
    expect(sender.sendRawMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'alice@example.test',
      subject: 'Re: Hello',
      inReplyTo: '<ordinary@example.test>',
    }))
    expect(records.size).toBe(2)
    expect([...records.values()].some(record => record.mailbox === 'outbox' && record.intent === 'mail.message')).toBe(true)
    const tasks = await adapter.listTasks()
    expect(tasks).toHaveLength(1)
    expect(tasks[0].messages).toHaveLength(2)
    expect(tasks[0].messages).toEqual(expect.arrayContaining([expect.objectContaining({ intent: 'mail.message', canReply: true })]))
  })

  it('drops an approval request after its deadline without sending', async () => {
    vi.useFakeTimers()
    try {
      const client = { sendTask: vi.fn() }
      const adapter = Object.create(DshAampAdapter.prototype)
      const table = () => ({ put: vi.fn(async () => {}), get: () => undefined, entries: () => [][Symbol.iterator]() })
      Object.assign(adapter, {
        startPromise: Promise.resolve(), client,
        config: { email: 'sender@example.test', sendApprovalMode: 'all', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
        ctx: { sessions: { get: () => undefined } },
        defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
        ensureChannel: vi.fn(), deliveries: table, threads: table, channels: table,
        requireClient: () => client, requireConfiguredEmail: () => 'sender@example.test',
      })
      const pending = await adapter.sendTask({ to: 'peer@example.test', title: 'Expires', bodyText: 'Too late' })
      expect(pending.status).toBe('pending-approval')
      if (pending.status !== 'pending-approval') return
      vi.advanceTimersByTime(10 * 60 * 1000 + 1)
      await expect(adapter.approvePendingSend(pending.request.requestId)).rejects.toThrow(/expired or does not exist/)
      expect(client.sendTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('records eligible AAMP conversations without an encryption setting', () => {
    const recordRequest = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: {},
      sharedMemory: { recordRequest },
      sharedMemoryWrite: vi.fn(async (_operation, _context, _input, write) => write()),
      historicalAckSuppressions: 0,
      ctx: { logger: { warn: vi.fn() } },
    })
    adapter.recordAampConversation({ groupIds: ['group-test'] }, { messages: [] })
    expect(recordRequest).toHaveBeenCalledTimes(1)
  })

  it('creates an outbound native session when a task has no caller session', async () => {
    const create = vi.fn().mockResolvedValue({})
    const rename = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { agentPreset: 'ami', workspacePath: '/authorized/workspace' },
      ctx: {
        agentPresets: { resolve: vi.fn().mockResolvedValue({ id: 'ami' }) },
        workspaceRegistry: {
          resolveByPath: vi.fn().mockResolvedValue(undefined),
          create: vi.fn().mockResolvedValue({ id: 'workspace-test' }),
        },
        sessionController: { create },
        sessionTitle: { rename },
      },
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session: { id: 'session-test' } } }),
    })
    const sessionFactory = adapter as unknown as { createSessionForPeer(title: string): Promise<string> }
    const sessionId = await sessionFactory.createSessionForPeer('Outbound task')
    expect(create).toHaveBeenCalledWith({ sessionId, workspaceId: 'workspace-test', agentPreset: 'ami' })
    expect(rename).toHaveBeenCalledWith({ id: 'session-test' }, 'Outbound task')
  })

  it('includes the task id needed by the reply tool in incoming context', async () => {
    const followup = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      config: { groupPolicy: 'optional', groupDirectoryUrl: 'http://groups.example.test', permissionPreset: 'workspace-write' },
      ctx: {
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
      },
      deliveries: () => ({ get: () => undefined, put: vi.fn() }),
      findThread: () => ({ taskId: 'task-test', sessionId: 'session-test' }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
      defaultWorkspacePathSync: () => '/workspace',
    })
    await adapter.processDispatch({ taskId: 'task-test', messageId: 'message-test', from: 'alice@example.test', to: 'bob@example.test', intent: 'task.dispatch', title: 'Test', bodyText: 'Hello' })
    expect(followup.mock.calls[0][0].content[0].text).toContain('任务 ID：task-test')
    expect(followup.mock.calls[0][0].content[0].text).toContain('收件地址：bob@example.test')
  })

  it('downloads inbound attachments before handing the task to the native dsh session', async () => {
    const followup = vi.fn()
    const records = new Map<string, any>()
    vi.stubEnv('DSH_HOME', await mkdtemp(join(tmpdir(), 'ami2-dsh-home-')))
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      config: { email: 'bob@example.test', agentPreset: 'ami', workspacePath: '/workspace', maxAttachmentBytes: 1024 },
      domain: undefined,
      ctx: {
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
        logger: { warn: vi.fn() },
      },
      deliveries: () => ({
        get: () => undefined,
        put: vi.fn(async (key: string, value: unknown) => { records.set(key, value) }),
      }),
      findThread: () => ({ sessionId: 'session-test', peer: 'alice@example.test', title: 'Files' }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
      requireClient: () => ({ downloadBlob: vi.fn().mockResolvedValue(Buffer.from('file content')) }),
    })
    await (adapter as { processDispatch(task: Record<string, unknown>): Promise<void> }).processDispatch({
      protocolVersion: '1.1',
      taskId: 'task-files',
      messageId: 'message-files',
      from: 'alice@example.test',
      to: 'bob@example.test',
      intent: 'task.dispatch',
      title: 'Files',
      subject: 'Files',
      bodyText: 'Read the file',
      attachments: [{ filename: 'report.txt', contentType: 'text/plain', size: 12, blobId: 'blob-report' }],
    })
    expect(followup.mock.calls[0][0].content[0].text).toContain('report.txt')
    expect(followup.mock.calls[0][0].content[0].text).toContain('ami-aamp/attachments/task-files/report.txt')
    expect(records.get('message-files')).toMatchObject({ attachments: [{ filename: 'report.txt', localPath: expect.stringContaining('task-files/report.txt') }] })
    vi.unstubAllEnvs()
  })

  it('calculates binary and base64 attachment sizes', () => {
    expect(attachmentSize([
      { filename: 'text.txt', contentType: 'text/plain', content: Buffer.from('hello') },
      { filename: 'data.bin', contentType: 'application/octet-stream', content: Buffer.from('world').toString('base64') },
    ])).toBe(10)
  })

  it('reads local files and downloads received blobs into the dsh attachment directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ami2-attachments-'))
    const source = join(root, 'source.txt')
    await writeFile(source, 'hello attachment')
    vi.stubEnv('DSH_HOME', root)
    try {
      const local = await readLocalAttachments([source], 1024)
      expect(local).toHaveLength(1)
      expect(local[0]).toMatchObject({ filename: 'source.txt', contentType: 'text/plain', localPath: source, size: 16 })
      const downloaded = await downloadReceivedAttachments({
        downloadBlob: vi.fn().mockResolvedValue(Buffer.from('received attachment')),
      }, [{ filename: '../received.txt', contentType: 'text/plain', size: 19, blobId: 'blob-1' }], 'task-1', 1024)
      expect(downloaded[0]).toMatchObject({ filename: '../received.txt', localPath: join(root, 'ami-aamp', 'attachments', 'task-1', 'received.txt'), size: 19 })
      await expect(readStoredAttachments(downloaded, 1024)).resolves.toMatchObject([{ filename: '../received.txt', contentType: 'text/plain', size: 19 }])
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('keeps delivery and thread records schema-valid', () => {
    expect(deliverySchema.parse({
      messageId: 'message-1',
      taskId: 'task-1',
      intent: 'task.dispatch',
      status: 'delivered',
      sessionId: 'session-1',
      from: 'alice@example.test',
      to: 'bob@example.test',
      receivedAt: '2026-10-10T00:00:00.000Z',
      updatedAt: '2026-10-10T00:00:01.000Z',
    }).taskId).toBe('task-1')
    expect(() => threadSchema.parse({
      taskId: 'task-1',
      sessionId: 'session-1',
      peer: 'bob@example.test',
      title: 'Progress',
      lastMessageAt: '2026-10-10T00:00:00.000Z',
      unexpected: true,
    })).toThrow()
  })

  it('publishes the Ami preset identity and safety framing', () => {
    expect(amiPresetId).toBe('ami')
    expect(amiPersonaPrefix).toContain('AAMP')
    expect(amiPersonaSuffix).toContain('{{cwd}}')
  })

  it('normalizes subjects for stable channel keys without merging different topics', () => {
    expect(normalizeSubject('  Re: Fwd: 进度   汇报  ')).toBe('进度 汇报')
    expect(channelKeyFor('Alice@Example.test', 'Re: 进度 汇报'))
      .toBe(channelKeyFor('alice@example.test', '进度   汇报'))
    expect(channelKeyFor('alice@example.test', '进度汇报'))
      .not.toBe(channelKeyFor('alice@example.test', '发布说明'))
  })

  it('normalizes daily report defaults and validates configurable time zones', () => {
    expect(normalizeDailyReportTime(undefined)).toBe('18:00:00')
    expect(normalizeDailyReportTime('8:05')).toBe('08:05:00')
    expect(normalizeDailyReportTime('25:00', '09:00:00')).toBe('09:00:00')
    expect(normalizeTimeZone('Asia/Shanghai')).toBe('Asia/Shanghai')
    expect(normalizeTimeZone('not/a-zone')).toBe('Asia/Shanghai')
  })

  it('keeps the host clock, retries, and lock consistent for scheduled tasks', async () => {
    const reconciled = reconcileScheduleClock({
      nextRunAt: '2026-10-27T04:10:00.000Z',
      lastStatus: 'completed',
      lastRunAt: '2026-10-27T04:10:18.827Z',
      updatedAt: '2026-10-27T04:10:18.827Z',
      lastDeliveryMessageId: undefined,
      unfinishedDeliveryMessageId: undefined,
    }, {
      scheduledAt: '2026-10-28T04:10:00.000Z',
      lastDelivery: { scheduledAt: '2026-10-27T04:10:00.000Z', deliveredAt: '2026-10-27T04:10:00.068Z', messageId: 'message-1' },
    }, '2026-10-27T05:00:00.000Z')
    expect(reconciled.nextRunAt).toBe('2026-10-28T04:10:00.000Z')
    expect(reconciled.lastDeliveryMessageId).toBe('message-1')
    expect(reconciled.unfinishedDeliveryMessageId).toBeUndefined()
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'completed', lastRunId: 'scheduled-1:2026-10-27', lastRunDate: '2026-10-27',
      updatedAt: '2026-10-27T04:10:18.827Z', currentDate: '2026-10-27', intervalDays: 1, nowMs: Date.parse('2026-10-27T05:00:00.000Z'),
    }).due).toBe(false)
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'failed', lastRunId: 'scheduled-1:2026-10-27', failureCount: 1,
      nextRetryAt: '2026-10-27T04:11:00.000Z', updatedAt: '2026-10-27T04:10:18.827Z', currentDate: '2026-10-27', intervalDays: 1,
      nowMs: Date.parse('2026-10-27T04:12:00.000Z'),
    })).toMatchObject({ due: true, reason: 'retry', runId: 'scheduled-1:2026-10-27#retry-2' })
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'completed', lastRunId: 'scheduled-1:2026-10-27', lastRunDate: '2026-10-27',
      lastRunAt: '2026-10-27T04:10:00.000Z',
      updatedAt: '2026-10-27T04:10:18.827Z', currentDate: '2026-10-28', intervalDays: 1, nowMs: Date.parse('2026-10-28T04:10:00.000Z'),
    })).toMatchObject({ due: true, reason: 'calendar', runId: 'scheduled-1:2026-10-28' })
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'completed', lastRunId: 'scheduled-1:2026-10-28', lastRunDate: '2026-10-28',
      lastRunAt: '2026-10-28T04:10:00.000Z',
      updatedAt: '2026-10-28T04:10:00.000Z', currentDate: '2026-10-29', intervalDays: 1, nowMs: Date.parse('2026-10-29T04:10:00.000Z'),
    })).toMatchObject({ due: true, reason: 'calendar', runId: 'scheduled-1:2026-10-29' })
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'never', lastRunAt: '2026-10-27T04:10:00.000Z',
      updatedAt: '2026-10-27T04:10:00.000Z', currentDate: '2026-10-27', intervalDays: 1, nowMs: Date.parse('2026-10-27T04:10:30.000Z'),
    })).toMatchObject({ due: false, reason: 'duplicate' })
    expect(decideScheduledTaskGate({
      taskId: 'scheduled-1', enabled: true, lastStatus: 'never', lastRunAt: '2026-10-29T04:10:00.000Z',
      updatedAt: '2026-10-29T04:10:00.000Z', currentDate: '2026-10-28', intervalDays: 1, nowMs: Date.parse('2026-10-28T04:10:00.000Z'),
    })).toMatchObject({ due: false, reason: 'duplicate' })
    const directory = await mkdtemp(join(tmpdir(), 'aamp-schedule-lock-'))
    const lockPath = join(directory, 'lock')
    let current = 0
    let max = 0
    await Promise.all([0, 1, 2].map(() => withExclusiveLock(lockPath, async () => {
      current += 1
      max = Math.max(max, current)
      await new Promise(resolve => setTimeout(resolve, 15))
      current -= 1
    })))
    expect(max).toBe(1)
    await writeFile(lockPath, JSON.stringify({ pid: 2_147_483_646, at: new Date().toISOString() }))
    await expect(withExclusiveLock(lockPath, async () => 'replaced')).resolves.toBe('replaced')
  })

  it('pauses a disabled schedule without deleting its host row or history', async () => {
    const scheduledTasks = new Map<string, any>()
    const task = {
      taskId: 'scheduled-1', title: 'Ping', prompt: 'send', time: '12:10', intervalDays: 1, timeZone: 'Asia/Shanghai',
      enabled: false, scheduleId: 'schedule-99490eae', sessionId: 'session-1', workspacePath: '/workspace',
      lastStatus: 'completed', lastRunAt: '2026-10-27T04:10:18.827Z', lastRunDate: '2026-10-27',
      nextRunAt: '2026-10-27T04:10:00.000Z', createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T04:10:18.827Z',
    }
    scheduledTasks.set(task.taskId, task)
    const hostTasks = new Map<string, any>([[
      'schedule-99490eae',
      { sessionId: 'session-1', status: 'active', lastDelivery: { scheduledAt: '2026-10-27T04:10:00.000Z', deliveredAt: '2026-10-27T04:10:00.068Z', messageId: 'message-1' }, deliveryHistory: { records: [{ messageId: 'message-1', scheduledAt: '2026-10-27T04:10:00.000Z' }] } },
    ]])
    const schedule = {
      catalog: vi.fn(async () => [{
        id: 'schedule-99490eae', sessionId: 'session-1', status: hostTasks.get('schedule-99490eae').status, kind: 'daily', title: 'Ping', prompt: 'send',
        scheduledAt: '2026-10-28T04:10:00.000Z', lastDelivery: hostTasks.get('schedule-99490eae').lastDelivery,
      }]),
      delete: vi.fn(),
      create: vi.fn(),
      update: vi.fn(async () => ({ updated: false })),
      runtime: { requestDrive: vi.fn() },
    }
    const table = (name: string) => ({
      get: (key: string) => scheduledTasks.get(key),
      entries: () => scheduledTasks.entries(),
      put: vi.fn(async (key: string, value: any) => { scheduledTasks.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { scheduledTasks.set(key, update(scheduledTasks.get(key))) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      domain: { table },
      config: { agentPreset: 'ami' },
      scheduledTaskChain: Promise.resolve(),
      scheduledTaskLockPath: join(tmpdir(), `aamp-schedule-test-${Date.now()}-disable.lock`),
      ctx: {
        get: (name: string) => name === 'schedule' ? schedule : undefined,
        storageDomain: { get: () => ({ table: () => ({ get: (id: string) => hostTasks.get(id), put: async (id: string, value: any) => { hostTasks.set(id, value) } }) }) },
        logger: { warn: vi.fn() },
      },
      ownerEmail: () => 'sender@example.test',
      defaultWorkspacePathSync: () => '/workspace',
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session: {} } }),
      applyInboundPermissions: vi.fn(),
    })
    await (adapter as { ensureScheduledTasks(): Promise<void> }).ensureScheduledTasks()
    expect(schedule.delete).not.toHaveBeenCalled()
    expect(schedule.create).not.toHaveBeenCalled()
    expect(hostTasks.get('schedule-99490eae').status).toBe('inactive')
    expect(hostTasks.get('schedule-99490eae').deliveryHistory.records).toHaveLength(1)
    expect(scheduledTasks.get('scheduled-1').scheduleId).toBe('schedule-99490eae')
    scheduledTasks.get('scheduled-1').enabled = true
    await (adapter as { ensureScheduledTasks(): Promise<void> }).ensureScheduledTasks()
    expect(schedule.delete).not.toHaveBeenCalled()
    expect(schedule.create).not.toHaveBeenCalled()
    expect(hostTasks.get('schedule-99490eae').status).toBe('active')
    await (adapter as { onScheduleChanged(): Promise<void> }).onScheduleChanged()
    expect(scheduledTasks.get('scheduled-1').nextRunAt).toBe('2026-10-28T04:10:00.000Z')
    expect(scheduledTasks.get('scheduled-1').lastDeliveryMessageId).toBe('message-1')
    scheduledTasks.get('scheduled-1').lastRunId = 'scheduled-1:2026-10-27'
    scheduledTasks.get('scheduled-1').lastStatus = 'running'
    await (adapter as { completeScheduledTask(taskId: string, runId: string, status: 'completed' | 'failed', summary?: string, error?: string): Promise<void> }).completeScheduledTask('scheduled-1', 'scheduled-1:2026-10-27', 'failed', undefined, 'smtp down')
    expect(scheduledTasks.get('scheduled-1')).toMatchObject({ lastStatus: 'failed', lastError: 'smtp down', nextRunAt: '2026-10-28T04:10:00.000Z' })
    expect(scheduledTasks.get('scheduled-1').nextRetryAt).toEqual(expect.any(String))
    expect(schedule.delete).not.toHaveBeenCalled()
    // The failure above is recorded against 2026-10-27. Pin the ledger to the
    // current Shanghai day so the backoff assertion does not become a calendar run after midnight.
    const today = scheduleLocalDate(new Date(), 'Asia/Shanghai')
    scheduledTasks.get('scheduled-1').lastRunId = scheduledTaskRunId('scheduled-1', today)
    scheduledTasks.get('scheduled-1').lastRunDate = today
    const duplicate = await (adapter as { scheduledTaskGate(taskId: string): Promise<{ due: boolean; reason: string }> }).scheduledTaskGate('scheduled-1')
    expect(duplicate.due).toBe(false)
    expect(duplicate.reason).toBe('waiting')
  })

  it('creates a host 0.2.2 daily schedule with kind timing and pauses it through edit', async () => {
    const scheduledTasks = new Map<string, any>()
    const task = {
      taskId: 'scheduled-1', title: '现状同步', prompt: 'report', time: '09:00', intervalDays: 1, timeZone: 'Asia/Shanghai',
      enabled: true, sessionId: 'session-1', workspacePath: '/workspace', lastStatus: 'never',
      createdAt: '2026-11-26T00:00:00.000Z', updatedAt: '2026-11-26T00:00:00.000Z',
    }
    scheduledTasks.set(task.taskId, task)
    const tasks: any[] = []
    const schedule = {
      catalog: vi.fn(async () => tasks.map(item => ({ ...item }))),
      create: vi.fn(async (request: any) => {
        const record = {
          id: 'schedule-new', status: 'active', kind: 'daily', title: request.title, prompt: request.prompt,
          time: '09:00:00.000', timeZone: request.timing.daily.time_zone, scheduledAt: '2026-11-27T01:00:00.000Z',
          updatedAt: '2026-11-26T09:00:00.000Z', target: request.target,
        }
        tasks.push(record)
        return record
      }),
      edit: vi.fn(async (request: any) => {
        const record = tasks.find(item => item.id === request.id)
        if (record === undefined) return { id: request.id, code: 'schedule_not_found' }
        if (request.patch?.active === false) record.status = 'paused'
        if (request.patch?.active === true) record.status = 'active'
        if (request.patch?.title !== undefined) record.title = request.patch.title
        if (request.patch?.prompt !== undefined) record.prompt = request.patch.prompt
        return record
      }),
    }
    const table = () => ({
      get: (key: string) => scheduledTasks.get(key),
      entries: () => scheduledTasks.entries(),
      put: vi.fn(async (key: string, value: any) => { scheduledTasks.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { scheduledTasks.set(key, update(scheduledTasks.get(key))) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      domain: { table },
      config: { agentPreset: 'ami' },
      scheduledTaskChain: Promise.resolve(),
      scheduledTaskLockPath: join(tmpdir(), `aamp-schedule-test-${Date.now()}-timing.lock`),
      ctx: {
        get: (name: string) => name === 'schedule' ? schedule : undefined,
        logger: { warn: vi.fn() },
      },
      ownerEmail: () => 'sender@example.test',
      defaultWorkspacePathSync: () => '/workspace',
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session: {} } }),
      applyInboundPermissions: vi.fn(),
    })
    const ensure = () => (adapter as { ensureScheduledTasks(): Promise<void> }).ensureScheduledTasks()
    await ensure()
    await ensure()
    expect(schedule.create).toHaveBeenCalledTimes(1)
    expect(schedule.create.mock.calls[0]).toEqual([expect.objectContaining({
      title: '现状同步',
      timing: { kind: 'daily', daily: { time: '09:00:00', time_zone: 'Asia/Shanghai' } },
      target: { kind: 'session', sessionId: 'session-1' },
    })])
    expect(schedule.create.mock.calls[0][0].prompt).toContain('任务 ID：scheduled-1')
    expect(schedule.edit).not.toHaveBeenCalled()
    expect(scheduledTasks.get('scheduled-1').scheduleId).toBe('schedule-new')
    scheduledTasks.get('scheduled-1').title = '现状同步改'
    await ensure()
    expect(schedule.edit).toHaveBeenCalledWith(expect.objectContaining({
      id: 'schedule-new',
      action: 'update',
      patch: expect.objectContaining({
        title: '现状同步改',
        timing: { kind: 'daily', daily: { time: '09:00:00', time_zone: 'Asia/Shanghai' } },
      }),
    }))
    scheduledTasks.get('scheduled-1').enabled = false
    await ensure()
    expect(schedule.edit).toHaveBeenLastCalledWith({ id: 'schedule-new', action: 'update', patch: { active: false } })
    expect(schedule.create).toHaveBeenCalledTimes(1)
    expect(normalizeHostSchedule({
      id: 'schedule-new', kind: 'daily', title: '现状同步', prompt: 'report', status: 'paused',
      time: '09:00:00.000', timeZone: 'Asia/Shanghai', target: { kind: 'session', sessionId: 'session-1' },
    })).toMatchObject({ sessionId: 'session-1', status: 'inactive', timeZone: 'Asia/Shanghai' })
  })

  it('uses local calendar days for scheduled-task intervals', () => {
    expect(scheduleLocalDate('2026-10-26T16:30:00.000Z', 'Asia/Shanghai')).toBe('2026-10-27')
    expect(calendarDayDistance('2026-10-26', '2026-10-28')).toBe(2)
    expect(scheduledTaskRunId('task-1', '2026-10-28')).toBe('task-1:2026-10-28')
    expect(scheduledTaskDue({ lastRunDate: '2026-10-27', currentDate: '2026-10-28', intervalDays: 2 })).toBe(false)
    expect(scheduledTaskDue({ lastRunDate: '2026-10-27', currentDate: '2026-10-29', intervalDays: 2 })).toBe(true)
  })

  it('recognizes an unchanged daily report schedule for idempotent registration', () => {
    const request = { title: '每日工作汇报', prompt: 'collect', daily: { time: '18:00:00', time_zone: 'Asia/Shanghai' } }
    expect(sameDailyReportSchedule({ id: 'schedule-1', sessionId: 'session-1', status: 'active', kind: 'daily', title: '每日工作汇报', prompt: 'collect', time: '18:00:00.000', timeZone: 'Asia/Shanghai' }, request)).toBe(true)
    expect(sameDailyReportSchedule({ id: 'schedule-1', sessionId: 'session-1', status: 'active', kind: 'daily', title: '每日工作汇报', prompt: 'changed', time: '18:00:00.000', timeZone: 'Asia/Shanghai' }, request)).toBe(false)
  })

  it('migrates the legacy daily report into one scheduled task and reuses it on repeated activation', async () => {
    const preferences = new Map<string, any>([['default', {
      dailyReportScheduleId: 'schedule-report',
      dailyReportSessionId: 'report-session',
      dailyReportWorkspacePath: '/workspace',
    }]])
    const scheduledTasks = new Map<string, any>()
    const tasks: any[] = [{
      id: 'schedule-report',
      sessionId: 'report-session',
      status: 'active',
      kind: 'daily',
      title: '每日工作汇报',
      prompt: 'collect',
      time: '18:00:00.000',
      timeZone: 'Asia/Shanghai',
    }]
    const schedule = {
      catalog: vi.fn(async () => tasks),
      create: vi.fn(async (sessionId: string, request: any) => {
        const record = { id: `schedule-${tasks.length}`, sessionId, status: 'active', kind: 'daily', title: request.title, prompt: request.prompt, time: '18:00:00.000', timeZone: 'Asia/Shanghai' }
        tasks.push(record)
        return { id: record.id }
      }),
      delete: vi.fn(),
      update: vi.fn(async (request: any) => {
        const record = tasks.find(item => item.id === request.id)
        if (record !== undefined) Object.assign(record, { title: request.title, prompt: request.prompt, time: `${request.change.daily.time}.000`, timeZone: request.change.daily.time_zone })
        return { updated: true }
      }),
    }
    const table = (name: string) => name === 'preferences'
      ? {
          get: (key: string) => preferences.get(key),
          put: vi.fn(async (key: string, value: any) => { preferences.set(key, value) }),
        }
      : {
          get: (key: string) => scheduledTasks.get(key),
          entries: () => scheduledTasks.entries(),
          put: vi.fn(async (key: string, value: any) => { scheduledTasks.set(key, value) }),
          update: vi.fn(async (key: string, update: (value: any) => any) => {
            const current = scheduledTasks.get(key)
            if (current !== undefined) scheduledTasks.set(key, update(current))
          }),
          delete: vi.fn(async (key: string) => { scheduledTasks.delete(key) }),
        }
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      domain: { table },
      config: { dailyReportEnabled: true, dailyReportTime: '18:00:00', dailyReportTimeZone: 'Asia/Shanghai', dailyReportTitle: '每日工作汇报', agentPreset: 'ami' },
      ctx: { get: (name: string) => name === 'schedule' ? schedule : undefined },
      defaultWorkspacePathSync: () => '/workspace',
      resolveAgent: vi.fn().mockResolvedValue({ agent: { session: {} } }),
      applyInboundPermissions: vi.fn(),
    })
    const ensure = (adapter as { ensureDailyReportSchedule(): Promise<void> }).ensureDailyReportSchedule.bind(adapter)
    await ensure()
    await ensure()
    expect(schedule.create).not.toHaveBeenCalled()
    expect(schedule.update).toHaveBeenCalledTimes(1)
    expect(scheduledTasks.get('local-progress-report')).toMatchObject({
      taskId: 'local-progress-report',
      scheduleId: 'schedule-report',
      sessionId: 'report-session',
      workspacePath: '/workspace',
      enabled: true,
      intervalDays: 1,
    })
    expect([...scheduledTasks.keys()]).toEqual(['local-progress-report'])
    expect(preferences.get('default')).toMatchObject({ dailyReportScheduleId: 'schedule-report' })
  })

  it('does not create scheduled tasks when no legacy task is configured', async () => {
    const records = new Map<string, any>()
    const table = (name: string) => name === 'preferences'
      ? { get: () => undefined }
      : {
          get: (key: string) => records.get(key),
          entries: () => records.entries(),
          put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
        }
    const createAdapter = (email: string) => {
      const adapter = Object.create(DshAampAdapter.prototype)
      Object.assign(adapter, {
        domain: { table },
        config: { email },
        ctx: { get: () => undefined },
      })
      return adapter as { ensureScheduledTasks(): Promise<void> }
    }
    await createAdapter('bob@example.test').ensureScheduledTasks()
    expect(records.size).toBe(0)
    await createAdapter('alice@example.test').ensureScheduledTasks()
    expect(records.size).toBe(0)
  })

  it('keeps the default workspace preference at the profile level', () => {
    const preferences = new Map<string, any>([
      ['default', { workspacePath: '/workspaces/shared-profile' }],
    ])
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { email: 'bob@example.test', groupPolicy: 'optional', groupDirectoryUrl: 'http://groups.example.test' },
      domain: { table: (name: string) => name === 'preferences' ? { get: (key: string) => preferences.get(key) } : { entries: () => [] } },
    })
    expect((adapter as { defaultWorkspacePathSync(): string | undefined }).defaultWorkspacePathSync()).toBe('/workspaces/shared-profile')
    adapter.config.email = 'alice@example.test'
    expect((adapter as { defaultWorkspacePathSync(): string | undefined }).defaultWorkspacePathSync()).toBe('/workspaces/shared-profile')
  })

  it('builds daily report context from only the requested local date', async () => {
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      defaultWorkspacePathSync: () => '/workspace',
      ownerEmail: () => 'me@example.test',
      listTasks: vi.fn().mockResolvedValue([{
        taskId: 'task-1',
        channelId: 'channel-1',
        title: 'Progress',
        peer: 'peer@example.test',
        direction: 'outbound',
        status: 'completed',
        lastMessageAt: '2026-10-22T09:00:00.000Z',
        messages: [
          { messageId: 'today', mailbox: 'outbox', direction: 'outbound', from: 'me@example.test', to: 'peer@example.test', status: 'delivered', timestamp: '2026-10-22T09:00:00.000Z', bodyText: 'today work' },
          { messageId: 'yesterday', mailbox: 'outbox', direction: 'outbound', from: 'me@example.test', to: 'peer@example.test', status: 'delivered', timestamp: '2026-10-21T09:00:00.000Z', bodyText: 'old work' },
        ],
      }]),
    })
    const context = await (adapter as { dailyReportContext(date?: string, timeZone?: string): Promise<Record<string, any>> }).dailyReportContext('2026-10-22', 'Asia/Shanghai')
    expect(context.taskCount).toBe(1)
    expect(context.tasks[0].messages).toHaveLength(1)
    expect(context.tasks[0].messages[0].body).toBe('today work')
  })

  it('reuses a channel and session for the same peer and subject', async () => {
    const channels = new Map<string, any>()
    const threads = new Map<string, any>()
    const createSessionForPeer = vi.fn()
      .mockResolvedValueOnce('session-progress')
      .mockResolvedValueOnce('session-release')
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { email: 'bob@example.test', groupPolicy: 'optional', groupDirectoryUrl: 'http://groups.example.test' },
      domain: { table: (name: string) => name === 'channels' ? table(channels) : table(threads) },
      createSessionForPeer,
    })
    const first = await adapter.ensureChannel({ peer: 'alice@example.test', title: 'Progress', workspacePath: '/workspace' })
    const repeated = await adapter.ensureChannel({ peer: 'alice@example.test', title: ' Re: progress ', workspacePath: '/other-workspace' })
    const different = await adapter.ensureChannel({ peer: 'alice@example.test', title: 'Release', workspacePath: '/workspace' })
    expect(repeated.channelId).toBe(first.channelId)
    expect(repeated.sessionId).toBe(first.sessionId)
    expect(repeated.workspacePath).toBe('/workspace')
    expect(different.channelId).not.toBe(first.channelId)
    expect(createSessionForPeer).toHaveBeenCalledTimes(2)
  })

  it('creates one session when concurrent sends first open the same channel', async () => {
    const channels = new Map<string, any>()
    const threads = new Map<string, any>()
    let releaseSession: (() => void) | undefined
    const sessionStarted = new Promise<void>(resolve => { releaseSession = resolve })
    const createSessionForPeer = vi.fn(async () => {
      await sessionStarted
      return 'session-progress'
    })
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      domain: { table: (name: string) => name === 'channels' ? table(channels) : table(threads) },
      createSessionForPeer,
    })

    const first = adapter.ensureChannel({ peer: 'alice@example.test', title: 'Progress', workspacePath: '/workspace' })
    await Promise.resolve()
    const second = adapter.ensureChannel({ peer: 'alice@example.test', title: 'Re: progress', workspacePath: '/workspace' })
    await Promise.resolve()
    expect(createSessionForPeer).toHaveBeenCalledTimes(1)
    releaseSession?.()
    const [firstChannel, secondChannel] = await Promise.all([first, second])
    expect(firstChannel.sessionId).toBe('session-progress')
    expect(secondChannel.sessionId).toBe('session-progress')
    expect(createSessionForPeer).toHaveBeenCalledTimes(1)
  })

  it('creates a dedicated session for a new topic instead of reusing the caller session', async () => {
    const channels = new Map<string, any>()
    const threads = new Map<string, any>()
    const deliveries = new Map<string, any>()
    let sequence = 0
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    })
    const createSessionForPeer = vi.fn()
      .mockResolvedValueOnce('session-progress')
      .mockResolvedValueOnce('session-release')
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      stopping: false,
      config: { email: 'sender@example.test', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      client: { sendTask: vi.fn(async () => { sequence += 1; return { taskId: `task-${sequence}`, messageId: `message-${sequence}` } }) },
      ctx: { sessions: { get: () => ({ header: { cwd: '/workspace' } }) } },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      createSessionForPeer,
      channels: () => table(channels),
      threads: () => table(threads),
      deliveries: () => table(deliveries),
      requireClient: () => adapter.client,
      requireConfiguredEmail: () => 'sender@example.test',
    })
    await adapter.sendTask({ to: 'peer@example.test', title: 'Progress', bodyText: 'one' }, 'caller-session')
    await adapter.sendTask({ to: 'peer@example.test', title: 'Re: progress', bodyText: 'two' }, 'caller-session')
    await adapter.sendTask({ to: 'peer@example.test', title: 'Release', bodyText: 'three' }, 'caller-session')
    expect(createSessionForPeer).toHaveBeenCalledTimes(2)
    expect(threads.get('task-1')).toMatchObject({ sessionId: 'session-progress' })
    expect(threads.get('task-2')).toMatchObject({ sessionId: 'session-progress' })
    expect(threads.get('task-3')).toMatchObject({ sessionId: 'session-release' })
  })

  it('sends attachments with tasks and replies and persists their local metadata', async () => {
    const deliveries = new Map<string, any>()
    const threads = new Map<string, any>()
    const channels = new Map<string, any>()
    const attachment = {
      filename: 'report.txt',
      contentType: 'text/plain',
      content: Buffer.from('report'),
      size: 6,
      localPath: '/workspace/report.txt',
    }
    const client = {
      sendTask: vi.fn().mockResolvedValue({ taskId: 'task-attachment', messageId: 'message-attachment' }),
      sendResult: vi.fn().mockResolvedValue(undefined),
    }
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
      update: vi.fn(async (key: string, update: (value: any) => any) => { records.set(key, update(records.get(key))) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      client,
      config: { email: 'sender@example.test', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      ctx: { sessions: { get: () => undefined } },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      ensureChannel: vi.fn().mockResolvedValue({ channelId: 'channel-attachment', channelKey: 'key-attachment', sessionId: 'session-attachment', lastMessageAt: '2026-10-21T00:00:00.000Z' }),
      deliveries: () => table(deliveries),
      threads: () => table(threads),
      channels: () => table(channels),
      requireClient: () => client,
      requireConfiguredEmail: () => 'sender@example.test',
    })

    await adapter.sendTask({ to: 'peer@example.test', title: 'Files', bodyText: 'Review this', attachments: [attachment] })
    expect(client.sendTask).toHaveBeenCalledWith(expect.objectContaining({ attachments: [attachment] }))
    expect(deliveries.get('message-attachment')).toMatchObject({
      attachments: [{ filename: 'report.txt', localPath: '/workspace/report.txt', size: 6 }],
    })

    await adapter.sendReply('task-attachment', 'Reviewed', 'agent', [attachment])
    expect(client.sendResult).toHaveBeenCalledWith(expect.objectContaining({ attachments: [attachment] }))
    const resultDelivery = [...deliveries.values()].find(record => record.intent === 'task.result')
    expect(resultDelivery).toMatchObject({
      taskId: 'task-attachment',
      intent: 'task.result',
      attachments: [{ filename: 'report.txt', localPath: '/workspace/report.txt', size: 6 }],
    })
  })

  it('keeps attachments when retrying and re-dispatching a stored task', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ami2-retry-'))
    const source = join(root, 'report.txt')
    await writeFile(source, 'retry attachment')
    const storedAttachment = { filename: 'report.txt', contentType: 'text/plain', size: 16, localPath: source }
    const outbound = new Map<string, any>([['message-retry', {
      messageId: 'message-retry', taskId: 'task-retry', intent: 'task.dispatch', from: 'sender@example.test', to: 'peer@example.test',
      title: 'Retry files', bodyText: 'Retry this', attachments: [storedAttachment],
    }]])
    const outboundAdapter = Object.create(DshAampAdapter.prototype)
    const resent = vi.fn().mockResolvedValue({ taskId: 'task-retry', messageId: 'message-retry-2' })
    Object.assign(outboundAdapter, {
      startPromise: Promise.resolve(),
      config: { email: 'sender@example.test', maxAttachmentBytes: 1024 },
      requireConfiguredEmail: () => 'sender@example.test',
      deliveries: () => ({ entries: () => outbound.entries() }),
      threads: () => ({ get: () => ({ sessionId: 'session-retry' }) }),
      sendTask: resent,
    })
    await outboundAdapter.retryTask('task-retry')
    expect(resent).toHaveBeenCalledWith(expect.objectContaining({
      attachments: [{ filename: 'report.txt', contentType: 'text/plain', size: 16, localPath: source, content: expect.any(Buffer) }],
    }), 'session-retry')

    const inbound = new Map<string, any>([['message-redispatch', {
      messageId: 'message-redispatch', taskId: 'task-redispatch', intent: 'task.dispatch', from: 'peer@example.test', to: 'sender@example.test',
      status: 'failed', title: 'Redispatch files', bodyText: 'Process again', attachments: [storedAttachment],
    }]])
    const dispatchInbound = vi.fn().mockResolvedValue(undefined)
    const inboundAdapter = Object.create(DshAampAdapter.prototype)
    Object.assign(inboundAdapter, {
      contactPermission: () => 'execute',
      startPromise: Promise.resolve(),
      config: { email: 'sender@example.test' },
      requireConfiguredEmail: () => 'sender@example.test',
      deliveries: () => ({ entries: () => inbound.entries() }),
      dispatchInbound,
    })
    await inboundAdapter.redispatchTask('task-redispatch')
    expect(dispatchInbound).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'task-redispatch' }), [storedAttachment])
  })

  it('rejects oversized attachments and body parts before calling the transport', async () => {
    const sendTask = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      client: { sendTask },
      config: { email: 'sender@example.test', maxAttachmentBytes: 4, workspacePath: '/workspace' },
      ctx: { sessions: { get: () => undefined } },
      requireClient: () => ({ sendTask }),
      requireConfiguredEmail: () => 'sender@example.test',
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      ensureChannel: vi.fn(),
      deliveries: vi.fn(),
      threads: vi.fn(),
      channels: vi.fn(),
    })
    await expect(adapter.sendTask({
      to: 'peer@example.test', title: 'Too large', bodyText: 'small',
      attachments: [{ filename: 'large.bin', contentType: 'application/octet-stream', content: Buffer.alloc(5), size: 5 }],
    })).rejects.toThrow('AAMP attachments exceed 4 bytes')
    expect(sendTask).not.toHaveBeenCalled()

    Object.assign(adapter.config, { maxAttachmentBytes: 1024 })
    await expect(adapter.sendTask({
      to: 'peer@example.test', title: 'Split with file', bodyText: 'x'.repeat(AAMP_MAX_SINGLE_BODY_BYTES + 1),
      attachments: [{ filename: 'small.txt', contentType: 'text/plain', content: Buffer.from('x'), size: 1 }],
    })).rejects.toThrow('message was not sent')
    expect(sendTask).not.toHaveBeenCalled()
  })

  it('groups legacy same-subject tasks by the fallback channel and sorts them by message time', async () => {
    const deliveries = new Map<string, any>([
      ['message-1', { messageId: 'message-1', taskId: 'task-1', intent: 'task.dispatch', mailbox: 'outbox', status: 'delivered', title: 'Progress', bodyText: 'first', sessionId: 'session-old-1', from: 'bob@example.test', to: 'alice@example.test', receivedAt: '2026-10-21T10:00:00.000Z', updatedAt: '2026-10-21T10:00:01.000Z' }],
      ['message-2', { messageId: 'message-2', taskId: 'task-2', intent: 'task.dispatch', mailbox: 'outbox', status: 'delivered', title: 'Re: progress', bodyText: 'second', sessionId: 'session-old-2', from: 'bob@example.test', to: 'alice@example.test', receivedAt: '2026-10-21T11:00:00.000Z', updatedAt: '2026-10-21T11:00:01.000Z' }],
      ['ack-1', { messageId: 'ack-1', taskId: 'task-1', intent: 'task.ack', mailbox: 'inbox', status: 'delivered', bodyText: '[AAMP ACK] received', sessionId: 'session-old-1', from: 'alice@example.test', to: 'bob@example.test', receivedAt: '2026-10-21T10:00:02.000Z', updatedAt: '2026-10-21T10:00:02.000Z' }],
    ])
    const threads = new Map<string, any>([
      ['task-1', { taskId: 'task-1', sessionId: 'session-old-1', peer: 'alice@example.test', title: 'Progress', lastMessageAt: '2026-10-21T10:00:00.000Z' }],
      ['task-2', { taskId: 'task-2', sessionId: 'session-old-2', peer: 'alice@example.test', title: 'Re: progress', lastMessageAt: '2026-10-21T11:00:00.000Z' }],
    ])
    const emptyChannels = new Map<string, any>()
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      config: { email: 'bob@example.test' },
      domain: { table: (name: string) => name === 'deliveries' ? table(deliveries) : name === 'threads' ? table(threads) : table(emptyChannels) },
      ctx: { agents: { get: () => undefined }, sessions: { get: () => ({}) } },
    })
    const tasks = await adapter.listTasks()
    expect(tasks.map((task: { taskId: string }) => task.taskId)).toEqual(['task-2', 'task-1'])
    expect(tasks[0]?.channelId).toBe(tasks[1]?.channelId)
    expect(tasks.flatMap((task: { messages: Array<{ intent: string }> }) => task.messages).some((message: { intent: string }) => message.intent === 'task.ack')).toBe(false)
  })

  it('persists editable mailbox settings through the active dsh profile', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    const fallbackUpdate = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      updateRuntimeConfig(changes: Record<string, unknown>): Promise<void>
    }
    Object.assign(adapter, {
      activationQueue: Promise.resolve(),
      scheduleActivation: vi.fn().mockResolvedValue(undefined),
      ctx: { get: (name: string) => name === 'settings' ? { update } : undefined, fiber: { update: fallbackUpdate } },
      runtimeConfigSnapshot: () => ({ email: '' }),
    })
    await adapter.updateRuntimeConfig({ email: 'user@example.test', sendApprovalMode: 'all' })
    expect(update).toHaveBeenCalledWith('ami-dsh-aamp-adapter', { email: 'user@example.test', sendApprovalMode: 'all' })
    expect(fallbackUpdate).not.toHaveBeenCalled()
  })

  it('does not reconnect the mailbox for live-only settings', () => {
    expect(volatileConfigRequiresActivation([['agentInitiativeLevel']])).toBe(false)
    expect(volatileConfigRequiresActivation([['sendApprovalMode']])).toBe(false)
    expect(volatileConfigRequiresActivation([['inboundPermissionMode']])).toBe(false)
    expect(volatileConfigRequiresActivation([['workspacePath']])).toBe(false)
    expect(volatileConfigRequiresActivation([['smtpHost']])).toBe(true)
    expect(volatileConfigRequiresActivation([['agentInitiativeLevel'], ['smtpHost']])).toBe(true)
  })

  it('does not finish a settings update before the volatile adapter activation settles', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    let releaseActivation!: () => void
    const activation = new Promise<void>(resolve => { releaseActivation = resolve })
    const adapter = Object.create(DshAampAdapter.prototype) as {
      updateRuntimeConfig(changes: Record<string, unknown>): Promise<void>
      activationQueue: Promise<void>
      ctx: { get(name: string): unknown }
    }
    Object.assign(adapter, {
      activationQueue: activation,
      scheduleActivation: vi.fn(() => activation),
      ctx: { get: (name: string) => name === 'settings' ? { update } : undefined },
    })

    let settled = false
    const pending = adapter.updateRuntimeConfig({ email: 'user@example.test' }).then(() => { settled = true })
    await Promise.resolve()
    await Promise.resolve()
    expect(settled).toBe(false)

    releaseActivation()
    await pending
    expect(settled).toBe(true)
  })

  it('reuses the inbound channel session for later same-subject tasks', async () => {
    const channels = new Map<string, any>()
    const threads = new Map<string, any>()
    const deliveries = new Map<string, any>()
    const allowedSenders = new Map<string, any>([['allow-alice', { ownerEmail: 'bob@example.test', senderEmail: 'alice@example.test', createdAt: nowForTest(), updatedAt: nowForTest() }]])
    const createSessionForPeer = vi.fn().mockResolvedValue('session-inbound')
    const followup = vi.fn()
    const permissionSet = vi.fn()
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    Object.assign(adapter, {
      config: { email: 'bob@example.test', workspacePath: '/workspace' },
      domain: { table: (name: string) => name === 'channels' ? table(channels) : name === 'threads' ? table(threads) : name === 'allowed_senders' ? table(allowedSenders) : table(deliveries) },
      ctx: {
        logger: { warn: vi.fn() },
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: permissionSet },
      },
      defaultWorkspacePath: vi.fn().mockResolvedValue('/workspace'),
      createSessionForPeer,
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
    })
    const processDispatch = (adapter as { processDispatch(task: Record<string, unknown>): Promise<void> }).processDispatch.bind(adapter)
    await processDispatch({ taskId: 'inbound-1', messageId: 'message-in-1', from: 'alice@example.test', to: 'bob@example.test', intent: 'task.dispatch', title: 'Progress', subject: 'Progress', bodyText: 'first' })
    await processDispatch({ taskId: 'inbound-2', messageId: 'message-in-2', from: 'alice@example.test', to: 'bob@example.test', intent: 'task.dispatch', title: 'Re: progress', subject: 'Re: progress', bodyText: 'second', parentTaskId: 'inbound-1' })
    await processDispatch({ taskId: 'inbound-3', messageId: 'message-in-3', from: 'alice@example.test', to: 'bob@example.test', intent: 'task.dispatch', title: 'Renamed follow-up', subject: 'Renamed follow-up', bodyText: '继续原任务 inbound-1 的工作。' })
    expect(createSessionForPeer).toHaveBeenCalledTimes(1)
    expect(threads.get('inbound-1')).toMatchObject({ sessionId: 'session-inbound' })
    expect(threads.get('inbound-2')).toMatchObject({ sessionId: 'session-inbound' })
    expect(threads.get('inbound-3')).toMatchObject({ sessionId: 'session-inbound', channelId: threads.get('inbound-1').channelId })
    expect(threads.get('inbound-1').channelId).toBe(threads.get('inbound-2').channelId)
    expect(followup).toHaveBeenCalledTimes(3)
    expect(permissionSet).toHaveBeenCalledWith({}, 'workspace-write')
  })

  it('moves every task and delivery in a channel to the selected workspace session', async () => {
    const channels = new Map<string, any>([['channel-progress', {
      ownerEmail: 'bob@example.test',
      channelId: 'channel-progress',
      channelKey: 'peer:alice@example.test:subject:progress',
      peer: 'alice@example.test',
      title: 'Progress',
      sessionId: 'session-old',
      workspacePath: '/old-workspace',
      lastMessageAt: '2026-10-20T00:00:00.000Z',
    }]])
    const threads = new Map<string, any>([
      ['task-1', { taskId: 'task-1', channelId: 'channel-progress', channelKey: 'peer:alice@example.test:subject:progress', sessionId: 'session-old', peer: 'alice@example.test', title: 'Progress', workspacePath: '/old-workspace', lastMessageAt: '2026-10-20T00:00:00.000Z', ownerEmail: 'bob@example.test' }],
      ['task-2', { taskId: 'task-2', channelKey: 'peer:alice@example.test:subject:progress', sessionId: 'session-old', peer: 'alice@example.test', title: 'Re: Progress', workspacePath: '/old-workspace', lastMessageAt: '2026-10-20T00:01:00.000Z', ownerEmail: 'bob@example.test' }],
    ])
    const deliveries = new Map<string, any>([
      ['message-1', { messageId: 'message-1', taskId: 'task-1', channelId: 'channel-progress', sessionId: 'session-old', from: 'bob@example.test', to: 'alice@example.test', ownerEmail: 'bob@example.test' }],
      ['message-2', { messageId: 'message-2', taskId: 'task-2', sessionId: 'session-old', from: 'alice@example.test', to: 'bob@example.test', ownerEmail: 'bob@example.test' }],
      ['message-other', { messageId: 'message-other', taskId: 'task-other', channelId: 'channel-other', sessionId: 'session-other', from: 'bob@example.test', to: 'carol@example.test', ownerEmail: 'bob@example.test' }],
    ])
    const table = (records: Map<string, any>) => ({
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: any) => { records.set(key, value) }),
    })
    const adapter = Object.create(DshAampAdapter.prototype)
    const createSessionForPeer = vi.fn().mockResolvedValue('session-new')
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      ctx: { workspaceRegistry: { resolveByPath: vi.fn().mockResolvedValue({ path: '/new-workspace' }) } },
      createSessionForPeer,
      listWorkspaces: vi.fn().mockResolvedValue([]),
      channels: () => table(channels),
      threads: () => table(threads),
      deliveries: () => table(deliveries),
    })
    await (adapter as { setTaskWorkspace(taskId: string, path: string): Promise<unknown> }).setTaskWorkspace('task-1', '/new-workspace')
    expect(createSessionForPeer).toHaveBeenCalledWith('Progress', '/new-workspace')
    expect(channels.get('channel-progress')).toMatchObject({ sessionId: 'session-new', workspacePath: '/new-workspace' })
    expect(threads.get('task-1')).toMatchObject({ sessionId: 'session-new', workspacePath: '/new-workspace', channelId: 'channel-progress' })
    expect(threads.get('task-2')).toMatchObject({ sessionId: 'session-new', workspacePath: '/new-workspace', channelId: 'channel-progress' })
    expect(deliveries.get('message-1')).toMatchObject({ sessionId: 'session-new', workspacePath: '/new-workspace' })
    expect(deliveries.get('message-2')).toMatchObject({ sessionId: 'session-new', workspacePath: '/new-workspace', channelId: 'channel-progress' })
    expect(deliveries.get('message-other')).toMatchObject({ sessionId: 'session-other' })
  })

  it('distinguishes ENOTFOUND, ECONNRESET, and TIMEOUT', () => {
    const missing = explainConnectionFailure('Failed to get JMAP session: getaddrinfo ENOTFOUND unresolvable.example.test', { baseUrl: 'http://unresolvable.example.test:8443' })
    const reset = explainConnectionFailure('connect ECONNRESET 203.0.113.10:8443', { baseUrl: 'http://203.0.113.10:8443' })
    const timeout = explainConnectionFailure('Connect Timeout Error code=UND_ERR_CONNECT_TIMEOUT', { baseUrl: 'http://203.0.113.10:8443' })
    expect(missing).toContain('ENOTFOUND')
    expect(missing).toContain('DNS')
    expect(reset).toContain('代理')
    expect(reset).not.toContain('TIMEOUT')
    expect(timeout).toContain('TIMEOUT')
    expect(timeout).toContain('路由')
    expect(timeout).not.toContain('ECONNRESET')
    expect(explainConnectionFailure(reset)).toBe(reset)
  })

  it('rejects an unresolvable bare hostname and a Clash fake-ip before connecting', async () => {
    const bare = await preflightBaseUrl('http://unresolvable:8443', async () => {
      throw Object.assign(new Error('getaddrinfo ENOTFOUND unresolvable'), { code: 'ENOTFOUND' })
    })
    expect(bare).toContain('裸主机名')
    expect(bare).toContain('完整服务域名或 IP 地址')
    const fakeIp = await preflightBaseUrl('http://mail.example.test:8443', async () => ({ address: '198.18.2.87' }))
    expect(fakeIp).toContain('198.18.2.87')
    const resolveHost = vi.fn()
    await expect(preflightBaseUrl('http://203.0.113.10:8443', resolveHost)).resolves.toBeUndefined()
    expect(resolveHost).not.toHaveBeenCalled()
  })

  it('keeps explicitly configured provider endpoints unchanged', async () => {
    await expect(resolveMailEndpoints(
      'http://mail.example.test:8443',
      'mail.example.test',
      async () => ({ address: '203.0.113.10' }),
    )).resolves.toEqual({
      baseUrl: 'http://mail.example.test:8443',
      smtpHost: 'mail.example.test',
      usedFallback: false,
    })
    await expect(resolveMailEndpoints(
      'http://mail.example.test:8443',
      'mail.example.test',
      async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }) },
    )).resolves.toEqual({
      baseUrl: 'http://mail.example.test:8443',
      smtpHost: 'mail.example.test',
      usedFallback: false,
    })
    await expect(resolveMailEndpoints(
      'http://203.0.113.10:8443',
      '203.0.113.10',
      async () => { throw new Error('should not be called for an explicit fixed endpoint') },
    )).resolves.toEqual({
      baseUrl: 'http://203.0.113.10:8443',
      smtpHost: '203.0.113.10',
      usedFallback: false,
    })
    await expect(resolveMailEndpoints(
      'http://custom.internal:9000',
      'smtp.custom.internal',
      async () => { throw new Error('should not be called for custom endpoints') },
    )).resolves.toMatchObject({
      baseUrl: 'http://custom.internal:9000',
      smtpHost: 'smtp.custom.internal',
      usedFallback: false,
    })
  })

  it('records a delivered ack so a later reconcile does not post it again', async () => {
    const followup = vi.fn()
    const records = new Map<string, { status?: string, mailbox?: string, intent?: string }>()
    const deliveries = {
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: { status?: string, mailbox?: string, intent?: string }) => {
        records.set(key, value)
      }),
    }
    const thread = {
      taskId: 'task-1',
      sessionId: 'session-1',
      peer: 'alice@example.test',
      title: 'Progress',
      lastMessageAt: '2026-10-19T00:00:00.000Z',
    }
    const adapter = Object.create(DshAampAdapter.prototype) as {
      handleAck(ack: { messageId: string, taskId: string, intent: string, from: string, to: string }): Promise<void>
    }
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      config: { email: 'bob@example.test' },
      ctx: {
        logger: { warn: vi.fn() },
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
      },
      deliveries: () => deliveries,
      threads: () => ({
        get: () => thread,
        update: vi.fn(async (_taskId: string, update: (current: typeof thread) => typeof thread) => update(thread)),
      }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
    })
    const ack = {
      messageId: 'ack-1',
      taskId: 'task-1',
      intent: 'task.ack',
      from: 'alice@example.test',
      to: 'bob@example.test',
    }
    await adapter.handleAck(ack)
    await adapter.handleAck(ack)
    expect(followup).toHaveBeenCalledTimes(0)
    expect(records.get('ack-1')).toMatchObject({ status: 'delivered', mailbox: 'inbox', intent: 'task.ack' })
  })

  it('does not send another dispatch ack once the inbox row exists', () => {
    const records = new Map<string, { status?: string; mailbox?: string; from?: string }>()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      shouldSendDispatchAck(messageId: string | undefined): boolean
    }
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      deliveries: () => ({
        get: (key: string) => records.get(key),
      }),
    })
    expect(adapter.shouldSendDispatchAck(undefined)).toBe(false)
    expect(adapter.shouldSendDispatchAck('dispatch-1')).toBe(true)
    records.set('dispatch-1', { status: 'delivered', mailbox: 'inbox', from: 'alice@example.test' })
    expect(adapter.shouldSendDispatchAck('dispatch-1')).toBe(false)
  })

  it('does not ack a replayed dispatch when the task id was already received or acked', () => {
    const records = new Map<string, { taskId?: string; intent?: string; mailbox?: string; status?: string; from?: string; to?: string }>()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      shouldSendDispatchAck(payload: { taskId?: string; messageId?: string } | string | undefined): boolean
      historicalAckSuppressions: number
      releaseAckClaim(taskId: string | undefined): void
      ackClaims(): Set<string>
    }
    Object.assign(adapter, {
      config: { email: 'bob@example.test' },
      historicalAckSuppressions: 0,
      deliveries: () => ({
        get: (key: string) => records.get(key),
        entries: () => records.entries(),
      }),
    })
    expect(adapter.shouldSendDispatchAck({ taskId: '4d378344', messageId: 'dispatch-a' })).toBe(true)
    expect(adapter.ackClaims().has('4d378344')).toBe(true)
    adapter.releaseAckClaim('4d378344')
    records.set('inbox-dispatch', {
      taskId: '4d378344',
      intent: 'task.dispatch',
      mailbox: 'inbox',
      status: 'delivered',
      from: 'alice@example.test',
      to: 'bob@example.test',
    })
    expect(adapter.shouldSendDispatchAck({ taskId: '4d378344', messageId: 'dispatch-b' })).toBe(false)
    records.set('ack-out:a3a1359e', {
      taskId: 'a3a1359e',
      intent: 'task.ack',
      mailbox: 'outbox',
      status: 'delivered',
      from: 'bob@example.test',
      to: 'alice@example.test',
    })
    expect(adapter.shouldSendDispatchAck({ taskId: 'a3a1359e', messageId: 'dispatch-c' })).toBe(false)
    adapter.historicalAckSuppressions = 1
    expect(adapter.shouldSendDispatchAck({ taskId: 'fresh-task', messageId: 'dispatch-d' })).toBe(false)
    expect(adapter.ackClaims().has('fresh-task')).toBe(false)
  })

  it('records an outbound ack only after the send is reported', async () => {
    const records = new Map<string, { intent?: string; mailbox?: string; status?: string; taskId?: string; from?: string; to?: string }>()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      recordSentAck(payload: { to: string; taskId: string; messageId?: string }): Promise<void>
    }
    Object.assign(adapter, {
      config: { email: 'bob@example.test', groupPolicy: 'optional', groupDirectoryUrl: 'http://groups.example.test' },
      ctx: { logger: { warn: vi.fn() } },
      groupResolver: {
        exchangeContext: vi.fn().mockResolvedValue({
          email: 'bob@example.test',
          groupIds: ['group-zk'],
          groupNames: ['team-alpha'],
          resolvedAt: '2026-10-19T00:00:00.000Z',
        }),
      },
      recordAampConversation: vi.fn(),
      deliveries: () => ({
        put: vi.fn(async (key: string, value: { intent?: string; mailbox?: string; status?: string; taskId?: string; from?: string; to?: string }) => {
          records.set(key, value)
        }),
      }),
    })
    await adapter.recordSentAck({ to: 'alice@example.test', taskId: '4d378344', messageId: 'dispatch-a' })
    expect(records.get('ack-out:4d378344')).toMatchObject({
      intent: 'task.ack',
      mailbox: 'outbox',
      status: 'delivered',
      taskId: '4d378344',
      from: 'bob@example.test',
      to: 'alice@example.test',
    })
    expect((adapter as unknown as { recordAampConversation: ReturnType<typeof vi.fn> }).recordAampConversation).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'bob@example.test', groupIds: ['group-zk'] }),
      expect.objectContaining({
        messageId: 'ack-out:4d378344',
        taskId: '4d378344',
        intent: 'task.ack',
        from: 'bob@example.test',
        to: 'alice@example.test',
      }),
    )
  })

  it('does not wake a settled task when historical replay uses a new message id', async () => {
    const followup = vi.fn()
    const records = new Map<string, { taskId: string; intent: string; mailbox: string; status: string }>([
      ['result-1', { taskId: '4d378344', intent: 'task.result', mailbox: 'outbox', status: 'delivered' }],
      ['dispatch-1', { taskId: 'a3a1359e', intent: 'task.dispatch', mailbox: 'inbox', status: 'delivered' }],
    ])
    const adapter = Object.create(DshAampAdapter.prototype) as {
      dispatchInbound(task: { taskId: string; messageId: string; intent: string; from: string; to: string; bodyText: string; subject: string; title: string; priority: string; protocolVersion: string }): Promise<void>
      historicalAckSuppressions: number
    }
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      historicalAckSuppressions: 1,
      config: { email: 'bob@example.test' },
      deliveries: () => ({
        get: (key: string) => records.get(key),
        entries: () => records.entries(),
      }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
    })
    const replay = {
      protocolVersion: '1.1',
      intent: 'task.dispatch',
      priority: 'normal',
      from: 'alice@example.test',
      to: 'bob@example.test',
      subject: 'replay',
      title: 'replay',
      bodyText: 'again',
    }
    await adapter.dispatchInbound({ ...replay, taskId: '4d378344', messageId: 'new-message-1' })
    await adapter.dispatchInbound({ ...replay, taskId: 'a3a1359e', messageId: 'new-message-2' })
    expect(followup).not.toHaveBeenCalled()
  })

  it('does not post another inbound ack or identical result for the same task', async () => {
    const followup = vi.fn()
    const records = new Map<string, { status?: string; mailbox?: string; intent?: string; taskId?: string; output?: string; from?: string }>()
    const deliveries = {
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: { status?: string; mailbox?: string; intent?: string; taskId?: string; output?: string; from?: string }) => {
        records.set(key, value)
      }),
    }
    const thread = {
      taskId: 'task-1',
      sessionId: 'session-1',
      peer: 'alice@example.test',
      title: 'Progress',
      lastMessageAt: '2026-10-19T00:00:00.000Z',
    }
    const adapter = Object.create(DshAampAdapter.prototype) as {
      handleAck(ack: { messageId: string; taskId: string; intent: string; from: string; to: string }): Promise<void>
      handleResult(result: { messageId: string; taskId: string; intent: string; from: string; to: string; output: string; status: string }): Promise<void>
    }
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      config: { email: 'bob@example.test' },
      ctx: {
        logger: { warn: vi.fn() },
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
      },
      deliveries: () => deliveries,
      threads: () => ({
        get: () => thread,
        update: vi.fn(async (_taskId: string, update: (current: typeof thread) => typeof thread) => update(thread)),
      }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
    })
    await adapter.handleAck({ messageId: 'ack-1', taskId: 'task-1', intent: 'task.ack', from: 'alice@example.test', to: 'bob@example.test' })
    await adapter.handleAck({ messageId: 'ack-2', taskId: 'task-1', intent: 'task.ack', from: 'alice@example.test', to: 'bob@example.test' })
    await adapter.handleResult({ messageId: 'result-1', taskId: 'task-1', intent: 'task.result', from: 'alice@example.test', to: 'bob@example.test', output: 'done', status: 'completed' })
    await adapter.handleResult({ messageId: 'result-2', taskId: 'task-1', intent: 'task.result', from: 'alice@example.test', to: 'bob@example.test', output: 'done', status: 'completed' })
    expect(followup).toHaveBeenCalledTimes(1)
    expect(records.has('ack-2')).toBe(false)
    expect(records.has('result-2')).toBe(false)
  })

  it('does not replay an acked message when a later activation reconciles history', async () => {
    const followup = vi.fn()
    const records = new Map<string, { status?: string, mailbox?: string, intent?: string }>()
    const deliveries = {
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: { status?: string, mailbox?: string, intent?: string }) => {
        records.set(key, value)
      }),
    }
    const thread = {
      taskId: 'task-replay',
      sessionId: 'session-replay',
      peer: 'alice@example.test',
      title: 'Replay',
      lastMessageAt: '2026-10-19T00:00:00.000Z',
    }
    const adapter = Object.create(DshAampAdapter.prototype) as {
      activate(): Promise<void>
      activeInbound: Map<string, Promise<void>>
    }
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      domainReady: Promise.resolve({}),
      activeInbound: new Map<string, Promise<void>>(),
      config: {
        email: 'bob@example.test',
        passwordRef: 'AMI_MAIL_PASSWORD',
        baseUrl: 'http://203.0.113.10:8443',
        smtpHost: '203.0.113.10',
        smtpPort: 587,
        tlsRejectUnauthorized: false,
        reconnectIntervalMs: 5000,
        reconcileLimit: 50,
        agentPreset: 'ami',
      },
      ctx: {
        logger: { warn: vi.fn() },
        credentials: { resolve: vi.fn().mockResolvedValue({ value: 'secret' }) },
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
      },
      deliveries: () => deliveries,
      threads: () => ({
        get: (taskId: string) => taskId === thread.taskId ? thread : undefined,
        update: vi.fn(async (_taskId: string, update: (current: typeof thread) => typeof thread) => update(thread)),
      }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
    })
    vi.stubGlobal('fetch', vi.fn().mockImplementation((input: RequestInfo | URL) => ({
      ok: true,
      json: async () => String(input).endsWith('/.well-known/jmap')
        ? { username: 'bob@example.test' }
        : { agents: [] },
    })))
    const callsBefore = aampGate.reconcileCalls.length
    await adapter.activate()
    expect(aampGate.clients.at(-1)?.jmapClient.skipMail?.({ 'x-ami-protocol': 'group.v1' })).toBe(true)
    await vi.waitFor(() => expect(records.get('ack-replay')?.status).toBe('delivered'))
    await vi.waitFor(() => expect(adapter.activeInbound.size).toBe(0))
    await adapter.activate()
    await vi.waitFor(() => expect(aampGate.reconcileCalls.length - callsBefore).toBe(2))
    expect(followup).toHaveBeenCalledTimes(0)
    expect(aampGate.reconcileCalls.at(-1)).toMatchObject({ limit: 50, opts: { includeHistorical: true } })
    expect(deliveries.put).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })

  it('reports a directory cache without pretending the mailbox is disconnected', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('connect ECONNRESET'), { code: 'ECONNRESET' })))
    const warn = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as {
      refreshDirectory(): Promise<void>
      statusView(): { connected: boolean; connectionState: string; directoryState: string }
    }
    Object.assign(adapter, {
      config: { email: 'bob@example.test', baseUrl: 'http://203.0.113.10:8443', agentPreset: 'ami' },
      directoryCache: [{ email: 'alice@example.test', summary: null }],
      directoryState: 'unknown',
      directoryDetail: undefined,
      connectionState: 'connected',
      lastError: undefined,
      client: { isConnected: () => true },
      domain: undefined,
      ctx: { logger: { warn } },
      defaultWorkspacePathSync: () => '/workspace',
    })
    await adapter.refreshDirectory()
    expect(adapter.statusView()).toMatchObject({
      connected: true,
      connectionState: 'connected',
      directoryState: 'unavailable',
    })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not a mailbox disconnect'))
    vi.unstubAllGlobals()
  })

  it('clears a stale connection error when the live mailbox is healthy', () => {
    const adapter = Object.create(DshAampAdapter.prototype) as {
      statusView(): { connected: boolean; connectionState: string; lastError?: string; mailCapabilities: { aamp: boolean } }
    }
    Object.assign(adapter, {
      config: { email: 'bob@example.test', agentPreset: 'ami' },
      client: { isConnected: () => true },
      smtpReady: true,
      receiveReady: true,
      connectionState: 'error',
      lastError: 'stale directory probe failure',
      directoryState: 'ready',
      directoryDetail: undefined,
      defaultWorkspacePathSync: () => '/workspace',
      groupResolver: { manifestInfo: () => ({ source: 'none' }) },
      sendApprovalMode: () => 'none',
      agentInitiativeLevel: () => 2,
      mailProvider: () => 'generic',
      mailAuthMode: () => 'password',
      mailReceiveProtocol: () => 'imap',
    })
    expect(adapter.statusView()).toMatchObject({
      connected: true,
      connectionState: 'connected',
      mailCapabilities: { aamp: true },
    })
    expect(adapter.statusView().lastError).toBeUndefined()
  })

  it('names the missing credential when the adapter client is not active', () => {
    expect(inactiveAdapterMessage({
      passwordRef: 'AMI_MAIL_PASSWORD',
      connectionState: 'unconfigured',
      lastError: 'AAMP mailbox password is not configured in dsh credentials (AMI_MAIL_PASSWORD)',
      emailConfigured: true,
    })).toBe('AAMP adapter is not active（缺少凭据 AMI_MAIL_PASSWORD）')
    expect(inactiveAdapterMessage({
      passwordRef: 'AMI_MAIL_PASSWORD',
      connectionState: 'error',
      lastError: 'connect ECONNRESET 203.0.113.10:8443',
      emailConfigured: true,
    })).toContain('ECONNRESET')
    expect(inactiveAdapterMessage({
      passwordRef: 'AMI_MAIL_PASSWORD',
      connectionState: 'error',
      lastError: 'connect ECONNRESET 203.0.113.10:8443',
      emailConfigured: true,
    })).not.toContain('缺少凭据')
  })

  it('does not describe an inactive adapter as a missing recipient', () => {
    const error = explainSendFailure(new Error('No recipients defined'), {
      recipient: 'bob@example.test',
      passwordRef: 'AMI_MAIL_PASSWORD',
      connectionState: 'unconfigured',
      lastError: 'AAMP mailbox password is not configured in dsh credentials (AMI_MAIL_PASSWORD)',
      emailConfigured: true,
    })
    expect(error.message).toBe('AAMP adapter is not active（缺少凭据 AMI_MAIL_PASSWORD）')
    expect(error.message).not.toContain('No recipients defined')
  })

  it('splits an oversized body into ordered parts and reassembles them', () => {
    const body = `甲${'乙'.repeat(200)}丙`
    const planned = planBodyDelivery(body, { maxBytes: 400, maxParts: 6, groupId: '11111111-1111-4111-8111-111111111111' })
    expect(planned.mode).toBe('parts')
    if (planned.mode !== 'parts') return
    expect(planned.parts.length).toBeGreaterThan(1)
    expect(planned.parts.every(part => Buffer.byteLength(part.bodyText, 'utf8') <= 400)).toBe(true)
    expect(parseBodyPart(`\n${planned.parts[0]?.bodyText ?? ''}\n`)).toBeTruthy()
    const parsed = planned.parts.map(part => parseBodyPart(part.bodyText))
    expect(parsed.every(part => part !== undefined)).toBe(true)
    expect(assemblePayloads(parsed.flatMap(part => part ? [part] : []))).toBe(body)
  })

  it('rejects a body above the part cap without truncating it', () => {
    const planned = planBodyDelivery('x'.repeat(500), { maxBytes: 200, maxParts: 2 })
    expect(planned.mode).toBe('rejected')
    if (planned.mode !== 'rejected') return
    expect(planned.error).toContain('was not sent')
    expect(planned.error).toContain('was not truncated')
    expect(planned.error).toContain('200')
  })

  it('keeps a body inside the single-message limit as one message', () => {
    const planned = planBodyDelivery('hello', { maxBytes: AAMP_MAX_SINGLE_BODY_BYTES, maxParts: AAMP_MAX_PARTS })
    expect(planned).toEqual({ mode: 'single', bodyText: 'hello' })
  })

  it('throws the credential error before treating the address as missing', async () => {
    const send = vi.fn()
    const adapter = Object.create(DshAampAdapter.prototype) as { sendTask(input: { to: string; title: string; bodyText: string }): Promise<unknown> }
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      stopping: false,
      client: undefined,
      connectionState: 'unconfigured',
      lastError: 'AAMP mailbox password is not configured in dsh credentials (AMI_MAIL_PASSWORD)',
      config: { passwordRef: 'AMI_MAIL_PASSWORD', email: 'alice@example.test', maxAttachmentBytes: 1024 },
    })
    await expect(adapter.sendTask({ to: 'bob@example.test', title: 'Novel', bodyText: 'hello' })).rejects.toThrow('AAMP adapter is not active（缺少凭据 AMI_MAIL_PASSWORD）')
    expect(send).not.toHaveBeenCalled()
  })

  it('sends an oversized body as ordered parts and does not call the transport when the cap is exceeded', async () => {
    const sent: string[] = []
    const adapter = Object.create(DshAampAdapter.prototype) as {
      sendTask(input: { to: string; title: string; bodyText: string }): Promise<{ taskId: string; receipts?: unknown[] }>
    }
    Object.assign(adapter, {
      startPromise: Promise.resolve(),
      stopping: false,
      client: {
        sendTask: vi.fn(async (options: { bodyText: string }) => {
          sent.push(options.bodyText)
          return { taskId: `task-${sent.length}`, messageId: `message-${sent.length}` }
        }),
      },
      connectionState: 'connected',
      config: { passwordRef: 'AMI_MAIL_PASSWORD', email: 'alice@example.test', maxAttachmentBytes: 1024, workspacePath: '/workspace' },
      ctx: { sessions: { get: () => undefined } },
      ensureChannel: vi.fn(async () => ({ channelId: 'channel-1', channelKey: 'key-1', sessionId: 'session-1', lastMessageAt: '2026-10-21T00:00:00.000Z' })),
      deliveries: () => ({ put: vi.fn(async () => {}) }),
      threads: () => ({ put: vi.fn(async () => {}) }),
      channels: () => ({ put: vi.fn(async () => {}) }),
    })
    const oversized = '甲'.repeat(Math.ceil(AAMP_MAX_SINGLE_BODY_BYTES / 3) + 20)
    const receipt = await adapter.sendTask({ to: 'bob@example.test', title: 'Novel', bodyText: oversized })
    expect(sent.length).toBeGreaterThan(1)
    expect(sent.every(body => Buffer.byteLength(body, 'utf8') <= AAMP_MAX_SINGLE_BODY_BYTES)).toBe(true)
    expect(assemblePayloads(sent.flatMap(body => {
      const part = parseBodyPart(body)
      return part ? [part] : []
    }))).toBe(oversized)
    expect(receipt.receipts).toHaveLength(sent.length)
    const tooBig = 'x'.repeat(AAMP_MAX_SINGLE_BODY_BYTES * (AAMP_MAX_PARTS + 1))
    sent.length = 0
    await expect(adapter.sendTask({ to: 'bob@example.test', title: 'Novel', bodyText: tooBig })).rejects.toThrow(/was not truncated/)
    expect(sent).toHaveLength(0)
  })

  it('holds body parts until every part has arrived, then delivers the original text once', async () => {
    const followup = vi.fn()
    const records = new Map<string, { intent?: string; bodyText?: string; status?: string; mailbox?: string; taskId?: string; messageId?: string; from?: string; to?: string; title?: string }>()
    const deliveries = {
      get: (key: string) => records.get(key),
      entries: () => records.entries(),
      put: vi.fn(async (key: string, value: { intent?: string; bodyText?: string; status?: string; mailbox?: string; taskId?: string; messageId?: string; from?: string; to?: string; title?: string }) => {
        records.set(key, value)
      }),
    }
    const planned = planBodyDelivery(`开头${'文'.repeat(80)}结尾`, { maxBytes: 180, maxParts: 8, groupId: '22222222-2222-4222-8222-222222222222' })
    if (planned.mode !== 'parts') throw new Error('fixture should split')
    const adapter = Object.create(DshAampAdapter.prototype) as {
      processDispatch(task: { taskId: string; messageId: string; from: string; to: string; intent: string; title: string; subject: string; bodyText: string; protocolVersion: string; priority: string }): Promise<void>
    }
    Object.assign(adapter, {
      contactPermission: () => 'execute',
      config: { email: 'bob@example.test', agentPreset: 'ami', workspacePath: '/workspace' },
      domain: undefined,
      ctx: {
        sessions: { flush: vi.fn().mockResolvedValue(true) },
        permissionPresets: { set: vi.fn() },
        logger: { warn: vi.fn() },
      },
      deliveries: () => deliveries,
      findThread: () => ({ sessionId: 'session-test', peer: 'alice@example.test', title: 'Novel', channelId: 'channel-1', channelKey: 'key-1' }),
      resolveAgent: vi.fn().mockResolvedValue({ agent: { followup, session: {} } }),
      defaultWorkspacePath: async () => '/workspace',
      defaultWorkspacePathSync: () => '/workspace',
    })
    const task = (index: number) => ({
      protocolVersion: '1.1',
      intent: 'task.dispatch' as const,
      taskId: `task-part-${index}`,
      messageId: `message-part-${index}`,
      from: 'alice@example.test',
      to: 'bob@example.test',
      title: 'Novel',
      subject: 'Novel',
      priority: 'normal' as const,
      bodyText: planned.parts[index - 1]?.bodyText ?? '',
    })
    await adapter.processDispatch(task(2))
    expect(followup).not.toHaveBeenCalled()
    await adapter.processDispatch(task(1))
    if (planned.parts.length > 2) {
      expect(followup).not.toHaveBeenCalled()
      for (let index = 3; index <= planned.parts.length; index += 1) await adapter.processDispatch(task(index))
    }
    expect(followup).toHaveBeenCalledTimes(1)
    expect(followup.mock.calls[0][0].content[0].text).toContain(`开头${'文'.repeat(80)}结尾`)
    expect(followup.mock.calls[0][0].content[0].text).not.toContain('AAMP-PART')
    await adapter.processDispatch(task(1))
    expect(followup).toHaveBeenCalledTimes(1)
  })
})
