import { open, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000
const LOCK_STALE_MS = 60_000

export const SCHEDULE_RETRY_LIMIT = 5
export const SCHEDULE_RETRY_BASE_MS = 60_000
export const SCHEDULE_RETRY_MAX_MS = 30 * 60_000
export const SCHEDULE_RUN_GRACE_MS = 15 * 60_000
export const SCHEDULED_TASK_LOCK_PATH = join(tmpdir(), 'ami-aamp-scheduled-tasks.lock')

export const DEFAULT_SCHEDULE_TIME_ZONE = 'Asia/Shanghai'

export const DEFAULT_LOCAL_PROGRESS_PROMPT = [
  '这是本地工作区每日进度汇报任务。',
  '读取当前工作区的实际代码、Git 状态、近期提交、未提交变更和验证结果。',
  '调用 aamp_daily_report_context 获取当天 A2A 任务线和邮件活动。',
  '结合上次任务快照，整理新增进展、进行中事项、阻塞风险、需要用户决策和下一步。',
  '只在当前任务 session 中输出汇报，不向其他 agent 发送邮件。',
].join('\n')

export const DEFAULT_LEADER_PROGRESS_PROMPT = [
  '这是团队进度汇报任务。',
  '读取当前工作区的实际代码、Git 状态、近期提交、未提交变更和验证结果。',
  '调用 aamp_daily_report_context 获取当天 A2A 任务线和邮件活动。',
  '结合上次任务快照，整理新增进展、进行中事项、阻塞风险、需要 leader 决策和下一步。',
  '将整理后的汇报发送给本 Prompt 中明确指定的 leader 邮箱；如果没有明确的完整邮箱地址，只在当前任务 session 中生成汇报，不得猜测或发送。',
].join('\n')

export function normalizeScheduleTime(value: string | undefined, fallback = '18:00'): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value?.trim() ?? '')
  if (!match) return fallback
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return fallback
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function normalizeIntervalDays(value: number | undefined, fallback = 1): number {
  if (!Number.isSafeInteger(value) || value === undefined || value < 1 || value > 3650) return fallback
  return value
}

export function normalizeScheduleTimeZone(value: string | undefined, fallback = DEFAULT_SCHEDULE_TIME_ZONE): string {
  try {
    const normalized = value?.trim() || fallback
    new Intl.DateTimeFormat('en-US', { timeZone: normalized }).format()
    return normalized
  } catch {
    return fallback
  }
}

export function scheduleLocalDate(value: string | Date, timeZone = DEFAULT_SCHEDULE_TIME_ZONE): string {
  const date = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function calendarDayDistance(previousDate: string, currentDate: string): number {
  const previous = Date.parse(`${previousDate}T12:00:00Z`)
  const current = Date.parse(`${currentDate}T12:00:00Z`)
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return 0
  return Math.floor((current - previous) / DAY_MS)
}

export function scheduledTaskRunId(taskId: string, localDate: string): string {
  return `${taskId}:${localDate}`
}

export function scheduledTaskDue(input: { lastRunDate?: string; currentDate: string; intervalDays: number }): boolean {
  if (input.lastRunDate === undefined) return true
  return calendarDayDistance(input.lastRunDate, input.currentDate) >= input.intervalDays
}

/** A few minutes of timer jitter still belongs to the scheduled instant. */
const TRIGGER_INTERVAL_SLACK_MS = 5 * 60 * 1000

/**
 * Compare a wakeup with the previous accepted trigger.
 * An unparseable previous timestamp does not block a later wakeup.
 * @param input - Previous trigger, this wakeup, and the configured day interval.
 * @returns Whether the wakeup is far enough after the previous trigger.
 */
export function scheduledTriggerAccepted(input: {
  lastRunAt?: string
  triggeredAt: number
  intervalDays: number
}): { accepted: boolean; duplicate: boolean } {
  if (input.lastRunAt === undefined) return { accepted: true, duplicate: false }
  const previous = Date.parse(input.lastRunAt)
  if (!Number.isFinite(previous)) return { accepted: true, duplicate: false }
  const elapsed = input.triggeredAt - previous
  if (elapsed <= 0) return { accepted: false, duplicate: true }
  const required = normalizeIntervalDays(input.intervalDays) * DAY_MS
  if (elapsed + TRIGGER_INTERVAL_SLACK_MS < required) return { accepted: false, duplicate: true }
  return { accepted: true, duplicate: false }
}

export function nativeScheduleTime(value: string): string {
  return `${normalizeScheduleTime(value)}:00`
}

export function scheduleRetryDelayMs(failureCount: number): number {
  const exponent = Math.min(10, Math.max(0, failureCount - 1))
  return Math.min(SCHEDULE_RETRY_MAX_MS, SCHEDULE_RETRY_BASE_MS * 2 ** exponent)
}

export function scheduledTaskRetryRunId(taskId: string, localDate: string, attempt: number): string {
  return `${scheduledTaskRunId(taskId, localDate)}#retry-${attempt}`
}

export function hostDeliveryAlreadyFinished(input: { lastStatus: string; lastRunAt?: string; deliveredAt?: string }): boolean {
  if (input.lastStatus !== 'completed' || input.lastRunAt === undefined || input.deliveredAt === undefined) return false
  const runAt = Date.parse(input.lastRunAt)
  const deliveredAt = Date.parse(input.deliveredAt)
  return Number.isFinite(runAt) && Number.isFinite(deliveredAt) && runAt >= deliveredAt
}

export interface ScheduledGateInput {
  taskId: string
  enabled: boolean
  lastStatus: 'never' | 'running' | 'completed' | 'failed'
  lastRunId?: string
  lastRunDate?: string
  lastRunAt?: string
  updatedAt: string
  failureCount?: number
  nextRetryAt?: string
  currentDate: string
  intervalDays: number
  nowMs: number
}

export interface ScheduledGateDecision {
  due: boolean
  runId: string
  reason: 'calendar' | 'retry' | 'stale-run' | 'completed' | 'in-progress' | 'disabled' | 'waiting' | 'duplicate'
}

/** Decide whether a prompt execution may claim this calendar run or a backoff retry. */
export function decideScheduledTaskGate(input: ScheduledGateInput): ScheduledGateDecision {
  const baseRunId = scheduledTaskRunId(input.taskId, input.currentDate)
  if (!input.enabled) return { due: false, runId: baseRunId, reason: 'disabled' }
  if (input.lastRunId === baseRunId && input.lastStatus === 'completed') return { due: false, runId: baseRunId, reason: 'completed' }
  const attempt = (input.failureCount ?? 0) + 1
  const retryRunId = scheduledTaskRetryRunId(input.taskId, input.currentDate, attempt)
  const sameDayAttempt = input.lastRunId === baseRunId || input.lastRunId?.startsWith(`${baseRunId}#`) === true
  if (input.lastStatus === 'running' && sameDayAttempt) {
    const age = input.nowMs - Date.parse(input.updatedAt)
    if (Number.isFinite(age) && age >= SCHEDULE_RUN_GRACE_MS) return { due: true, runId: retryRunId, reason: 'stale-run' }
    return { due: false, runId: input.lastRunId ?? baseRunId, reason: 'in-progress' }
  }
  if (input.lastStatus === 'failed' && sameDayAttempt) {
    if ((input.failureCount ?? 0) >= SCHEDULE_RETRY_LIMIT) return { due: false, runId: baseRunId, reason: 'waiting' }
    const retryAt = input.nextRetryAt === undefined ? input.nowMs : Date.parse(input.nextRetryAt)
    if (Number.isFinite(retryAt) && retryAt <= input.nowMs) return { due: true, runId: retryRunId, reason: 'retry' }
    return { due: false, runId: baseRunId, reason: 'waiting' }
  }
  if (scheduledTaskDue({ lastRunDate: input.lastRunDate, currentDate: input.currentDate, intervalDays: input.intervalDays })) {
    const interval = scheduledTriggerAccepted({
      lastRunAt: input.lastRunAt,
      triggeredAt: input.nowMs,
      intervalDays: input.intervalDays,
    })
    if (!interval.accepted) return { due: false, runId: baseRunId, reason: 'duplicate' }
    return { due: true, runId: baseRunId, reason: 'calendar' }
  }
  return { due: false, runId: baseRunId, reason: 'waiting' }
}

export interface ScheduleClockTask {
  nextRunAt?: string
  lastDeliveryMessageId?: string
  lastDeliveryScheduledAt?: string
  unfinishedDeliveryMessageId?: string
  deliveryOpenedAt?: string
  lastStatus: string
  lastRunAt?: string
  updatedAt: string
}

export interface ScheduleClockHost {
  scheduledAt?: string
  lastDelivery?: { scheduledAt: string; deliveredAt: string; messageId: string }
}

/** Copy the host clock onto the plugin ledger without moving a failure back onto the fired occurrence. */
export function reconcileScheduleClock<T extends ScheduleClockTask>(task: T, host: ScheduleClockHost, nowIso: string): T {
  const nextRunAt = host.scheduledAt ?? task.nextRunAt
  const delivery = host.lastDelivery
  let unfinishedDeliveryMessageId = task.unfinishedDeliveryMessageId
  let deliveryOpenedAt = task.deliveryOpenedAt
  if (delivery !== undefined && delivery.messageId !== task.lastDeliveryMessageId) {
    const finished = hostDeliveryAlreadyFinished({
      lastStatus: task.lastStatus,
      lastRunAt: task.lastRunAt,
      deliveredAt: delivery.deliveredAt,
    })
    if (!finished) {
      unfinishedDeliveryMessageId = delivery.messageId
      deliveryOpenedAt = nowIso
    }
  }
  return {
    ...task,
    ...(nextRunAt !== undefined ? { nextRunAt } : {}),
    ...(delivery !== undefined ? { lastDeliveryMessageId: delivery.messageId, lastDeliveryScheduledAt: delivery.scheduledAt } : {}),
    ...(unfinishedDeliveryMessageId !== undefined ? { unfinishedDeliveryMessageId } : {}),
    ...(deliveryOpenedAt !== undefined ? { deliveryOpenedAt } : {}),
    updatedAt: task.updatedAt,
  }
}

export function scheduleClockChanged(before: ScheduleClockTask, after: ScheduleClockTask): boolean {
  return before.nextRunAt !== after.nextRunAt
    || before.lastDeliveryMessageId !== after.lastDeliveryMessageId
    || before.lastDeliveryScheduledAt !== after.lastDeliveryScheduledAt
    || before.unfinishedDeliveryMessageId !== after.unfinishedDeliveryMessageId
    || before.deliveryOpenedAt !== after.deliveryOpenedAt
}

export function unfinishedRunExpired(task: { unfinishedDeliveryMessageId?: string; deliveryOpenedAt?: string; lastStatus: string; lastDeliveryMessageId?: string }, nowMs: number, graceMs = SCHEDULE_RUN_GRACE_MS): boolean {
  if (task.unfinishedDeliveryMessageId === undefined || task.deliveryOpenedAt === undefined) return false
  if (task.lastStatus === 'completed' && task.lastDeliveryMessageId === task.unfinishedDeliveryMessageId) return false
  const opened = Date.parse(task.deliveryOpenedAt)
  return Number.isFinite(opened) && nowMs - opened >= graceMs
}

function lockErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  const code = error.code
  return typeof code === 'string' ? code : undefined
}

async function lockHolderPid(path: string): Promise<{ pid?: number; at?: number }> {
  try {
    const raw = await readFile(path, 'utf8')
    const parsed = JSON.parse(raw) as { pid?: unknown; at?: unknown }
    const at = typeof parsed.at === 'string' ? Date.parse(parsed.at) : undefined
    return { pid: typeof parsed.pid === 'number' ? parsed.pid : undefined, at: Number.isFinite(at) ? at : undefined }
  } catch {
    return {}
  }
}

function pidAlive(pid: number | undefined): boolean {
  if (pid === undefined || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Serialize scheduled-task mutations across processes. A dead or expired holder is replaced. */
export async function withExclusiveLock<T>(lockPath: string, work: () => Promise<T>): Promise<T> {
  const started = Date.now()
  for (;;) {
    try {
      const handle = await open(lockPath, 'wx')
      try {
        await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
        return await work()
      } finally {
        await handle.close()
        await rm(lockPath, { force: true })
      }
    } catch (error) {
      if (lockErrorCode(error) !== 'EEXIST') throw error
      const holder = await lockHolderPid(lockPath)
      const stale = !pidAlive(holder.pid) || (holder.at !== undefined && Date.now() - holder.at > LOCK_STALE_MS)
      if (stale) await rm(lockPath, { force: true })
      if (Date.now() - started > LOCK_STALE_MS) throw new Error(`Scheduled task lock timed out: ${lockPath}`)
      await new Promise(resolve => setTimeout(resolve, 25))
    }
  }
}
