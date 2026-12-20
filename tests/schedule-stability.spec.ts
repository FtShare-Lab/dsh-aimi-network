import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import DshAampAdapter from '../packages/dsh-aamp-adapter/src/service.ts'
import type { ScheduledTaskRecord } from '../packages/dsh-aamp-adapter/src/storage.ts'
import { scheduleLocalDate, scheduledTaskRunId } from '../packages/dsh-aamp-adapter/src/scheduled-tasks.ts'

function shiftIsoDate(localDate: string, days: number): string {
  const [year, month, day] = localDate.split('-').map(Number)
  return new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10)
}

interface HostRow {
  sessionId: string
  status: 'active' | 'inactive'
  deliveryHistory?: { records: Array<{ messageId: string; scheduledAt: string; deliveredAt: string }> }
  lastDelivery?: { messageId: string; scheduledAt: string; deliveredAt: string }
  record?: { scheduledAt?: string }
}

function serialTable(initial: Record<string, ScheduledTaskRecord>) {
  const rows = new Map(Object.entries(initial))
  let chain = Promise.resolve()
  return {
    rows,
    get: (id: string) => rows.get(id),
    entries: () => rows.entries(),
    put: async (id: string, value: ScheduledTaskRecord) => { rows.set(id, value) },
    delete: async (id: string) => rows.delete(id),
    update(id: string, fn: (current: ScheduledTaskRecord) => ScheduledTaskRecord) {
      const run = chain.then(async () => {
        const current = rows.get(id)
        if (current === undefined) throw new Error(`missing ${id}`)
        const next = fn(current)
        rows.set(id, next)
        return next
      })
      chain = run.then(() => undefined, () => undefined)
      return run
    },
  }
}

function task(overrides: Partial<ScheduledTaskRecord> = {}): ScheduledTaskRecord {
  return {
    ownerEmail: 'sender@example.test',
    taskId: 'scheduled-stability',
    title: 'stability',
    prompt: 'ping',
    time: '12:10',
    intervalDays: 1,
    timeZone: 'Asia/Shanghai',
    enabled: true,
    sessionId: 'session-stability',
    workspacePath: '/tmp/ami2-workspace',
    scheduleId: 'schedule-keep',
    lastStatus: 'never',
    createdAt: '2026-10-27T00:00:00.000Z',
    updatedAt: '2026-10-27T00:00:00.000Z',
    ...overrides,
  }
}

function hostRow(status: 'active' | 'inactive' = 'active'): HostRow {
  return {
    sessionId: 'session-stability',
    status,
    deliveryHistory: { records: [{ messageId: 'kept-message', scheduledAt: '2026-10-27T04:10:00.000Z', deliveredAt: '2026-10-27T04:10:00.068Z' }] },
    lastDelivery: { messageId: 'kept-message', scheduledAt: '2026-10-27T04:10:00.000Z', deliveredAt: '2026-10-27T04:10:00.068Z' },
  }
}

const timers: Array<ReturnType<typeof setTimeout>> = []
afterEach(() => {
  for (const timer of timers.splice(0)) clearTimeout(timer)
})

async function build(row: ScheduledTaskRecord, options: { scheduledAt?: string; status?: 'active' | 'inactive' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'aamp-stability-'))
  const table = serialTable({ [row.taskId]: row })
  const host = new Map<string, HostRow>([[row.scheduleId ?? 'schedule-keep', hostRow(options.status ?? 'active')]])
  const deleted: string[] = []
  const created: string[] = []
  const drives: number[] = []
  let scheduledAt = options.scheduledAt ?? '2026-10-28T04:10:00.000Z'
  const warnings: string[] = []
  const schedule = {
    async catalog() {
      const current = row.scheduleId === undefined ? undefined : host.get(row.scheduleId)
      if (current === undefined || row.scheduleId === undefined) return []
      return [{
        id: row.scheduleId,
        sessionId: 'session-stability',
        status: current.status,
        kind: 'daily',
        title: 'stability',
        prompt: 'wrapped',
        time: '12:10:00',
        timeZone: 'Asia/Shanghai',
        scheduledAt,
        lastDelivery: current.lastDelivery,
      }]
    },
    async delete(request: { id: string }) { deleted.push(request.id) },
    async create() { created.push('create'); return { id: 'schedule-new' } },
    async update() { return { updated: true } },
    runtime: { requestDrive: () => { drives.push(Date.now()) } },
  }
  const adapter = Object.create(DshAampAdapter.prototype) as {
    scheduledTaskGate(id: string): Promise<Record<string, unknown>>
    completeScheduledTask(id: string, runId: string, status: 'completed' | 'failed', summary?: string, error?: string): Promise<void>
    ensureScheduledTask(task: ScheduledTaskRecord): Promise<void>
    syncTaskClock(task: ScheduledTaskRecord): Promise<ScheduledTaskRecord>
    deleteScheduledTask(id: string): Promise<void>
    scheduledRetryTimer?: ReturnType<typeof setTimeout>
  }
  Object.assign(adapter, {
    config: { email: 'sender@example.test', workspacePath: '/tmp/ami2-workspace' },
    domain: {
      table(name: string) {
        if (name === 'scheduled_tasks') return table
        if (name === 'preferences') return { get: () => ({ workspacePath: '/tmp/ami2-workspace' }) }
        throw new Error(`unexpected table ${name}`)
      },
    },
    startPromise: Promise.resolve(),
    scheduledTaskChain: Promise.resolve(),
    scheduledTaskLockPath: join(dir, 'lock'),
    ctx: {
      get: (name: string) => name === 'schedule' ? schedule : undefined,
      storageDomain: { get: (name: string) => name === 'schedule' ? { table: () => ({
        get: (id: string) => host.get(id),
        put: async (id: string, value: HostRow) => { host.set(id, value) },
      }) } : undefined },
      logger: { warn: (message: string) => { warnings.push(message) } },
      sessions: { flush: async () => true },
    },
    scheduledTasks: () => table,
    createSessionForPeer: async () => 'session-stability',
    resolveAgent: async () => ({ agent: { session: { id: 'session-stability' }, followup() {} } }),
    applyInboundPermissions: () => {},
  })
  return {
    adapter, table, host, deleted, created, drives, warnings, dir,
    setScheduledAt: (value: string) => { scheduledAt = value },
    async cleanup() {
      if (adapter.scheduledRetryTimer !== undefined) clearTimeout(adapter.scheduledRetryTimer)
      await rm(dir, { recursive: true, force: true })
    },
  }
}

describe('fixed AAMP scheduled-task source', () => {
  it('claims one calendar run and skips a second same-day gate', async () => {
    const today = scheduleLocalDate(new Date(), 'Asia/Shanghai')
    const row = task({ scheduleId: undefined, lastRunDate: shiftIsoDate(today, -1), lastStatus: 'completed' })
    const fixture = await build(row)
    try {
      const first = await fixture.adapter.scheduledTaskGate(row.taskId)
      const [second, third] = await Promise.all([
        fixture.adapter.scheduledTaskGate(row.taskId),
        fixture.adapter.scheduledTaskGate(row.taskId),
      ])
      expect(first).toMatchObject({ due: true, reason: 'calendar', runId: scheduledTaskRunId(row.taskId, today) })
      expect([second.due, third.due]).toEqual([false, false])
      expect(fixture.table.get(row.taskId)?.lastStatus).toBe('running')
      expect(fixture.deleted).toEqual([])
    } finally { await fixture.cleanup() }
  })

  it('rejects a repeat before the interval has elapsed', async () => {
    const yesterday = shiftIsoDate(scheduleLocalDate(new Date(), 'Asia/Shanghai'), -1)
    const row = task({ scheduleId: undefined, intervalDays: 2, lastRunDate: yesterday, lastStatus: 'completed', lastRunId: scheduledTaskRunId('scheduled-stability', yesterday) })
    const fixture = await build(row)
    try {
      const result = await fixture.adapter.scheduledTaskGate(row.taskId)
      expect(result).toMatchObject({ due: false, reason: 'waiting' })
      expect(fixture.table.get(row.taskId)?.lastStatus).toBe('completed')
    } finally { await fixture.cleanup() }
  })

  it('records a failed AAMP completion, warns, and leaves the next host time in place', async () => {
    const row = task({
      lastRunId: 'scheduled-stability:2026-10-27',
      lastStatus: 'running',
      nextRunAt: '2026-10-28T04:10:00.000Z',
    })
    const fixture = await build(row, { scheduledAt: '2026-10-28T04:10:00.000Z' })
    try {
      await fixture.adapter.completeScheduledTask(row.taskId, row.lastRunId!, 'failed', undefined, 'SMTP timeout simulated')
      const saved = fixture.table.get(row.taskId)
      expect(saved).toMatchObject({
        lastStatus: 'failed',
        lastError: 'SMTP timeout simulated',
        nextRunAt: '2026-10-28T04:10:00.000Z',
        scheduleId: 'schedule-keep',
        failureCount: 1,
      })
      expect(saved?.nextRetryAt).toEqual(expect.any(String))
      expect(saved?.lastAlertAt).toEqual(expect.any(String))
      expect(fixture.warnings.some(message => message.includes('SMTP timeout simulated'))).toBe(true)
      expect(fixture.deleted).toEqual([])
      expect(fixture.host.get('schedule-keep')?.status).toBe('active')
      expect(fixture.host.get('schedule-keep')?.deliveryHistory?.records).toHaveLength(1)
    } finally { await fixture.cleanup() }
  })

  it('pauses a disabled task without deleting the host row or its delivery history', async () => {
    const row = task({ enabled: false, nextRunAt: '2026-10-28T04:10:00.000Z' })
    const fixture = await build(row)
    try {
      await fixture.adapter.ensureScheduledTask(row)
      const savedHost = fixture.host.get('schedule-keep')
      expect(fixture.deleted).toEqual([])
      expect(savedHost?.status).toBe('inactive')
      expect(savedHost?.deliveryHistory?.records.map(record => record.messageId)).toEqual(['kept-message'])
      expect(fixture.table.get(row.taskId)?.scheduleId).toBe('schedule-keep')
      expect(fixture.drives.length).toBeGreaterThan(0)
      fixture.table.rows.set(row.taskId, { ...fixture.table.get(row.taskId)!, enabled: true })
      await fixture.adapter.ensureScheduledTask(fixture.table.get(row.taskId)!)
      expect(fixture.host.get('schedule-keep')?.status).toBe('active')
      expect(fixture.created).toEqual([])
      expect(fixture.table.get(row.taskId)?.scheduleId).toBe('schedule-keep')
      expect(fixture.host.get('schedule-keep')?.deliveryHistory?.records).toHaveLength(1)
    } finally { await fixture.cleanup() }
  })

  it('copies a later host scheduledAt into nextRunAt without removing history', async () => {
    const row = task({ nextRunAt: '2026-10-27T04:10:00.000Z' })
    const fixture = await build(row, { scheduledAt: '2026-10-27T04:10:00.000Z' })
    try {
      await fixture.adapter.ensureScheduledTask(fixture.table.get(row.taskId)!)
      expect(fixture.table.get(row.taskId)?.nextRunAt).toBe('2026-10-27T04:10:00.000Z')
      fixture.setScheduledAt('2026-10-28T04:10:00.000Z')
      expect(fixture.table.get(row.taskId)?.nextRunAt).toBe('2026-10-27T04:10:00.000Z')
      const synced = await fixture.adapter.syncTaskClock(fixture.table.get(row.taskId)!)
      expect(synced.nextRunAt).toBe('2026-10-28T04:10:00.000Z')
      expect(fixture.host.get('schedule-keep')?.deliveryHistory?.records).toHaveLength(1)
      expect(fixture.deleted).toEqual([])
    } finally { await fixture.cleanup() }
  })

  it('permanently deletes the task and its host schedule', async () => {
    const row = task()
    const fixture = await build(row)
    try {
      await fixture.adapter.deleteScheduledTask(row.taskId)
      expect(fixture.deleted).toEqual(['schedule-keep'])
      expect(fixture.table.get(row.taskId)).toBeUndefined()
    } finally { await fixture.cleanup() }
  })
})
