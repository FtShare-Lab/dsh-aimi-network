import { Context, Service, type Volatile } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { createUserMessage, type ContextFormed } from '@deepseek-ai/dsh-llm'
import type { AgentRegistry } from '@deepseek-ai/dsh-agent'
import type { AgentPresetRegistry } from '@deepseek-ai/dsh-agent-preset-registry'
import type { SessionController } from '@deepseek-ai/dsh-api-session-controller'
import type CredentialProvider from '@deepseek-ai/dsh-credentials'
import type { PermissionPresetService } from '@deepseek-ai/dsh-permission-presets'
import type { SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import type { SessionTitleService } from './dsh-runtime-types.ts'
import type { Domain, DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import type ToolRuntime from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { WorkspaceRegistry } from '@deepseek-ai/dsh-workspace'
import type { AampClient, TaskAck, TaskDispatch, TaskHelp, TaskResult } from 'aamp-sdk'
import { AampClient as AampClientImpl } from 'aamp-sdk'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, stat } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { homedir } from 'node:os'
import { dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { brandString } from './dsh-runtime-types.ts'
import { aampDomain, type AllowedSenderRecord, type AampPreferences, type AttachmentRecord, type ChannelRecord, type DeliveryRecord, type GroupEventRecord, type GroupInviteRecord, type GroupMemberRecord, type GroupProfileRecord, type GroupRecord, type ScheduledTaskRecord, type SharedMemoryQueueRecord, type ThreadRecord } from './storage.ts'
import { GroupAccessDeniedError, GroupDirectoryUnavailableError, GroupResolver, type GroupContext } from './group-context.ts'
import { allowedSenderKey, isMailboxAddress } from './local-allowlist.ts'
import { activeMembers, createGroupEnvelope, generateGroupKeyPair, groupMailHeaders, groupMailSubject, groupMailText, parseGroupMail, verifyGroupEnvelope, type GroupEnvelope, type GroupMailMessage } from './group-protocol.ts'
import { SharedMemoryBridge, type SharedMemoryRequest } from './shared-memory.ts'
import type {
  AampMailbox,
  AampDirectoryEntry,
  AampWorkspaceView,
  AampDirectoryState,
  AampDirectoryView,
  AampStatusView,
  AampSessionState,
  AampTaskMessage,
  AampTaskStatus,
  AampTaskView,
  ScheduledTaskView,
  GroupProfileView,
  AdapterConfig,
  SendTaskInput,
  SendTaskReceipt,
  SendTaskResult,
  SendApprovalRequest,
  SendReplyResult,
  SendApprovalMode,
  InboundPermissionMode,
  MailAuthMode,
  MailReceiveProtocol,
} from './types.ts'
import { explainSendFailure, inactiveAdapterMessage } from './activation-error.ts'
import { AAMP_MAX_PARTS, AAMP_MAX_SINGLE_BODY_BYTES, assemblePayloads, parseBodyPart, partWasTruncated, planBodyDelivery, type ParsedBodyPart } from './body-parts.ts'
import {
  DEFAULT_MAIL_BASE_URL,
  DEFAULT_SHARED_MEMORY_BASE_URL,
  DEFAULT_SMTP_HOST,
  attachmentSize,
  explainConnectionFailure,
  preflightBaseUrl,
} from './utils.ts'
import { attachmentSummary, attachmentView, downloadReceivedAttachments, readLocalAttachments, readStoredAttachments, type LocalAampAttachment } from './attachments.ts'
import { ImapAampClient, type MailboxAuth } from './imap-client.ts'
import { JmapGroupClient } from './jmap-group-client.ts'
import { isGroupMail, type MailMessage } from './mail-message.ts'
import { verifyJmapMailboxIdentity } from './mail-identity.ts'
import { createOAuthAuthorizationRequest, exchangeOAuthCode, fetchOAuthEmail, gmailOAuthDefaults, oauthTokenNeedsRefresh, parseOAuthToken, refreshOAuthToken, revokeOAuthToken, type OAuthProviderConfig } from './oauth.ts'
import { resolveMailProvider, resolveMailTransport, type MailProvider, type ResolvedMailTransport } from './mail-provider.ts'
import { decideAgentInitiative, initiativePolicyContext, normalizeAgentInitiativeLevel } from './outbound-policy.ts'
import {
  DEFAULT_LOCAL_PROGRESS_PROMPT,
  DEFAULT_SCHEDULE_TIME_ZONE,
  SCHEDULED_TASK_LOCK_PATH,
  SCHEDULE_RETRY_LIMIT,
  SCHEDULE_RUN_GRACE_MS,
  decideScheduledTaskGate,
  normalizeIntervalDays,
  normalizeScheduleTime,
  normalizeScheduleTimeZone,
  reconcileScheduleClock,
  scheduleClockChanged,
  scheduleLocalDate,
  scheduleRetryDelayMs,
  scheduledTaskRunId,
  unfinishedRunExpired,
  withExclusiveLock,
} from './scheduled-tasks.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    aamp: {
      kind: 'aamp'
      from: string
      taskId: string
      messageId?: string
    } & ContextFormed
  }
}

// The published permission-presets type package used by the plugin predates
// these native event declarations, while the dsh runtime already consumes
// them. Keep the adapter's type surface aligned with that runtime API.
declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    'sandbox/mode': { mode: 'read-only' | 'workspace-write' | 'danger-full-access' }
    'approval/policy': { policy: 'ask' | 'never' }
  }
}

declare module '@deepseek-ai/dsh-llm/message' {
  interface MessageSourceMap {
    aamp: {
      kind: 'aamp'
      from: string
      taskId: string
      messageId?: string
    } & ContextFormed
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentPresets: AgentPresetRegistry
    credentials: CredentialProvider
    sessionController: SessionController
    sessionTitle: SessionTitleService
    sessions: SessionStore
    permissionPresets: PermissionPresetService
    storageDomain: DomainFacility
    tools: ToolRuntime
    workspaceRegistry: WorkspaceRegistry
    connection: HostConnectionHandle
    loader: { await(): Promise<unknown> }
    webServer: { register(route: unknown): void | (() => void) }
  }
}

interface DailyScheduleInput {
  time: string
  time_zone: string
}

interface ScheduleCreateRequest {
  title: string
  prompt: string
  daily: DailyScheduleInput
}

interface ScheduleRecord {
  id: string
  sessionId: string
  status: 'active' | 'inactive'
  kind: string
  title: string
  prompt: string
  time?: string
  timeZone?: string
  scheduledAt?: string
  updatedAt?: string
  lastDelivery?: { scheduledAt: string; deliveredAt: string; messageId: string }
}

/** Catalog row before it is normalized. Host 0.2.2 keeps the session on `target` and uses paused/ended. */
interface ScheduleCatalogItem {
  id: string
  sessionId?: string
  status?: string
  kind: string
  title: string
  prompt: string
  time?: string
  timeZone?: string
  scheduledAt?: string
  updatedAt?: string
  lastDelivery?: ScheduleRecord['lastDelivery']
  target?: { kind?: string; sessionId?: string }
}

/** Host 0.2.2 create body. Timing must be exactly `{ kind, selector }`. */
interface TimingScheduleCreateRequest {
  title: string
  prompt: string
  timing: { kind: 'daily'; daily: DailyScheduleInput }
  target: { kind: 'session'; sessionId: SessionId }
}

interface ScheduleEditRequest {
  id: string
  action: 'update' | 'delete'
  patch?: {
    title?: string
    prompt?: string
    timing?: { kind: 'daily'; daily: DailyScheduleInput }
    active?: boolean
  }
  expectedUpdatedAt?: string | null
}

interface HostScheduleTable {
  get(id: string): HostScheduleRow | undefined
  put(id: string, value: HostScheduleRow): Promise<void>
  delete?(id: string): Promise<boolean>
}

interface HostScheduleRow {
  sessionId: string
  status: 'active' | 'inactive'
  lastDelivery?: { scheduledAt: string; deliveredAt: string; messageId: string }
  deliveryHistory?: { records?: Array<{ messageId?: string; scheduledAt?: string }> }
}

interface DshScheduleService {
  catalog(): Promise<readonly ScheduleCatalogItem[]>
  create(sessionIdOrRequest: SessionId | TimingScheduleCreateRequest, request?: ScheduleCreateRequest): Promise<{ id: string }>
  delete?(request: { sessionId: SessionId; id: string }): Promise<unknown>
  update?(request: {
    sessionId: SessionId
    id: string
    expected: ScheduleRecord
    title: string
    prompt: string
    change: { kind: 'daily'; daily: DailyScheduleInput }
  }): Promise<{ updated?: boolean }>
  edit?(request: ScheduleEditRequest): Promise<unknown>
}

const DEFAULT_CONFIG = {
  tlsRejectUnauthorized: true,
  maxAttachmentBytes: 10 * 1024 * 1024,
  reconnectIntervalMs: 5000,
  reconcileLimit: 50,
  scheduleTime: '18:00',
  scheduleTimeZone: DEFAULT_SCHEDULE_TIME_ZONE,
  imapPort: 993,
  imapSecure: true,
  imapMailbox: 'INBOX',
  mailProvider: 'auto' as MailProvider,
  oauthProvider: 'generic',
  oauthAuthorizationUrl: '',
  oauthTokenUrl: '',
  oauthRevokeUrl: '',
  oauthUserInfoUrl: '',
  oauthScopes: '',
  oauthRedirectUri: '',
  oauthClientSecretRef: 'AMI_MAIL_OAUTH_CLIENT_SECRET',
  oauthTokenRef: 'AMI_MAIL_OAUTH_TOKEN',
  agentInitiativeLevel: 2 as const,
} as const

const DEFAULT_SHARED_MEMORY_USER_URL = '/api/ami/aamp/shared-memory/dashboard/dashboard/memories'
const SHARED_MEMORY_DASHBOARD_PREFIX = '/api/ami/aamp/shared-memory/dashboard'
const SHARED_MEMORY_ADMIN_PREFIX = '/api/ami/aamp/shared-memory/admin'

function readConfig<T>(value: T | Volatile<T>): T {
  if (typeof value === 'object' && value !== null && 'get' in value) return (value as Volatile<T>).get() as T
  return value
}

function readTextConfig(value: unknown): string {
  const resolved = readConfig(value as string | Volatile<string> | undefined)
  return typeof resolved === 'string' ? resolved.trim() : ''
}

export const name = 'dsh-aamp-adapter'
const CONFIG_NAMESPACE = 'ami-dsh-aamp-adapter'

export const Config = z.object({
  email: z.string().default('').volatile(),
  mailProvider: z.union([
    z.const('auto'),
    z.const('gmail'),
    z.const('qq'),
    z.const('wecom'),
    z.const('generic'),
  ]).default(DEFAULT_CONFIG.mailProvider).volatile(),
  mailAuthMode: z.union([z.const('auto'), z.const('password'), z.const('oauth2')]).default('auto').volatile(),
  mailReceiveProtocol: z.union([z.const('auto'), z.const('jmap'), z.const('imap')]).default('auto').volatile(),
  baseUrl: z.string().default(DEFAULT_MAIL_BASE_URL).volatile(),
  smtpHost: z.string().default(DEFAULT_SMTP_HOST).volatile(),
  smtpPort: z.number().volatile(),
  imapHost: z.string().default('').volatile(),
  imapPort: z.number().default(DEFAULT_CONFIG.imapPort).volatile(),
  imapSecure: z.boolean().default(DEFAULT_CONFIG.imapSecure).volatile(),
  imapMailbox: z.string().default(DEFAULT_CONFIG.imapMailbox).volatile(),
  oauthProvider: z.string().default(DEFAULT_CONFIG.oauthProvider).volatile(),
  oauthClientId: z.string().default('').volatile(),
  oauthAuthorizationUrl: z.string().default(DEFAULT_CONFIG.oauthAuthorizationUrl).volatile(),
  oauthTokenUrl: z.string().default(DEFAULT_CONFIG.oauthTokenUrl).volatile(),
  oauthRevokeUrl: z.string().default('').volatile(),
  oauthUserInfoUrl: z.string().default(DEFAULT_CONFIG.oauthUserInfoUrl).volatile(),
  oauthScopes: z.string().default(DEFAULT_CONFIG.oauthScopes).volatile(),
  oauthRedirectUri: z.string().default(DEFAULT_CONFIG.oauthRedirectUri).volatile(),
  oauthClientSecretRef: z.string().default(DEFAULT_CONFIG.oauthClientSecretRef).volatile(),
  oauthTokenRef: z.string().default(DEFAULT_CONFIG.oauthTokenRef).volatile(),
  groupDirectoryUrl: z.string().default('').volatile(),
  groupManifestPath: z.string().default('').volatile(),
  groupManifestPublicKey: z.string().default('').volatile(),
  groupPolicy: z.union([z.const('optional'), z.const('required'), z.const('off')]).default('off').volatile(),
  tlsRejectUnauthorized: z.boolean().default(DEFAULT_CONFIG.tlsRejectUnauthorized),
  passwordRef: z.string().default('AMI_MAIL_PASSWORD'),
  agentPreset: z.string().default('ami'),
  workspacePath: z.string().volatile(),
  maxAttachmentBytes: z.number().default(DEFAULT_CONFIG.maxAttachmentBytes),
  reconnectIntervalMs: z.number().default(DEFAULT_CONFIG.reconnectIntervalMs),
  reconcileLimit: z.number().default(DEFAULT_CONFIG.reconcileLimit),
  sharedMemoryBaseUrl: z.string().default(DEFAULT_SHARED_MEMORY_BASE_URL).volatile(),
  sharedMemoryDashboardUrl: z.string().default('').volatile(),
  sharedMemoryPasswordRef: z.string().default('AMI_MEM0_API_KEY').volatile(),
  sendApprovalMode: z.union([
    z.const('none'),
    z.const('allowlisted'),
    z.const('all'),
  ]).default('none').volatile(),
  agentInitiativeLevel: z.union([z.const(1), z.const(2), z.const(3)]).default(DEFAULT_CONFIG.agentInitiativeLevel).volatile(),
  inboundPermissionMode: z.union([
    z.const('full'),
    z.const('workspace'),
    z.const('approval'),
  ]).default('workspace').volatile(),
  // Keep the legacy profile key loadable. It is not exposed or consulted.
  inboundContactPolicy: z.string().default('contacts').volatile(),
  defaultReply: z.string().default('').volatile(),
  permissionPreset: z.string().default('workspace-write').volatile(),
})

function now(): string {
  return new Date().toISOString()
}

function normalizeMailbox(value: string): string {
  return value.trim().toLowerCase()
}

export function normalizeSubject(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/^(?:\s*(?:re|fw|fwd)\s*:\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function channelKeyFor(peer: string, title: string, sessionKey?: string, groupId?: string): string {
  const normalizedPeer = normalizeMailbox(peer)
  const normalizedSessionKey = sessionKey?.trim()
  const prefix = groupId?.trim() ? `group:${groupId.trim()}:` : ''
  if (normalizedSessionKey) return `${prefix}peer:${normalizedPeer}:session:${normalizedSessionKey}`
  return `${prefix}peer:${normalizedPeer}:subject:${normalizeSubject(title) || 'aamp task'}`
}

const AMI_GROUP_ID_CONTEXT = 'ami.groupId'

function taskGroupId(task: Pick<TaskDispatch, 'dispatchContext'>): string | undefined {
  const value = task.dispatchContext?.[AMI_GROUP_ID_CONTEXT]?.trim()
  return value || undefined
}

type ThreadLookupTask = Pick<TaskDispatch, 'taskId' | 'from'> & Partial<Pick<TaskDispatch, 'parentTaskId' | 'sessionKey' | 'title' | 'subject' | 'bodyText'>>

/**
 * Resolve a task to an existing local conversation line.
 *
 * AAMP has an explicit parentTaskId for this relationship. The body fallback
 * supports older or independently implemented senders that quote the original
 * task ID without setting the protocol field. It only considers IDs already
 * stored for the same peer and group, and requires one unambiguous match before
 * reusing a session.
 */
export function resolveThreadForTask(
  threads: readonly ThreadRecord[],
  task: ThreadLookupTask,
  groupId?: string,
): ThreadRecord | undefined {
  const visible = threads
    .filter(thread => normalizeMailbox(thread.peer) === normalizeMailbox(task.from))
    .filter(thread => groupId === undefined ? thread.groupId === undefined : thread.groupId === groupId)
  const direct = visible.find(thread => thread.taskId === task.taskId)
  if (direct) return direct
  if (task.parentTaskId?.trim()) {
    const parent = visible.find(thread => thread.taskId === task.parentTaskId?.trim())
    if (parent) return parent
  }
  if (task.sessionKey?.trim()) {
    const keyed = visible
      .filter(thread => thread.sessionKey === task.sessionKey?.trim())
      .sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
    if (keyed[0]) return keyed[0]
  }
  const body = task.bodyText ?? ''
  const referenced = visible.filter(thread => body.includes(thread.taskId))
  if (referenced.length === 1) return referenced[0]

  const title = task.title || task.subject || ''
  if (!title) return undefined
  const channelKey = channelKeyFor(task.from, title, task.sessionKey, groupId)
  return visible
    .filter(thread => (thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey, thread.groupId)) === channelKey)
    .sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0]
}

function channelIdFor(channelKey: string): string {
  return `aamp-${createHash('sha256').update(channelKey).digest('hex').slice(0, 32)}`
}

function eventTimestamp(value: unknown, fallback = now()): string {
  if (isRecord(value) && typeof value.receivedAt === 'string') {
    const timestamp = Date.parse(value.receivedAt)
    if (Number.isFinite(timestamp)) return new Date(timestamp).toISOString()
  }
  return fallback
}

function compareTimestampDescending(left: string, right: string): number {
  const leftTime = Date.parse(left)
  const rightTime = Date.parse(right)
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return rightTime - leftTime
  return right.localeCompare(left)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function taskMessage(task: TaskDispatch, attachments?: readonly AttachmentRecord[], groupContextText?: string): string {
  const body = task.bodyText.trim()
  return [
    `来自 ${task.from} 的协作任务`,
    `任务 ID：${task.taskId}`,
    `收件地址：${task.to}`,
    `标题：${task.title || task.subject || '未命名任务'}`,
    '',
    body || '（任务正文为空）',
    ...(groupContextText ? ['', groupContextText] : []),
    '',
    '这是自动协作任务。请直接使用当前已授权的工作区和 dsh 工具处理任务，不要等待用户手动回复。',
    '完成、遇到阻塞或无法继续时，必须调用 aamp_reply，将结果或阻塞原因回复给任务发起人。',
    attachmentSummary(attachments),
  ].join('\n')
}

function resultMessage(result: TaskResult, attachments?: readonly AttachmentRecord[]): string {
  const suffix = attachmentSummary(attachments)
  if (result.status === 'rejected') {
    return `来自 ${result.from} 的任务结果（已拒绝）\n\n${result.errorMsg || result.output || '未提供原因'}${suffix}`
  }
  return `来自 ${result.from} 的任务结果\n\n${result.output || '（结果为空）'}${suffix}`
}

function helpMessage(help: TaskHelp): string {
  const options = help.suggestedOptions.length > 0
    ? `\n建议选项：\n${help.suggestedOptions.map(option => `- ${option}`).join('\n')}`
    : ''
  return `来自 ${help.from} 的任务求助\n\n问题：${help.question}\n阻塞原因：${help.blockedReason}${options}`
}

export function normalizeDailyReportTime(value: string | undefined, fallback = '18:00:00'): string {
  const normalized = normalizeScheduleTime(value?.slice(0, 5), fallback.slice(0, 5))
  return `${normalized}:00`
}

export function normalizeTimeZone(value: string | undefined, fallback = DEFAULT_SCHEDULE_TIME_ZONE): string {
  return normalizeScheduleTimeZone(value, fallback)
}

function localDate(value: string | Date, timeZone: string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function dailyReportPrompt(): string {
  return DEFAULT_LOCAL_PROGRESS_PROMPT
}

function truncateReportText(value: string, maxLength: number): string {
  const text = value.trim()
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`
}

export function sameDailyReportSchedule(record: ScheduleRecord, request: ScheduleCreateRequest): boolean {
  if (record.kind !== 'daily' || request.daily === undefined) return false
  return record.title === request.title
    && record.prompt === request.prompt
    && record.time?.slice(0, 8) === request.daily.time
    && record.timeZone === request.daily.time_zone
}

function scheduledTaskPrompt(taskId: string, prompt: string): string {
  return [
    '这是 dsh-aamp 定时任务执行器。你必须使用当前 dsh 的模型、工具、凭据和工作区完成任务。',
    `任务 ID：${taskId}`,
    '执行用户 Prompt 前，先调用 aamp_scheduled_task_gate；如果返回 due=false，立即结束本次任务，不执行用户 Prompt。',
    '如果返回 due=true，完成用户 Prompt 后必须调用 aamp_scheduled_task_complete，传入 taskId、runId、status=completed 和简短 summary。',
    '如果执行失败，也必须调用 aamp_scheduled_task_complete，传入 status=failed 和错误摘要。',
    '',
    prompt.trim(),
  ].join('\n')
}

function taskOwnerMatches(ownerEmail: string | undefined, currentEmail: string | undefined): boolean {
  if (ownerEmail === undefined || currentEmail === undefined) return true
  return normalizeMailbox(ownerEmail) === normalizeMailbox(currentEmail)
}

function sameScheduledTaskSchedule(record: ScheduleRecord, request: ScheduleCreateRequest): boolean {
  if (record.kind !== 'daily' || request.daily === undefined) return false
  return record.title === request.title
    && record.prompt === request.prompt
    && record.time?.slice(0, 8) === request.daily.time
    && record.timeZone === request.daily.time_zone
}

/** Host 0.2.2 replaced selector fields and update/delete with `timing` plus `edit`. */
function scheduleUsesTimingApi(schedule: { edit?: unknown }): boolean {
  return typeof schedule.edit === 'function'
}

function dailyTiming(daily: DailyScheduleInput): { kind: 'daily'; daily: DailyScheduleInput } {
  return { kind: 'daily', daily }
}

function scheduleWriteRejected(result: unknown): boolean {
  if (!isRecord(result)) return false
  return result.updated === false || result.code === 'schedule_conflict' || result.code === 'schedule_not_found'
}

/** Copy a 0.2.2 catalog entry into the sessionId/active view the rest of this plugin already uses. */
export function normalizeHostSchedule(record: ScheduleCatalogItem): ScheduleRecord {
  const targetSessionId = record.target?.kind === 'session' || record.target?.kind === 'new_once'
    ? record.target.sessionId
    : undefined
  return {
    id: record.id,
    sessionId: record.sessionId || targetSessionId || '',
    status: record.status === 'active' ? 'active' : 'inactive',
    kind: record.kind,
    title: record.title,
    prompt: record.prompt,
    ...(record.time !== undefined ? { time: record.time } : {}),
    ...(record.timeZone !== undefined ? { timeZone: record.timeZone } : {}),
    ...(record.scheduledAt !== undefined ? { scheduledAt: record.scheduledAt } : {}),
    ...(record.updatedAt !== undefined ? { updatedAt: record.updatedAt } : {}),
    ...(record.lastDelivery !== undefined ? { lastDelivery: record.lastDelivery } : {}),
  }
}

type PlannedTaskBody = {
  bodyText: string
  partGroupId?: string
  partIndex?: number
  partTotal?: number
}

interface TaskSendPlan {
  input: SendTaskInput
  email: string
  title: string
  recipients: string[]
  groupContexts: GroupContext[]
  bodies: PlannedTaskBody[]
  attachmentRecords?: AttachmentRecord[]
  sessionId?: string
  origin: NonNullable<SendTaskInput['origin']>
}

interface ReplySendPlan {
  email: string
  taskId: string
  output: string
  replySource: 'agent' | 'user'
  attachments?: LocalAampAttachment[]
  attachmentRecords?: AttachmentRecord[]
  thread: ThreadRecord
  groupContext: GroupContext
}

interface OrdinaryReplyPlan {
  email: string
  taskId: string
  output: string
  original: DeliveryRecord
  attachments?: LocalAampAttachment[]
  attachmentRecords?: AttachmentRecord[]
}

interface NativeApprovalContext {
  agent: NonNullable<ToolRunContext['agent']>
  callId?: unknown
  signal?: AbortSignal
}

type PendingSendExecution = SendTaskReceipt | { status: 'submitted' }

interface PendingSendEntry {
  request: SendApprovalRequest
  state: 'pending' | 'sending'
  execute: () => Promise<PendingSendExecution>
  resolve?: (value: PendingSendExecution) => void
  reject?: (reason: unknown) => void
  recheck?: () => void
}

interface PendingSendQueue {
  request: SendApprovalRequest
  completion?: Promise<PendingSendExecution>
}

interface NativeApprovalServiceLike {
  config?: { policy?: 'ask' | 'never' }
  overrideOf?: (session: unknown) => 'ask' | 'never' | undefined
  request: (request: {
    agent: NonNullable<ToolRunContext['agent']>
    toolName: string
    callId?: unknown
    reason?: string
    displayReason?: { en: string; zh: string }
    signal?: AbortSignal
  }) => Promise<string>
}

interface AampSettingsUpdateInput {
  email?: string
  password?: string
  mailProvider?: MailProvider
  mailAuthMode?: MailAuthMode
  mailReceiveProtocol?: MailReceiveProtocol
  baseUrl?: string
  smtpHost?: string
  smtpPort?: number | null
  imapHost?: string
  imapPort?: number
  imapSecure?: boolean
  imapMailbox?: string
  workspacePath?: string
  sendApprovalMode?: SendApprovalMode
  inboundPermissionMode?: InboundPermissionMode
  defaultReply?: string
  agentInitiativeLevel?: import('./types.ts').AgentInitiativeLevel
  validate?: boolean
}

const SEND_APPROVAL_TTL_MS = 10 * 60 * 1000

const LIVE_ONLY_CONFIG_KEYS = new Set([
  'sendApprovalMode',
  'agentInitiativeLevel',
  'inboundPermissionMode',
  'defaultReply',
  'workspacePath',
])

export function volatileConfigRequiresActivation(paths: readonly (readonly string[])[]): boolean {
  return paths.some(path => {
    const key = path.at(-1)
    return key === undefined || !LIVE_ONLY_CONFIG_KEYS.has(key)
  })
}

type RuntimeAampClient = AampClient | ImapAampClient

/**
 * DSH 2.x exposed requestRejection() on the connection service. DSH 3.x
 * replaced it with admit(), which also performs the same Host/Origin fence
 * and browser-session authentication. Keep this conversion at the adapter
 * boundary so the AAMP routes and business logic stay version independent.
 */
export function connectionRequestRejection(connection: unknown, request: IncomingMessage, peer?: unknown): number | undefined {
  // DSH 3.x authenticates a WebRoute before invoking its handler and passes
  // the admitted Peer as the third argument. Re-admitting the raw request
  // here loses the original authority (the adapter's synthetic URL has no
  // trusted host) and turns every authenticated request into a 400. DSH 2.x
  // has no Peer argument, so retain the request-level fallback below.
  if (peer !== undefined) return undefined
  if (typeof connection !== 'object' || connection === null) return 401
  const value = connection as {
    requestRejection?: (request: unknown) => number | undefined
    admit?: (request: {
      headers: IncomingMessage['headers']
      method?: string
      url: URL
      transport: 'http'
      socket?: { destroyed: boolean }
    }) => { rejection?: number }
  }
  if (typeof value.requestRejection === 'function') return value.requestRejection(request)
  if (typeof value.admit === 'function') {
    const admitted = value.admit({
      headers: request.headers,
      method: request.method,
      url: new URL(request.url ?? '/', 'http://dsh'),
      transport: 'http',
      socket: request.socket === undefined ? undefined : { destroyed: request.socket.destroyed },
    })
    return admitted.rejection
  }
  return 401
}

type HostRootContext = Context & { loader: { await(): Promise<unknown> } }

/** Resolve the root loader across the two Cordis context shapes used by dsh. */
export function resolveHostRoot(ctx: Context): HostRootContext {
  const rootSymbol = (Context as unknown as { root?: symbol }).root
  const root = rootSymbol === undefined
    ? (ctx as Context & { root?: HostRootContext }).root
    : Reflect.get(ctx, rootSymbol) as HostRootContext | undefined
  const candidate = root ?? ctx as HostRootContext
  if (candidate.loader === undefined || typeof candidate.loader.await !== 'function') {
    throw new Error('AAMP could not resolve the dsh root loader')
  }
  return candidate
}

/** dsh adapter that maps AAMP task events onto durable dsh Sessions. */
export default class DshAampAdapter extends Service {
  static inject = [
    'agents',
    'agentPresets',
    'credentials',
    'sessions',
    'sessionController',
    'sessionTitle',
    'storageDomain',
    'permissionPresets',
    'tools',
    'workspaceRegistry',
  ]

  static Config = Config

  private readonly domainReady: Promise<Domain<typeof aampDomain>>
  private readonly startPromise: Promise<void>
  private activationQueue: Promise<void>
  private activationScheduled = false
  private domain: Domain<typeof aampDomain> | undefined
  private client: RuntimeAampClient | undefined
  private groupClient: JmapGroupClient | undefined
  private stopping = false
  private readonly activeDispatches = new Map<string, Promise<void>>()
  private readonly activeInbound = new Map<string, Promise<void>>()
  private channelCreationLocks: Map<string, Promise<void>> | undefined
  private operationQueues?: Map<string, Promise<void>>
  private pendingAckTaskIds: Set<string> | undefined
  private historicalAckSuppressions = 0
  private directoryCache: AampDirectoryEntry[] = []
  private directoryState: AampDirectoryState = 'unknown'
  private directoryDetail: string | undefined

  private readonly config: AdapterConfig
  private readonly groupResolver: GroupResolver
  private readonly sharedMemory: SharedMemoryBridge
  private effectiveBaseUrl: string | undefined
  private effectiveSmtpHost: string | undefined
  private smtpReady = false
  private receiveReady = false
  private connectionState: AampStatusView['connectionState'] = 'unconfigured'
  private lastError: string | undefined
  private scheduledTaskChain: Promise<unknown> = Promise.resolve()
  private scheduledRetryTimer: ReturnType<typeof setTimeout> | undefined
  private scheduledTaskLockPath = SCHEDULED_TASK_LOCK_PATH
  private sharedMemoryRetryTimer: ReturnType<typeof setTimeout> | undefined
  private readonly pendingSendApprovals = new Map<string, PendingSendEntry>()
  private readonly pendingOAuth = new Map<string, { config: OAuthProviderConfig; email: string; codeVerifier: string }>()
  private initiativePromptDisposer: (() => void) | undefined

  constructor(ctx: Context, config: AdapterConfig) {
    super(ctx, 'aamp')
    this.config = config
    this.groupResolver = new GroupResolver(
      () => readTextConfig(this.config.groupDirectoryUrl),
      () => readConfig(this.config.email),
      {
        manifestPath: () => readTextConfig(this.config.groupManifestPath),
        manifestPublicKey: () => readTextConfig(this.config.groupManifestPublicKey),
      },
    )
    this.sharedMemory = new SharedMemoryBridge(
      () => readConfig(this.config.sharedMemoryBaseUrl),
      async () => {
        try {
          const credential = await this.ctx.credentials.resolve(credentialRef(readConfig(this.config.sharedMemoryPasswordRef)))
          return credential?.value
        } catch {
          return undefined
        }
      },
    )
    const workspacePath = readConfig(config.workspacePath)
    if (workspacePath !== undefined && !isAbsolute(workspacePath)) {
      throw new Error(`AAMP workspacePath must be absolute, got ${JSON.stringify(workspacePath)}`)
    }
    this.domainReady = ctx.storageDomain.open(aampDomain).then(domain => {
      this.domain = domain
      return domain
    })
    const runtime = ctx as Context & {
      on(name: string, listener: (...args: unknown[]) => void): void
    }
    const root = resolveHostRoot(ctx)
    this.startPromise = root.loader.await().then(() => this.activate())
    this.activationQueue = this.startPromise.catch(() => {})
    runtime.on('loader/volatile-update', (...args: unknown[]) => {
      const paths = args[0]
      if (Array.isArray(paths) && volatileConfigRequiresActivation(paths as readonly (readonly string[])[])) void this.scheduleActivation()
    })
    runtime.on('credentials/reference-updated', ref => {
      const reference = ref as string
      if (
        reference === this.config.passwordRef
        || reference === readTextConfig(this.config.oauthTokenRef)
        || reference === readTextConfig(this.config.oauthClientSecretRef)
      ) this.scheduleActivation()
    })
    const events = ctx as Context & { on(name: 'schedule/changed', listener: () => void): void }
    events.on('schedule/changed', () => {
      void this.onScheduleChanged().catch(error => { this.warnScheduled(`aamp: schedule sync failed: ${String(error)}`) })
    })

    ctx.effect(async () => {
      await this.startPromise
      return async () => {
        this.stopping = true
        if (this.scheduledRetryTimer !== undefined) clearTimeout(this.scheduledRetryTimer)
        if (this.sharedMemoryRetryTimer !== undefined) clearTimeout(this.sharedMemoryRetryTimer)
        this.cancelPendingSendApprovals(new Error('AAMP send approval was cancelled because the adapter stopped'))
        this.initiativePromptDisposer?.()
        this.initiativePromptDisposer = undefined
        this.client?.disconnect()
        this.groupClient?.stop()
        await this.domain?.close()
      }
    }, 'aamp.lifecycle')

    ctx.effect(() => {
      const disposers = [
        ctx.tools.register(this.createSendTaskTool()),
        ctx.tools.register(this.createReplyTool()),
        ctx.tools.register(this.createStatusTool()),
        ctx.tools.register(this.createDailyReportContextTool()),
        ctx.tools.register(this.createScheduledTaskGateTool()),
        ctx.tools.register(this.createScheduledTaskCompleteTool()),
        ctx.tools.register(this.createSharedMemorySearchTool()),
        ctx.tools.register(this.createSharedMemoryAddTool()),
        ctx.tools.register(this.createSharedMemoryUpdateTool()),
        ctx.tools.register(this.createSharedMemoryDeleteTool()),
      ]
      return () => {
        for (const dispose of disposers) dispose()
      }
    }, 'aamp.tools')

    this.registerWebApi()
  }

  private groupDirectoryConfigured(): boolean {
    return readConfig(this.config?.groupPolicy) !== 'off'
      && (readTextConfig(this.config?.groupDirectoryUrl) !== '' || readTextConfig(this.config?.groupManifestPath) !== '')
  }

  private groupDirectoryRequired(): boolean {
    return readConfig(this.config?.groupPolicy) === 'required'
  }

  private requireGroupDirectory(): GroupResolver {
    if (!this.groupDirectoryConfigured()) {
      throw new GroupDirectoryUnavailableError('group directory is not configured')
    }
    return this.groupResolver
  }

  /** Send a task through the AAMP SDK and persist its local task/session mapping. */
  async sendTask(input: SendTaskInput, sessionId?: string, approval?: NativeApprovalContext): Promise<SendTaskResult> {
    await this.startPromise
    this.requireClient()
    const plan = await this.prepareTaskSend(input, sessionId)
    const recheckInitiative = () => this.assertOutboundPolicy(plan.origin)
    const request = this.sendApprovalRequest('task', plan.email, plan.recipients, plan.title, input.bodyText, input.attachments)
    return this.gateSendApproval({
      request,
      recipients: plan.recipients,
      native: approval,
      toolName: 'aamp_send_task',
      recheck: recheckInitiative,
      execute: () => this.executeTaskSend(plan),
    })
  }

  private async prepareTaskSend(input: SendTaskInput, sessionId?: string): Promise<TaskSendPlan> {
    const email = this.requireConfiguredEmail()
    if (this.groupDirectoryRequired() && !this.groupDirectoryConfigured()) {
      throw new GroupDirectoryUnavailableError('group directory is required but not configured')
    }
    const title = input.title.trim() || 'AAMP task'
    if (attachmentSize(input.attachments) > this.config.maxAttachmentBytes) {
      throw new Error(`AAMP attachments exceed ${this.config.maxAttachmentBytes} bytes`)
    }
    const attachmentRecords = input.attachments?.map(attachmentView)
    const groupResolver = this.groupDirectoryConfigured() ? this.groupResolver : undefined
    const requestedGroupId = input.groupId?.trim() || undefined
    const localGroupRecipients = requestedGroupId && groupResolver === undefined
      ? this.groupRecord(requestedGroupId).members
        .filter(member => member.status === 'active')
        .map(member => member.email)
      : []
    const requestedRecipients = [...new Set([...(input.recipients ?? []), ...(input.to ? [input.to] : []), ...((input.recipients?.length || input.to) ? [] : localGroupRecipients)]
      .map(recipient => recipient.trim().toLowerCase())
      .filter(Boolean))]
    const recipients = groupResolver === undefined
      ? requestedRecipients
      : await groupResolver.expandRecipients(requestedRecipients)
    if (recipients.length === 0) throw new Error('At least one recipient mailbox is required')
    for (const recipient of recipients) {
      if (!/^[^\s@]+@[^\s@]+$/.test(recipient)) throw new Error(`AAMP recipient must be a full mailbox address, got ${JSON.stringify(recipient)}`)
    }
    const groupContexts = groupResolver === undefined
      ? recipients.map(recipient => this.localGroupContext(recipient))
      : await Promise.all(recipients.map(recipient => groupResolver.exchangeContext(email, recipient)))
    const selectedGroupContexts = requestedGroupId === undefined
      ? groupContexts
      : groupContexts.map(context => this.selectGroupContext(context, requestedGroupId))
    const planned = planBodyDelivery(input.bodyText)
    if (planned.mode === 'rejected') throw new Error(planned.error)
    if (planned.mode === 'parts' && (input.attachments?.length ?? 0) > 0) {
      throw new Error('AAMP cannot attach files to a body that already exceeds the single-message limit. The message was not sent.')
    }
    const bodies: PlannedTaskBody[] = planned.mode === 'single'
      ? [{ bodyText: planned.bodyText }]
      : planned.parts.map(part => ({ bodyText: part.bodyText, partGroupId: planned.groupId, partIndex: part.index, partTotal: part.total }))
    if (input.taskId !== undefined && (recipients.length > 1 || bodies.length > 1)) {
      throw new Error('A task id can only be reused for one recipient and one body part')
    }
    const origin = input.origin ?? 'user'
    this.assertOutboundPolicy(origin)
    return { input, email, title, recipients, groupContexts: selectedGroupContexts, bodies, origin, ...(attachmentRecords ? { attachmentRecords } : {}), ...(sessionId ? { sessionId } : {}) }
  }

  private async executeTaskSend(plan: TaskSendPlan): Promise<SendTaskReceipt> {
    const client = this.requireClient()
    const { input, email, title, recipients, groupContexts, bodies, attachmentRecords, sessionId, origin } = plan
    const receipts: SendTaskReceipt[] = []
    for (const [recipientIndex, recipient] of recipients.entries()) {
      const groupContext = groupContexts[recipientIndex] as GroupContext
      const groupId = groupContext.groupIds[0]
      const boundGroupId = input.groupId?.trim() || undefined
      const relatedThread = this.findThread({
        taskId: input.taskId ?? '',
        from: recipient,
        ...(input.parentTaskId ? { parentTaskId: input.parentTaskId } : {}),
        ...(input.sessionKey ? { sessionKey: input.sessionKey } : {}),
        title,
        bodyText: input.bodyText,
      }, groupId)
      const sessionWorkspace = sessionId === undefined ? undefined : this.ctx.sessions.get(brandString<SessionId>(sessionId))?.header.cwd
      const groupWorkspace = boundGroupId === undefined ? undefined : await this.groupWorkspacePath(boundGroupId)
      const workspacePath = boundGroupId !== undefined
        ? relatedThread?.workspacePath || groupWorkspace || await this.defaultWorkspacePath()
        : input.workspacePath?.trim() || sessionWorkspace || await this.defaultWorkspacePath()
      const effectiveSessionKey = input.sessionKey?.trim() || relatedThread?.sessionKey
      const channel = relatedThread === undefined
        ? await this.ensureChannel({
            peer: recipient,
            title,
            workspacePath,
            groupId,
            ...(effectiveSessionKey ? { sessionKey: effectiveSessionKey } : {}),
          })
        : await this.ensureChannelForThread(relatedThread, workspacePath)
      const effectiveParentTaskId = input.parentTaskId?.trim()
        || (input.taskId === undefined ? relatedThread?.taskId : undefined)
      for (const body of bodies) {
        const taskOptions: Parameters<AampClient['sendTask']>[0] = {
          to: recipient,
          title,
          bodyText: body.bodyText,
        }
        if (input.taskId !== undefined) taskOptions.taskId = input.taskId
        if (effectiveSessionKey !== undefined) taskOptions.sessionKey = effectiveSessionKey
        if (effectiveParentTaskId !== undefined) taskOptions.parentTaskId = effectiveParentTaskId
        if (boundGroupId !== undefined) taskOptions.dispatchContext = { [AMI_GROUP_ID_CONTEXT]: boundGroupId }
        if (input.attachments !== undefined) taskOptions.attachments = input.attachments
        let receipt: { taskId: string; messageId: string }
        try {
          receipt = await client.sendTask(taskOptions)
        } catch (error) {
          const explained = explainSendFailure(error, { ...this.activationErrorInput(), recipient })
          if (bodies.length > 1) throw new Error(`${explained.message} Sent ${receipts.length} of ${bodies.length} parts before this failure; the series is incomplete and was not truncated.`)
          throw explained
        }
        const timestamp = now()
        await this.deliveries().put(receipt.messageId, {
          ownerEmail: email,
          ...(groupId ? { groupId } : {}),
          messageId: receipt.messageId,
          taskId: receipt.taskId,
          ...(effectiveParentTaskId ? { parentTaskId: effectiveParentTaskId } : {}),
          channelId: channel.channelId,
          intent: 'task.dispatch',
          mailbox: 'outbox',
          status: 'received',
          sendOrigin: origin,
          sessionId: channel.sessionId,
          ...(workspacePath ? { workspacePath } : {}),
          title,
          bodyText: body.bodyText,
          ...(attachmentRecords?.length ? { attachments: attachmentRecords } : {}),
          from: email,
          to: recipient,
          receivedAt: timestamp,
          updatedAt: timestamp,
        })
        await this.threads().put(receipt.taskId, {
          ownerEmail: email,
          ...(groupId ? { groupId } : {}),
          taskId: receipt.taskId,
          ...(effectiveParentTaskId ? { parentTaskId: effectiveParentTaskId } : {}),
          channelId: channel.channelId,
          channelKey: channel.channelKey,
          sessionId: channel.sessionId,
          peer: recipient,
          ...(effectiveSessionKey ? { sessionKey: effectiveSessionKey } : {}),
          ...(workspacePath ? { workspacePath } : {}),
          title,
          lastMessageAt: timestamp,
        })
        await this.channels().put(channel.channelId, { ...channel, lastMessageAt: timestamp })
        this.recordAampConversation(groupContext, {
          messageId: receipt.messageId,
          taskId: receipt.taskId,
          intent: 'task.dispatch',
          from: email,
          to: recipient,
          title,
          bodyText: body.bodyText,
          occurredAt: timestamp,
          channelId: channel.channelId,
          sessionId: channel.sessionId,
        })
        receipts.push({
          ...receipt,
          status: 'submitted',
          ...('partGroupId' in body ? { partGroupId: body.partGroupId, partIndex: body.partIndex, partTotal: body.partTotal } : {}),
        })
      }
    }
    return receipts.length === 1 ? receipts[0] as SendTaskReceipt : {
      ...receipts[0] as SendTaskReceipt,
      receipts,
    }
  }

  private sendApprovalMode(): SendApprovalMode {
    const mode = readConfig(this.config.sendApprovalMode)
    return mode === 'all' || mode === 'allowlisted' ? 'all' : 'none'
  }

  private assertOutboundPolicy(origin: NonNullable<SendTaskInput['origin']>): void {
    const decision = decideAgentInitiative({ level: this.agentInitiativeLevel(), origin })
    if (!decision.allowed) throw new Error(decision.reason ?? '当前主动性策略不允许发送这封邮件')
  }

  private agentInitiativeLevel(): import('./types.ts').AgentInitiativeLevel {
    return normalizeAgentInitiativeLevel(readConfig(this.config.agentInitiativeLevel), 2)
  }

  private inboundPermissionPreset(): string {
    switch (readConfig(this.config.inboundPermissionMode)) {
      case 'full': return 'danger-full-access'
      case 'workspace': return 'workspace-write'
      default: return 'workspace-write'
    }
  }

  private sendApprovalRequest(
    kind: SendApprovalRequest['kind'],
    from: string,
    recipients: string[],
    title: string,
    bodyText: string,
    attachments: SendTaskInput['attachments'],
  ): SendApprovalRequest {
    const mode = this.sendApprovalMode()
    const reason = mode === 'all' ? '当前发送策略要求所有邮件发送前审批。' : '当前邮件需要发送方审批。'
    return {
      requestId: `aamp-send-${randomUUID()}`,
      kind,
      from,
      recipients: [...recipients],
      title,
      bodyText,
      attachmentNames: attachments?.map(attachment => attachment.filename) ?? [],
      reason,
      expiresAt: new Date(Date.now() + SEND_APPROVAL_TTL_MS).toISOString(),
    }
  }

  private sendNeedsApproval(recipients: readonly string[]): boolean {
    void recipients
    return this.sendApprovalMode() === 'all'
  }

  private approvalDisplayReason(request: SendApprovalRequest): string {
    return [
      request.reason,
      `发件人：${request.from}`,
      `收件人：${request.recipients.join(', ')}`,
      `主题：${request.title}`,
      `正文：\n${request.bodyText}`,
      request.attachmentNames.length > 0 ? `附件：${request.attachmentNames.join(', ')}` : '附件：无',
    ].join('\n')
  }

  private nativeApprovalService(): NativeApprovalServiceLike | undefined {
    try {
      const context = this.ctx as Context & {
        get?: (name: string) => unknown
        approval?: NativeApprovalServiceLike
      }
      // Optional Cordis services must be resolved through ctx.get(). Reading
      // ctx.approval directly throws when the service is not injected.
      const service = typeof context.get === 'function'
        ? context.get('approval')
        : context.approval
      return service !== undefined && typeof (service as NativeApprovalServiceLike).request === 'function'
        ? service as NativeApprovalServiceLike
        : undefined
    } catch {
      return undefined
    }
  }

  private nativeApprovalCanPrompt(service: NativeApprovalServiceLike, agent: NonNullable<ToolRunContext['agent']>): boolean {
    try {
      const policy = service.overrideOf?.(agent.session) ?? service.config?.policy ?? 'ask'
      return policy !== 'never'
    } catch {
      return false
    }
  }

  private pendingSendMap(): Map<string, PendingSendEntry> {
    const self = this as unknown as { pendingSendApprovals?: Map<string, PendingSendEntry> }
    self.pendingSendApprovals ??= new Map<string, PendingSendEntry>()
    return self.pendingSendApprovals
  }

  private cancelPendingSendApprovals(reason: Error): void {
    const map = this.pendingSendMap()
    for (const entry of map.values()) entry.reject?.(reason)
    map.clear()
  }

  private createPendingSend(request: SendApprovalRequest, execute: () => Promise<PendingSendExecution>, waitForResult: boolean, recheck?: () => void): PendingSendQueue {
    const map = this.pendingSendMap()
    let resolve: ((value: PendingSendExecution) => void) | undefined
    let reject: ((reason: unknown) => void) | undefined
    const completion = waitForResult
      ? new Promise<PendingSendExecution>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise
        reject = rejectPromise
      })
      : undefined
    map.set(request.requestId, {
      request,
      state: 'pending',
      execute,
      ...(resolve ? { resolve } : {}),
      ...(reject ? { reject } : {}),
      ...(recheck ? { recheck } : {}),
    })
    const timer = setTimeout(() => {
      const current = map.get(request.requestId)
      if (current?.state === 'pending') {
        map.delete(request.requestId)
        current.reject?.(new Error('AAMP send approval request expired before it was decided'))
      }
    }, SEND_APPROVAL_TTL_MS)
    timer.unref?.()
    return { request, ...(completion ? { completion } : {}) }
  }

  private async gateSendApproval<T extends PendingSendExecution>(input: {
    request: SendApprovalRequest
    recipients: readonly string[]
    native?: NativeApprovalContext
    toolName: string
    recheck?: () => void
    execute: () => Promise<T>
  }): Promise<T | { status: 'pending-approval'; request: SendApprovalRequest }> {
    if (!this.sendNeedsApproval(input.recipients)) return input.execute()
    const service = this.nativeApprovalService()
    if (input.native !== undefined && service !== undefined && this.nativeApprovalCanPrompt(service, input.native.agent)) {
      let outcome: string
      const displayReason = this.approvalDisplayReason(input.request)
      try {
        outcome = await service.request({
          agent: input.native.agent,
          toolName: input.toolName,
          ...(input.native.callId !== undefined ? { callId: input.native.callId } : {}),
          reason: displayReason,
          displayReason: {
            zh: displayReason,
            en: displayReason,
          },
          ...(input.native.signal ? { signal: input.native.signal } : {}),
        })
      } catch (error) {
        throw new Error(`AAMP send approval failed: ${error instanceof Error ? error.message : String(error)}`)
      }
      if (outcome !== 'allowed-once') throw new Error(`AAMP send approval ${outcome}`)
      input.recheck?.()
      return input.execute()
    }
    const queued = this.createPendingSend(input.request, input.execute, input.native !== undefined, input.recheck)
    if (queued.completion !== undefined) return await queued.completion as T
    return { status: 'pending-approval', request: queued.request }
  }

  async listPendingSendApprovals(): Promise<SendApprovalRequest[]> {
    const map = this.pendingSendMap()
    const currentTime = Date.now()
    for (const [requestId, entry] of map) {
      if (entry.state === 'pending' && Date.parse(entry.request.expiresAt) <= currentTime) {
        map.delete(requestId)
        entry.reject?.(new Error('AAMP send approval request expired before it was decided'))
      }
    }
    return [...map.values()]
      .filter(entry => entry.state === 'pending')
      .map(entry => entry.request)
  }

  async approvePendingSend(requestId: string): Promise<PendingSendExecution> {
    const map = this.pendingSendMap()
    const entry = map.get(requestId)
    if (entry === undefined || Date.parse(entry.request.expiresAt) <= Date.now()) {
      map.delete(requestId)
      entry?.reject?.(new Error('AAMP send approval request expired before it was decided'))
      throw new Error('AAMP send approval request has expired or does not exist')
    }
    if (entry.state !== 'pending') throw new Error('AAMP send approval request is already being processed')
    entry.state = 'sending'
    try {
      entry.recheck?.()
      const result = await entry.execute()
      entry.resolve?.(result)
      return result
    } catch (error) {
      entry.reject?.(error)
      throw error
    } finally {
      map.delete(requestId)
    }
  }

  rejectPendingSend(requestId: string): void {
    const map = this.pendingSendMap()
    const entry = map.get(requestId)
    if (entry === undefined || Date.parse(entry.request.expiresAt) <= Date.now()) {
      map.delete(requestId)
      entry?.reject?.(new Error('AAMP send approval request expired before it was decided'))
      throw new Error('AAMP send approval request has expired or does not exist')
    }
    if (entry.state !== 'pending') throw new Error('AAMP send approval request is already being processed')
    map.delete(requestId)
    entry.reject?.(new Error('AAMP send approval was rejected by the user'))
  }

  /** Retry an outbound dispatch while keeping its AAMP task identity. */
  async retryTask(taskId: string): Promise<SendTaskResult> {
    await this.startPromise
    const email = this.requireConfiguredEmail()
    const original = [...this.deliveries().entries()]
      .map(([, record]) => record)
      .find(record => record.taskId === taskId && record.intent === 'task.dispatch' && record.from === email)
    if (!original) throw new Error(`No outbound AAMP task found for ${taskId}`)
    const attachments = original.attachments === undefined
      ? undefined
      : await readStoredAttachments(original.attachments, this.config.maxAttachmentBytes)
    return this.sendTask({
      taskId,
      to: original.to,
      title: original.title ?? taskId,
      bodyText: original.bodyText ?? '',
      ...(original.groupId ? { groupId: original.groupId } : {}),
      ...(attachments?.length ? { attachments } : {}),
    }, this.threads().get(taskId)?.sessionId)
  }

  /** Re-deliver a failed inbound dispatch into its existing dsh session. */
  async redispatchTask(taskId: string): Promise<void> {
    await this.startPromise
    const email = this.requireConfiguredEmail()
    const original = [...this.deliveries().entries()]
      .map(([, record]) => record)
      .find(record => record.taskId === taskId && record.intent === 'task.dispatch' && record.from !== email)
    if (!original) throw new Error(`No inbound AAMP task found for ${taskId}`)
    if (original.status !== 'failed' || !this.belongsToOwner(original.ownerEmail) || !this.senderIsAllowed(original.from, original)) {
      throw new Error('只能重试有执行权限的失败任务')
    }
    await this.dispatchInbound({
      protocolVersion: '1.1',
      taskId,
      messageId: original.messageId,
      intent: 'task.dispatch',
      ...(original.groupId ? { dispatchContext: { [AMI_GROUP_ID_CONTEXT]: original.groupId } } : {}),
      title: original.title ?? taskId,
      priority: 'normal',
      subject: original.title ?? taskId,
      bodyText: original.bodyText ?? '',
      from: original.from,
      to: original.to,
    }, original.attachments)
  }

  /** Send a result for an existing inbound task. */
  async sendReply(taskId: string, output: string, replySource: 'agent' | 'user' = 'user', attachments?: LocalAampAttachment[], approval?: NativeApprovalContext): Promise<SendReplyResult> {
    await this.startPromise
    const thread = this.threads().get(taskId)
    if (thread === undefined) {
      const original = this.ordinaryMailRecord(taskId)
      if (original === undefined) throw new Error(`No AAMP thread or regular mail is mapped for task ${taskId}`)
      if (replySource === 'agent') throw new Error('普通邮件只能由用户回复')
      const plan: OrdinaryReplyPlan = {
        email: this.requireConfiguredEmail(),
        taskId,
        output,
        original,
        ...(attachments ? { attachments, attachmentRecords: attachments.map(attachmentView) } : {}),
      }
      if (attachmentSize(attachments) > this.config.maxAttachmentBytes) {
        throw new Error(`AAMP attachments exceed ${this.config.maxAttachmentBytes} bytes`)
      }
      this.assertOutboundPolicy('user')
      const request = this.sendApprovalRequest('reply', plan.email, [original.from], original.title ?? '', output, attachments)
      return this.gateSendApproval({
        request,
        recipients: [original.from],
        toolName: 'mail_reply',
        execute: () => this.executeOrdinaryReply(plan),
      })
    }
    this.requireClient()
    const plan = await this.prepareReplySend(taskId, output, replySource, attachments)
    const request = this.sendApprovalRequest('reply', plan.email, [plan.thread.peer], plan.thread.title, output, attachments)
    return this.gateSendApproval({
      request,
      recipients: [plan.thread.peer],
      native: approval,
      toolName: 'aamp_reply',
      execute: () => this.executeReplySend(plan),
    })
  }

  private ordinaryMailRecord(taskId: string): DeliveryRecord | undefined {
    return [...this.deliveries().entries()]
      .map(([, record]) => record)
      .find(record => record.taskId === taskId && record.intent === 'mail.message' && (record.mailbox ?? 'inbox') === 'inbox' && this.belongsToOwner(record.ownerEmail))
  }

  private async executeOrdinaryReply(plan: OrdinaryReplyPlan): Promise<{ status: 'submitted' }> {
    const subject = plan.original.title?.trim() || '(无主题)'
    const replySubject = /^re\s*:/i.test(subject) ? subject : `Re: ${subject}`
    const transport = await this.mailTransport(plan.email)
    const sender = this.createImapClient(plan.email, transport)
    try {
      const messageId = await sender.sendRawMail({
        to: plan.original.from,
        subject: replySubject,
        text: plan.output,
        headers: {
          'In-Reply-To': plan.original.messageId,
          References: plan.original.messageId,
        },
        inReplyTo: plan.original.messageId,
        ...(plan.attachments?.length ? { attachments: plan.attachments } : {}),
      })
      const timestamp = now()
      await this.deliveries().put(this.deliveryKey(messageId, 'outbox'), {
        ownerEmail: plan.email,
        messageId,
        taskId: plan.taskId,
        intent: 'mail.message',
        mailbox: 'outbox',
        status: 'delivered',
        title: replySubject,
        bodyText: plan.output,
        replySource: 'user',
        ...(plan.attachmentRecords?.length ? { attachments: plan.attachmentRecords } : {}),
        from: plan.email,
        to: plan.original.from,
        receivedAt: timestamp,
        updatedAt: timestamp,
      })
      return { status: 'submitted' }
    } finally {
      sender.disconnect()
    }
  }

  private async prepareReplySend(taskId: string, output: string, replySource: 'agent' | 'user', attachments?: LocalAampAttachment[]): Promise<ReplySendPlan> {
    const email = this.requireConfiguredEmail()
    const thread = this.threads().get(taskId)
    if (!thread) throw new Error(`No AAMP thread is mapped for task ${taskId}`)
    if (thread.ownerEmail !== undefined && thread.ownerEmail.toLowerCase() !== email.toLowerCase()) throw new Error(`AAMP task ${taskId} belongs to another mailbox`)
    const groupContext = await this.authorizeThreadExchange(thread, email)
    if (attachmentSize(attachments) > this.config.maxAttachmentBytes) {
      throw new Error(`AAMP attachments exceed ${this.config.maxAttachmentBytes} bytes`)
    }
    const origin = replySource === 'agent' ? 'required' : 'user'
    this.assertOutboundPolicy(origin)
    const attachmentRecords = attachments?.map(attachmentView)
    return { email, taskId, output, replySource, thread, groupContext, ...(attachments ? { attachments } : {}), ...(attachmentRecords ? { attachmentRecords } : {}) }
  }

  private async executeReplySend(plan: ReplySendPlan): Promise<{ status: 'submitted' }> {
    const { email, taskId, output, replySource, attachments, attachmentRecords, thread, groupContext } = plan
    await this.requireClient().sendResult({
      to: thread.peer,
      taskId,
      status: 'completed',
      output,
      ...(attachments?.length ? { attachments } : {}),
    })
    const timestamp = now()
    const messageId = randomUUID()
    await this.deliveries().put(messageId, {
      ownerEmail: email,
      groupId: thread.groupId ?? groupContext.groupIds[0],
      messageId,
      taskId,
      ...(thread.channelId ? { channelId: thread.channelId } : {}),
      intent: 'task.result',
      mailbox: 'outbox',
      status: 'delivered',
      resultStatus: 'completed',
      replySource,
      sendOrigin: replySource === 'agent' ? 'required' : 'user',
      output,
      ...(attachmentRecords?.length ? { attachments: attachmentRecords } : {}),
      sessionId: thread.sessionId,
      from: email,
      to: thread.peer,
      receivedAt: timestamp,
      updatedAt: timestamp,
    })
    await this.threads().update(taskId, current => ({ ...current, lastMessageAt: timestamp }))
    if (thread.channelId) {
      const channel = this.channels().get(thread.channelId)
      if (channel) await this.channels().put(thread.channelId, { ...channel, lastMessageAt: timestamp })
    }
    this.recordAampConversation(groupContext, {
      messageId,
      taskId,
      intent: 'task.result',
      from: email,
      to: thread.peer,
      output,
      occurredAt: timestamp,
      channelId: thread.channelId,
      sessionId: thread.sessionId,
    })
    return { status: 'submitted' }
  }

  /** Reconcile historical JMAP mail after the SDK's in-memory bootstrap. */
  async reconcileRecentEmails(): Promise<number> {
    await this.startPromise
    const count = await this.reconcileHistorical(this.requireClient())
    await this.groupClient?.refresh()
    return count
  }

  /** Validate a mailbox without changing the active account or local state. */
  async validateMailbox(input: {
    email: string
    mailProvider?: MailProvider
    password?: string
    accessToken?: string
    authMode?: MailAuthMode
    receiveProtocol?: MailReceiveProtocol
    baseUrl?: string
    smtpHost?: string
    smtpPort?: number
    imapHost?: string
    imapPort?: number
    imapSecure?: boolean
  }): Promise<void> {
    const email = input.email.trim().toLowerCase()
    const transport = await this.mailTransport(email, {
      provider: input.mailProvider,
      useConfiguredEndpoints: input.mailProvider === undefined,
      baseUrl: input.baseUrl,
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      imapHost: input.imapHost,
      imapPort: input.imapPort,
      imapSecure: input.imapSecure,
      receiveProtocol: input.receiveProtocol,
      authMode: input.authMode,
    })
    const authMode = input.authMode === 'password' || input.authMode === 'oauth2'
      ? input.authMode
      : transport.authMode
    const secret = authMode === 'oauth2' ? input.accessToken : input.password
    if (!email || !secret) throw new Error(authMode === 'oauth2' ? 'Mailbox email and OAuth access token are required' : 'Mailbox email and password are required')
    const configuredBaseUrl = transport.baseUrl
    const configuredSmtpHost = transport.smtpHost
    const receiveProtocol = transport.receiveProtocol
    const configuredImapHost = transport.imapHost
    const useImap = receiveProtocol === 'imap' || (receiveProtocol === 'auto' && !configuredBaseUrl && configuredImapHost !== '')
    if (!configuredSmtpHost || (useImap ? !configuredImapHost : !configuredBaseUrl)) throw new Error(useImap ? 'Mailbox IMAP host and SMTP host must be configured' : 'Mailbox JMAP URL and SMTP host must be configured')
    if (!useImap && authMode === 'oauth2') throw new Error('OAuth mailbox validation currently requires IMAP receive')
    const smtpHost = configuredSmtpHost
    const smtpPort = transport.smtpPort
    const preflightError = !useImap ? await preflightBaseUrl(transport.baseUrl) : undefined
    if (preflightError !== undefined) throw new Error(preflightError)
    const auth: MailboxAuth = { mode: authMode, value: secret }
    if (auth.mode === 'oauth2') await this.verifyOAuthMailboxIdentity(email, auth.value)
    if (!useImap && auth.mode === 'password') {
      await verifyJmapMailboxIdentity(transport.baseUrl, email, secret)
    }
    const client: RuntimeAampClient = useImap
      ? new ImapAampClient({
        email,
        smtpHost,
        smtpPort,
        imapHost: configuredImapHost,
        imapPort: transport.imapPort,
        imapSecure: transport.imapSecure,
        imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
        tlsRejectUnauthorized: this.config.tlsRejectUnauthorized,
        reconnectInterval: this.config.reconnectIntervalMs,
        auth: async () => auth,
      })
      : new AampClientImpl({
        email,
        mailboxToken: Buffer.from(`${email}:${secret}`).toString('base64'),
        baseUrl: transport.baseUrl,
        httpSendBaseUrl: '',
        smtpHost,
        smtpPort,
        smtpPassword: secret,
        rejectUnauthorized: this.config.tlsRejectUnauthorized,
        reconnectInterval: this.config.reconnectIntervalMs,
        forceHttpSend: false,
        persistSentCopy: false,
      })
    try {
      if (useImap) {
        const imap = client as ImapAampClient
        if (!await imap.verifySmtp() || !await imap.verifyImap()) throw new Error('Mailbox SMTP or IMAP authentication failed')
      } else {
        await client.connect()
        if (!await client.verifySmtp()) throw new Error('SMTP mailbox authentication failed')
      }
    } finally {
      client.disconnect()
    }
  }

  private runtimeConfigSnapshot(): Record<string, unknown> {
    return Object.fromEntries(Object.entries(this.config).map(([key, value]) => [key, readConfig(value as unknown)]))
  }

  private async updateRuntimeConfig(changes: Record<string, unknown>): Promise<void> {
    if (Object.keys(changes).length === 0) return
    const requiresActivation = Object.keys(changes).some(key => !LIVE_ONLY_CONFIG_KEYS.has(key))
    const settings = this.ctx.get('settings', false) as unknown as { update(namespace: string, patch: Record<string, unknown>): Promise<void> } | undefined
    if (settings?.update !== undefined) {
      // Settings updates are written to the active profile patch before the
      // loader reconciles the adapter. Runtime-only fiber updates disappear
      // on restart and leave the profile with an empty mailbox identity.
      const previousQueue = this.activationQueue
      await settings.update(CONFIG_NAMESPACE, changes)
      // The loader applies volatile settings asynchronously. Wait for the
      // activation scheduled by loader/volatile-update before reporting the
      // save as complete, so the next request observes the new runtime.
      if (!requiresActivation) return
      if (this.activationQueue === previousQueue) void this.scheduleActivation()
      await this.activationQueue
      return
    }

    // Keep a runtime fallback for hosts that do not mount dsh-settings. The
    // normal web profile has dsh-settings and therefore takes the durable path.
    const result = this.ctx.fiber.update({ ...this.runtimeConfigSnapshot(), ...changes })
    if (result !== undefined && typeof (result as PromiseLike<unknown>).then === 'function') await result
    if (requiresActivation) await this.scheduleActivation()
  }

  private async activeSettingsView(workspacePath?: string): Promise<Record<string, unknown>> {
    const active = this.ctx.get('aamp', false) as unknown as { settingsView?: (path?: string) => Promise<Record<string, unknown>> } | undefined
    if (active?.settingsView !== undefined) return active.settingsView(workspacePath)
    return this.settingsView(workspacePath)
  }

  private async settingsView(workspacePathOverride?: string): Promise<Record<string, unknown>> {
    await this.startPromise
    const passwordRef = readTextConfig(this.config.passwordRef)
    const oauthTokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
    let passwordConfigured = false
    let passwordWritable = false
    let oauthAuthorized = false
    try {
      const password = await this.ctx.credentials.describe(credentialRef(passwordRef))
      passwordConfigured = password.configured
      passwordWritable = password.writable
    } catch {
      passwordWritable = false
    }
    try {
      oauthAuthorized = Boolean(await this.ctx.credentials.resolve(credentialRef(oauthTokenRef)))
    } catch {
      oauthAuthorized = false
    }
    return {
      email: readConfig(this.config.email) ?? '',
      mailProvider: this.mailProvider(),
      mailAuthMode: this.mailAuthMode(),
      mailReceiveProtocol: this.mailReceiveProtocol(),
      baseUrl: readTextConfig(this.config.baseUrl),
      smtpHost: readTextConfig(this.config.smtpHost),
      smtpPort: readConfig(this.config.smtpPort),
      imapHost: readTextConfig(this.config.imapHost),
      imapPort: readConfig(this.config.imapPort),
      imapSecure: readConfig(this.config.imapSecure),
      imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
      workspacePath: workspacePathOverride ?? this.defaultWorkspacePathSync() ?? '',
      sendApprovalMode: this.sendApprovalMode(),
      agentInitiativeLevel: this.agentInitiativeLevel(),
      inboundPermissionMode: readConfig(this.config.inboundPermissionMode) ?? 'workspace',
      defaultReply: readConfig(this.config.defaultReply) ?? '',
      passwordConfigured,
      passwordWritable,
      oauthAuthorized,
    }
  }

  private async updateSettings(input: AampSettingsUpdateInput): Promise<Record<string, unknown>> {
    await this.startPromise
    const currentEmail = this.ownerEmail() ?? ''
    const email = input.email === undefined ? currentEmail : normalizeMailbox(input.email)
    const provider = input.mailProvider ?? this.mailProvider()
    const authMode = input.mailAuthMode ?? this.mailAuthMode()
    const receiveProtocol = input.mailReceiveProtocol ?? this.mailReceiveProtocol()
    const password = input.password?.trim() ?? ''
    const accountChanged = email !== currentEmail
    const shouldValidate = input.validate === true
    if (shouldValidate && accountChanged && !password) throw new Error('切换邮箱时需要输入密码或授权码')
    if (shouldValidate && password) {
      await this.validateMailbox({
        email,
        mailProvider: provider,
        password,
        authMode: authMode === 'oauth2' ? 'oauth2' : 'password',
        receiveProtocol,
        ...(input.baseUrl?.trim() ? { baseUrl: input.baseUrl.trim() } : {}),
        ...(input.smtpHost?.trim() ? { smtpHost: input.smtpHost.trim() } : {}),
        ...(input.smtpPort === null ? {} : input.smtpPort === undefined ? {} : { smtpPort: input.smtpPort }),
        ...(input.imapHost?.trim() ? { imapHost: input.imapHost.trim() } : {}),
        ...(input.imapPort === undefined ? {} : { imapPort: input.imapPort }),
        ...(input.imapSecure === undefined ? {} : { imapSecure: input.imapSecure }),
      })
      await this.ctx.credentials.set(credentialRef(this.config.passwordRef), password)
    }
    if (accountChanged) {
      const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
      await this.ctx.credentials.unset(credentialRef(tokenRef))
    }
    const workspacePath = input.workspacePath?.trim() || this.defaultWorkspacePathSync()
    if (input.workspacePath !== undefined && input.workspacePath.trim()) {
      await this.setDefaultWorkspace(input.workspacePath)
    }
    const configChanges: Record<string, unknown> = {
      email,
      mailProvider: provider,
      mailAuthMode: authMode,
      mailReceiveProtocol: receiveProtocol,
      baseUrl: input.baseUrl === undefined ? readTextConfig(this.config.baseUrl) : input.baseUrl.trim(),
      smtpHost: input.smtpHost === undefined ? readTextConfig(this.config.smtpHost) : input.smtpHost.trim(),
      smtpPort: input.smtpPort === null ? undefined : input.smtpPort === undefined ? readConfig(this.config.smtpPort) : input.smtpPort,
      imapHost: input.imapHost === undefined ? readTextConfig(this.config.imapHost) : input.imapHost.trim(),
      imapPort: input.imapPort === undefined ? readConfig(this.config.imapPort) : input.imapPort,
      imapSecure: input.imapSecure === undefined ? readConfig(this.config.imapSecure) : input.imapSecure,
      imapMailbox: input.imapMailbox === undefined ? readTextConfig(this.config.imapMailbox) : input.imapMailbox.trim(),
      ...(input.workspacePath?.trim() ? { workspacePath } : {}),
      sendApprovalMode: input.sendApprovalMode ?? this.sendApprovalMode(),
      agentInitiativeLevel: input.agentInitiativeLevel ?? this.agentInitiativeLevel(),
      inboundPermissionMode: input.inboundPermissionMode ?? readConfig(this.config.inboundPermissionMode),
      defaultReply: input.defaultReply ?? readConfig(this.config.defaultReply) ?? '',
    }
    const currentConfig = this.runtimeConfigSnapshot()
    const effectiveChanges = Object.fromEntries(
      Object.entries(configChanges).filter(([key, value]) => !Object.is(currentConfig[key], value)),
    )
    await this.updateRuntimeConfig(effectiveChanges)
    return this.activeSettingsView(workspacePath)
  }

  private async logoutMailbox(): Promise<Record<string, unknown>> {
    await this.startPromise
    await this.ctx.credentials.unset(credentialRef(this.config.passwordRef))
    const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
    await this.ctx.credentials.unset(credentialRef(tokenRef))
    const workspacePath = this.defaultWorkspacePathSync()
    await this.updateRuntimeConfig({ email: '', mailAuthMode: 'auto', mailReceiveProtocol: 'auto' })
    return this.activeSettingsView(workspacePath)
  }

  /** Validate the currently configured mailbox without changing account state. */
  async validateConfiguredMailbox(): Promise<void> {
    await this.startPromise
    const email = this.requireConfiguredEmail()
    const auth = await this.mailboxAuth()
    const transport = await this.mailTransport(email)
    await this.validateMailbox({
      email,
      ...(auth.mode === 'oauth2' ? { accessToken: auth.value, authMode: 'oauth2' as const } : { password: auth.value, authMode: 'password' as const }),
      receiveProtocol: transport.receiveProtocol,
      baseUrl: transport.baseUrl || undefined,
      smtpHost: transport.smtpHost || undefined,
      smtpPort: transport.smtpPort,
      imapHost: transport.imapHost || undefined,
      imapPort: transport.imapPort,
      imapSecure: transport.imapSecure,
    })
    // Validation uses a temporary SMTP/IMAP client. Keep the active client
    // state in sync when the running mailbox was already healthy; otherwise a
    // stale error from an earlier reconnect can overwrite the successful
    // validation result in the panel.
    if (this.client?.isConnected() === true && this.smtpReady && this.receiveReady) {
      this.connectionState = 'connected'
      this.lastError = undefined
    }
  }

  /** Return the current mailbox and local-agent status for the dsh panel. */
  statusView(): AampStatusView {
    const connected = this.client?.isConnected() === true
    // A transient probe error can arrive after the mailbox has recovered.
    // Report the live transport state instead of retaining that stale error.
    const healthy = connected && this.smtpReady && this.receiveReady
    return {
      email: readConfig(this.config.email),
      mailProvider: this.mailProvider(),
      mailAuthMode: this.mailAuthMode(),
      mailReceiveProtocol: this.mailReceiveProtocol(),
      connected,
      connectionState: healthy ? 'connected' : this.connectionState,
      ...(!healthy && this.lastError ? { lastError: this.lastError } : {}),
      directoryState: this.directoryState,
      ...(() => {
        const manifest = this.groupResolver?.manifestInfo?.() ?? { source: 'none' as const }
        return {
          groupDirectorySource: manifest.source,
          ...(manifest.version === undefined ? {} : { groupManifestVersion: manifest.version }),
        }
      })(),
      ...(this.directoryDetail ? { directoryDetail: this.directoryDetail } : {}),
      workspacePath: this.defaultWorkspacePathSync(),
      agentPreset: this.config.agentPreset,
      defaultReply: readConfig(this.config.defaultReply) ?? '',
      sendApprovalMode: this.sendApprovalMode(),
      agentInitiativeLevel: this.agentInitiativeLevel(),
      mailCapabilities: {
        authentication: this.smtpReady || this.receiveReady,
        sending: this.smtpReady,
        receiving: this.receiveReady,
        aamp: this.smtpReady && this.receiveReady && connected,
      },
    }
  }

  async listScheduledTasks(): Promise<ScheduledTaskView[]> {
    await this.startPromise
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    const catalog = schedule === undefined ? [] : await this.hostScheduleCatalog(schedule)
    return this.scheduledTaskRecords()
      .filter(task => task.retired !== true)
      .map(task => ({
        ...task,
        scheduleStatus: task.scheduleId === undefined
          ? 'missing' as const
          : catalog.find(item => item.id === task.scheduleId)?.status === 'active'
            ? 'active' as const
            : 'inactive' as const,
      }))
      .sort((left, right) => left.title.localeCompare(right.title))
  }

  async createScheduledTask(input: { title?: string; prompt: string; time: string; intervalDays: number; enabled?: boolean }): Promise<ScheduledTaskView> {
    await this.startPromise
    const prompt = input.prompt.trim()
    if (!prompt) throw new Error('Scheduled task prompt is required')
    const time = normalizeScheduleTime(input.time, '')
    if (!time) throw new Error('Scheduled task time must be HH:mm')
    const intervalDays = normalizeIntervalDays(input.intervalDays, 0)
    if (intervalDays < 1) throw new Error('Scheduled task intervalDays must be between 1 and 3650')
    const taskId = `scheduled-${randomUUID()}`
    const timestamp = now()
    const owner = this.ownerEmail()
    const groupContext = owner && this.groupDirectoryConfigured() ? await this.groupResolver.resolve(owner).catch(() => undefined) : undefined
    await this.scheduledTasks().put(taskId, {
      ...(owner ? { ownerEmail: owner } : {}),
      ...(groupContext?.groupIds[0] ? { groupId: groupContext.groupIds[0] } : {}),
      taskId,
      title: (input.title?.trim() || '定时任务').slice(0, 120),
      prompt,
      time,
      intervalDays,
      timeZone: DEFAULT_CONFIG.scheduleTimeZone,
      enabled: input.enabled ?? true,
      lastStatus: 'never',
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    const created = this.scheduledTasks().get(taskId)
    if (created === undefined) throw new Error('Scheduled task was not persisted')
    await this.ensureScheduledTask(created)
    return this.getScheduledTaskView(taskId)
  }

  async updateScheduledTask(taskId: string, input: { title?: string; prompt?: string; time?: string; intervalDays?: number; enabled?: boolean }): Promise<ScheduledTaskView> {
    await this.startPromise
    const current = this.requireScheduledTask(taskId)
    const prompt = input.prompt === undefined ? current.prompt : input.prompt.trim()
    if (!prompt) throw new Error('Scheduled task prompt is required')
    const time = input.time === undefined ? current.time : normalizeScheduleTime(input.time, '')
    if (!time) throw new Error('Scheduled task time must be HH:mm')
    const intervalDays = input.intervalDays === undefined ? current.intervalDays : normalizeIntervalDays(input.intervalDays, 0)
    if (intervalDays < 1) throw new Error('Scheduled task intervalDays must be between 1 and 3650')
    const next: ScheduledTaskRecord = {
      ...current,
      title: (input.title?.trim() || current.title).slice(0, 120),
      prompt,
      time,
      intervalDays,
      enabled: input.enabled ?? current.enabled,
      updatedAt: now(),
    }
    await this.scheduledTasks().put(taskId, next)
    await this.ensureScheduledTask(next)
    return this.getScheduledTaskView(taskId)
  }

  async deleteScheduledTask(taskId: string): Promise<void> {
    await this.startPromise
    await this.withScheduledTaskLock(async () => {
      const task = this.requireScheduledTask(taskId)
      await this.deleteHostSchedule(task)
      await this.scheduledTasks().delete(task.taskId)
    })
  }

  private requireScheduledTask(taskId: string): ScheduledTaskRecord {
    const task = this.scheduledTasks().get(taskId)
    if (task === undefined || !taskOwnerMatches(task.ownerEmail, this.ownerEmail())) throw new Error(`Scheduled task not found: ${taskId}`)
    return task
  }

  private async getScheduledTaskView(taskId: string): Promise<ScheduledTaskView> {
    const task = this.requireScheduledTask(taskId)
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    const record = task.scheduleId === undefined || schedule === undefined
      ? undefined
      : await this.findHostSchedule(schedule, task.scheduleId)
    return {
      ...task,
      scheduleStatus: task.scheduleId === undefined ? 'missing' : record?.status === 'active' ? 'active' : 'inactive',
    }
  }

  private async scheduledTaskGate(taskId: string): Promise<Record<string, unknown>> {
    let due = false
    let runId = scheduledTaskRunId(taskId, scheduleLocalDate(new Date(), DEFAULT_SCHEDULE_TIME_ZONE))
    let reason = 'waiting'
    await this.withScheduledTaskLock(async () => {
      const task = await this.syncTaskClock(this.requireScheduledTask(taskId))
      const currentDate = scheduleLocalDate(new Date(), task.timeZone)
      const decision = decideScheduledTaskGate({
        taskId,
        enabled: task.enabled,
        lastStatus: task.lastStatus,
        lastRunId: task.lastRunId,
        lastRunDate: task.lastRunDate,
        lastRunAt: task.lastRunAt,
        updatedAt: task.updatedAt,
        failureCount: task.failureCount,
        nextRetryAt: task.nextRetryAt,
        currentDate,
        intervalDays: task.intervalDays,
        nowMs: Date.now(),
      })
      runId = decision.runId
      reason = decision.reason
      if (!decision.due) return
      await this.scheduledTasks().update(taskId, current => {
        const again = decideScheduledTaskGate({
          taskId,
          enabled: current.enabled,
          lastStatus: current.lastStatus,
          lastRunId: current.lastRunId,
          lastRunDate: current.lastRunDate,
          lastRunAt: current.lastRunAt,
          updatedAt: current.updatedAt,
          failureCount: current.failureCount,
          nextRetryAt: current.nextRetryAt,
          currentDate,
          intervalDays: current.intervalDays,
          nowMs: Date.now(),
        })
        if (!again.due) return current
        due = true
        runId = again.runId
        reason = again.reason
        const triggeredAt = new Date().toISOString()
        return {
          ...current,
          lastRunId: again.runId,
          ...(again.reason === 'calendar' ? { lastRunAt: triggeredAt } : {}),
          lastStatus: 'running',
          lastError: undefined,
          updatedAt: now(),
        }
      })
    })
    const latest = this.requireScheduledTask(taskId)
    return {
      taskId,
      due,
      runId,
      reason,
      currentDate: scheduleLocalDate(new Date(), latest.timeZone),
      intervalDays: latest.intervalDays,
      time: latest.time,
      timeZone: latest.timeZone,
      workspacePath: latest.workspacePath ?? this.defaultWorkspacePathSync(),
      previousRunAt: latest.lastRunAt,
      previousSummary: latest.lastSummary,
      nextRunAt: latest.nextRunAt,
    }
  }

  private async completeScheduledTask(taskId: string, runId: string, status: 'completed' | 'failed', summary?: string, error?: string): Promise<void> {
    await this.withScheduledTaskLock(async () => {
      const task = await this.syncTaskClock(this.requireScheduledTask(taskId))
      if (task.lastRunId !== runId) return
      if (status === 'completed') {
        const currentDate = scheduleLocalDate(new Date(), task.timeZone)
        const baseRunId = scheduledTaskRunId(taskId, currentDate)
        await this.scheduledTasks().update(taskId, current => {
          const { nextRetryAt: _nextRetryAt, unfinishedDeliveryMessageId: _unfinished, deliveryOpenedAt: _opened, lastError: _lastError, ...rest } = current
          return {
            ...rest,
            lastRunId: baseRunId,
            lastRunAt: current.lastRunAt ?? now(),
            lastRunDate: currentDate,
            lastStatus: 'completed',
            failureCount: 0,
            ...(summary?.trim() ? { lastSummary: truncateReportText(summary, 12000) } : {}),
            updatedAt: now(),
          }
        })
        return
      }
      await this.recordScheduledFailure(taskId, error?.trim() || summary?.trim() || 'scheduled task failed')
    })
    this.armRetryTimer()
  }

  private async statusReport(): Promise<AampStatusView> {
    await this.startPromise
    let credentialConfigured = false
    let oauthCredentialConfigured = false
    try {
      const credential = await this.ctx.credentials.resolve(credentialRef(this.config.passwordRef))
      credentialConfigured = Boolean(credential?.value)
    } catch {
      credentialConfigured = false
    }
    try {
      const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
      oauthCredentialConfigured = Boolean((await this.ctx.credentials.resolve(credentialRef(tokenRef)))?.value)
    } catch {
      oauthCredentialConfigured = false
    }
    const groupContext = this.groupDirectoryConfigured() ? this.groupResolver.resolveCached() : undefined
    const sharedMemoryStatus = await this.sharedMemory.probe()
    return {
      ...this.statusView(),
      passwordRef: this.config.passwordRef,
      credentialConfigured,
      oauthCredentialConfigured,
      maxSingleBodyBytes: AAMP_MAX_SINGLE_BODY_BYTES,
      maxBodyParts: AAMP_MAX_PARTS,
      allowedSenders: this.allowedSenderList(),
      ...(groupContext ? { groupIds: groupContext.groupIds, groupNames: groupContext.groupNames } : {}),
      sharedMemoryConfigured: sharedMemoryStatus.configured,
      sharedMemoryConnected: sharedMemoryStatus.connected,
      sharedMemoryUserUrl: DEFAULT_SHARED_MEMORY_USER_URL,
      sharedMemoryDashboardUrl: readConfig(this.config.sharedMemoryDashboardUrl),
      sharedMemoryPending: this.sharedMemoryPendingCount(),
      ...(sharedMemoryStatus.error ? { sharedMemoryError: sharedMemoryStatus.error } : {}),
    }
  }

  directoryView(): AampDirectoryView {
    return {
      agents: this.directoryCache,
      available: this.directoryState === 'ready',
      source: this.directoryState === 'ready' ? 'live' : 'cache',
      ...(this.directoryDetail ? { detail: this.directoryDetail } : {}),
    }
  }

  /** Return a compact task view assembled from the durable delivery and thread tables. */
  async listTasks(): Promise<AampTaskView[]> {
    await this.startPromise
    const email = readConfig(this.config.email)?.trim().toLowerCase()
    const groupContext = email === undefined || !this.groupDirectoryConfigured()
      ? undefined
      : await this.groupResolver.resolve(email).catch(error => {
          this.ctx.logger.warn(`aamp: task list group directory unavailable (${String(error)})`)
          return undefined
        })
    const visibleGroupIds = new Set(groupContext?.groupIds ?? (this.groupDirectoryConfigured() ? [] : this.localActiveGroups().map(group => group.groupId)))
    const groupVisible = (groupId: string | undefined): boolean => groupId === undefined ? true : visibleGroupIds.has(groupId)
    const records = [...this.deliveries().entries()]
      .map(([, record]) => record)
      .filter(record => groupVisible(record.groupId))
      .filter(record => email !== undefined && (record.ownerEmail?.toLowerCase() === email || (record.ownerEmail === undefined && (record.from.toLowerCase() === email || record.to.toLowerCase() === email))))
    const threads = [...this.threads().entries()]
      .map(([, thread]) => thread)
      .filter(thread => groupVisible(thread.groupId))
      .filter(thread => email !== undefined && (thread.ownerEmail?.toLowerCase() === email || thread.ownerEmail === undefined))
    const visibleTaskIds = new Set(records
      .filter(record => {
        if (record.intent !== 'task.dispatch' && record.intent !== 'mail.message') return false
        const mailbox = record.mailbox ?? (record.from.toLowerCase() === email ? 'outbox' : 'inbox')
        return mailbox === 'outbox' ? record.from.toLowerCase() === email : record.to.toLowerCase() === email
      })
      .map(record => record.taskId))
    const deliveriesByTask = new Map<string, DeliveryRecord[]>()
    for (const record of records) {
      const taskRecords = deliveriesByTask.get(record.taskId)
      if (taskRecords) taskRecords.push(record)
      else deliveriesByTask.set(record.taskId, [record])
    }
    const grouped = new Map<string, AampTaskView>()
    for (const record of records) {
      if (!visibleTaskIds.has(record.taskId) || record.intent === 'task.dispatch.part' || record.intent === 'task.ack') continue
      const storedThread = this.threads().get(record.taskId)
      const thread = storedThread !== undefined && groupVisible(storedThread.groupId) ? storedThread : undefined
      const channel = thread ? this.channelForThread(thread) : undefined
      const channelId = record.channelId ?? thread?.channelId ?? channel?.channelId ?? channelIdFor(channelKeyFor(record.from === email ? record.to : record.from, record.title ?? thread?.title ?? record.taskId, thread?.sessionKey, thread?.groupId ?? record.groupId))
      const mailbox = record.mailbox ?? (record.from === readConfig(this.config.email) ? 'outbox' : 'inbox')
      const direction = mailbox === 'inbox' ? 'inbound' : 'outbound'
      if (!hasDisplayContent(record)) continue
      const message: AampTaskMessage = {
        messageId: record.messageId,
        intent: record.intent,
        mailbox,
        direction,
        from: record.from,
        to: record.to,
        ...(record.title ? { title: record.title } : {}),
        ...(record.bodyText ? { bodyText: record.bodyText } : {}),
        ...(record.output ? { output: record.output } : {}),
        ...(record.question ? { question: record.question } : {}),
        ...(mailbox === 'inbox' && !record.sessionId && record.status === 'delivered' && record.intent !== 'mail.message' ? { receiveOnly: true } : {}),
        ...(record.intent === 'mail.message' && mailbox === 'inbox' ? { canReply: true } : {}),
        ...(record.blockedReason ? { blockedReason: record.blockedReason } : {}),
        ...(record.error ? { error: record.error } : {}),
        ...(record.attachments?.length ? { attachments: record.attachments } : {}),
        ...(record.replySource ? { replySource: record.replySource } : {}),
        status: record.resultStatus ?? record.status,
        timestamp: record.receivedAt,
      }
      const current = grouped.get(record.taskId)
      if (current) {
        current.messages.push(message)
        if (!current.folders.includes(mailbox)) current.folders.push(mailbox)
        if (compareTimestampDescending(record.receivedAt, current.lastMessageAt) < 0) current.lastMessageAt = record.receivedAt
        if (record.title && current.title === record.taskId) current.title = record.title
        continue
      }
      grouped.set(record.taskId, {
        taskId: record.taskId,
        channelId,
        ...(channel?.title || thread?.title ? { channelTitle: channel?.title ?? thread?.title } : {}),
        title: record.title ?? thread?.title ?? record.taskId,
        peer: direction === 'outbound' ? record.to : record.from,
        direction,
        folders: [mailbox],
        status: 'pending',
        ...(record.sessionId ? { sessionId: record.sessionId } : thread?.sessionId ? { sessionId: thread.sessionId } : {}),
        ...(thread?.sessionKey ? { sessionKey: thread.sessionKey } : {}),
        ...(thread?.workspacePath ? { workspacePath: thread.workspacePath } : {}),
        ...(record.sessionId ? { sessionState: this.sessionState(record.sessionId) } : thread?.sessionId ? { sessionState: this.sessionState(thread.sessionId) } : {}),
        lastMessageAt: record.receivedAt,
        messages: [message],
        ...(record.groupId ?? thread?.groupId ? { groupId: record.groupId ?? thread?.groupId } : {}),
      })
    }
    for (const thread of threads) {
      if (!visibleTaskIds.has(thread.taskId)) continue
      if (grouped.has(thread.taskId)) continue
      grouped.set(thread.taskId, {
        taskId: thread.taskId,
        channelId: thread.channelId ?? channelIdFor(thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey, thread.groupId)),
        ...(this.channelForThread(thread)?.title ? { channelTitle: this.channelForThread(thread)?.title } : {}),
        title: thread.title,
        peer: thread.peer,
        direction: 'outbound',
        folders: ['outbox'],
        status: 'pending',
        sessionId: thread.sessionId,
        ...(thread.sessionKey ? { sessionKey: thread.sessionKey } : {}),
        ...(thread.workspacePath ? { workspacePath: thread.workspacePath } : {}),
        sessionState: this.sessionState(thread.sessionId),
        lastMessageAt: thread.lastMessageAt,
        messages: [],
        ...(thread.groupId ? { groupId: thread.groupId } : {}),
      })
    }
    for (const task of grouped.values()) {
      task.status = taskStatus(deliveriesByTask.get(task.taskId) ?? [])
      task.direction = task.folders.includes('inbox') && !task.folders.includes('outbox') ? 'inbound' : 'outbound'
      if (task.sessionId !== undefined) task.sessionState = this.sessionState(task.sessionId)
      task.messages.sort((left, right) => compareTimestampDescending(left.timestamp, right.timestamp))
    }
    return [...grouped.values()].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
  }

  private sessionState(sessionId: string): AampSessionState {
    const id = brandString<SessionId>(sessionId)
    const agent = (this.ctx.agents as AgentRegistry).get(id)
    if (agent !== undefined) return agent.status === 'running' ? 'running' : 'idle'
    return this.ctx.sessions.get(id) === undefined ? 'stored' : 'idle'
  }

  private mailProvider(): MailProvider {
    const value = readConfig(this.config.mailProvider)
    return value === 'gmail' || value === 'qq' || value === 'wecom' || value === 'generic' ? value : 'auto'
  }

  private mailAuthMode(): MailAuthMode {
    const value = readConfig(this.config.mailAuthMode)
    return value === 'password' || value === 'oauth2' ? value : 'auto'
  }

  private mailReceiveProtocol(): MailReceiveProtocol {
    const value = readConfig(this.config.mailReceiveProtocol)
    return value === 'jmap' || value === 'imap' ? value : 'auto'
  }

  private async oauthClientSecret(): Promise<string | undefined> {
    const ref = readTextConfig(this.config.oauthClientSecretRef)
    if (!ref) return undefined
    const value = await this.ctx.credentials.resolve(credentialRef(ref))
    return value?.value || undefined
  }

  private async mailTransport(email: string, overrides: {
    provider?: MailProvider
    useConfiguredEndpoints?: boolean
    baseUrl?: string
    smtpHost?: string
    smtpPort?: number
    imapHost?: string
    imapPort?: number
    imapSecure?: boolean
    receiveProtocol?: MailReceiveProtocol
    authMode?: MailAuthMode
  } = {}): Promise<ResolvedMailTransport> {
    const useConfiguredEndpoints = overrides.useConfiguredEndpoints !== false
    return resolveMailTransport({
      email,
      provider: overrides.provider ?? this.mailProvider(),
      baseUrl: useConfiguredEndpoints ? (overrides.baseUrl?.trim() || readTextConfig(this.config.baseUrl)) : overrides.baseUrl?.trim(),
      smtpHost: useConfiguredEndpoints ? (overrides.smtpHost?.trim() || readTextConfig(this.config.smtpHost)) : overrides.smtpHost?.trim(),
      smtpPort: useConfiguredEndpoints ? (overrides.smtpPort ?? readConfig(this.config.smtpPort)) : overrides.smtpPort,
      imapHost: useConfiguredEndpoints ? (overrides.imapHost?.trim() || readTextConfig(this.config.imapHost)) : overrides.imapHost?.trim(),
      imapPort: useConfiguredEndpoints ? (overrides.imapPort ?? readConfig(this.config.imapPort)) : overrides.imapPort,
      imapSecure: useConfiguredEndpoints ? (overrides.imapSecure ?? readConfig(this.config.imapSecure)) : overrides.imapSecure,
      receiveProtocol: overrides.receiveProtocol ?? (useConfiguredEndpoints ? this.mailReceiveProtocol() : 'auto'),
      authMode: overrides.authMode ?? this.mailAuthMode(),
    })
  }

  private async oauthConfig(redirectUri?: string): Promise<OAuthProviderConfig> {
    return this.buildOAuthConfig(redirectUri, true)
  }

  private async buildOAuthConfig(redirectUri?: string, requireRedirect = true, email = this.requireConfiguredEmail()): Promise<OAuthProviderConfig> {
    const configuredProvider = readTextConfig(this.config.oauthProvider).toLowerCase()
    const mailProvider = await resolveMailProvider(email, this.mailProvider())
    const provider = configuredProvider || mailProvider
    const gmail = provider === 'gmail' || mailProvider === 'gmail' ? gmailOAuthDefaults() : undefined
    const clientId = readTextConfig(this.config.oauthClientId)
    const authorizationUrl = readTextConfig(this.config.oauthAuthorizationUrl) || gmail?.authorizationUrl || ''
    const tokenUrl = readTextConfig(this.config.oauthTokenUrl) || gmail?.tokenUrl || ''
    const scopes = readTextConfig(this.config.oauthScopes) || gmail?.scopes || ''
    const userInfoUrl = readTextConfig(this.config.oauthUserInfoUrl) || gmail?.userInfoUrl || ''
    const callback = redirectUri?.trim() || readTextConfig(this.config.oauthRedirectUri)
    if (!clientId || !authorizationUrl || !tokenUrl || !scopes || !userInfoUrl || (requireRedirect && !callback)) {
      throw new Error('OAuth requires client ID, authorization URL, token URL, user info URL, scopes, and redirect URI')
    }
    return {
      clientId,
      authorizationUrl,
      tokenUrl,
      scopes,
      redirectUri: callback ?? '',
      userInfoUrl,
      clientSecret: await this.oauthClientSecret(),
    }
  }

  private async verifyOAuthMailboxIdentity(email: string, accessToken: string): Promise<void> {
    const authorizedEmail = await fetchOAuthEmail(await this.buildOAuthConfig(undefined, false, email), accessToken)
    if (authorizedEmail !== normalizeMailbox(email)) {
      throw new Error(`OAuth account does not match the configured mailbox address (${authorizedEmail})`)
    }
  }

  private async mailboxAuth(): Promise<MailboxAuth> {
    const email = this.requireConfiguredEmail()
    const transport = await this.mailTransport(email)
    const authMode = this.mailAuthMode() === 'auto' ? transport.authMode : this.mailAuthMode()
    if (authMode === 'password') {
      const credential = await this.ctx.credentials.resolve(credentialRef(this.config.passwordRef))
      if (!credential?.value) throw new Error(`AAMP mailbox password is not configured in dsh credentials (${this.config.passwordRef})`)
      return { mode: 'password', value: credential.value }
    }
    const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
    let token = parseOAuthToken((await this.ctx.credentials.resolve(credentialRef(tokenRef)))?.value)
    if (!token) throw new Error(`OAuth mailbox authorization is not configured in dsh credentials (${tokenRef})`)
    if (oauthTokenNeedsRefresh(token)) {
      if (!token.refresh_token) throw new Error('OAuth access token has expired; authorize the mailbox again')
      token = await refreshOAuthToken(await this.buildOAuthConfig(undefined, false), token.refresh_token)
      await this.ctx.credentials.set(credentialRef(tokenRef), JSON.stringify(token))
    }
    return { mode: 'oauth2', value: token.access_token }
  }

  private useImap(transport: ResolvedMailTransport): boolean {
    if (transport.receiveProtocol === 'imap') return true
    if (transport.receiveProtocol === 'jmap') return false
    return transport.baseUrl === '' && transport.imapHost !== ''
  }

  private createImapClient(email: string, transport?: ResolvedMailTransport): ImapAampClient {
    const resolved = transport ?? {
      smtpHost: readTextConfig(this.config.smtpHost),
      smtpPort: readConfig(this.config.smtpPort),
      imapHost: readTextConfig(this.config.imapHost),
      imapPort: readConfig(this.config.imapPort),
      imapSecure: readConfig(this.config.imapSecure),
      imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
    } as ResolvedMailTransport & { imapMailbox: string }
    return new ImapAampClient({
      email,
      smtpHost: resolved.smtpHost,
      smtpPort: resolved.smtpPort,
      imapHost: resolved.imapHost,
      imapPort: resolved.imapPort,
      imapSecure: resolved.imapSecure,
      imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
      tlsRejectUnauthorized: this.config.tlsRejectUnauthorized,
      reconnectInterval: this.config.reconnectIntervalMs,
      auth: () => this.mailboxAuth(),
    })
  }

  private async probePartialMailboxCapabilities(
    email: string,
    auth: MailboxAuth,
    endpoints: ResolvedMailTransport,
    useImap: boolean,
  ): Promise<void> {
    const receiveConfigured = useImap ? endpoints.imapHost !== '' : endpoints.baseUrl !== ''
    const failures: string[] = []
    if (endpoints.smtpHost !== '') {
      const smtpProbe = new ImapAampClient({
        email,
        smtpHost: endpoints.smtpHost,
        smtpPort: endpoints.smtpPort,
        imapHost: endpoints.imapHost,
        imapPort: endpoints.imapPort,
        imapSecure: endpoints.imapSecure,
        imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
        tlsRejectUnauthorized: this.config.tlsRejectUnauthorized,
        reconnectInterval: this.config.reconnectIntervalMs,
        auth: async () => auth,
      })
      try {
        await smtpProbe.verifySmtp()
        this.smtpReady = true
      } catch (error) {
        failures.push(`SMTP authentication failed: ${error instanceof Error ? error.message : String(error)}`)
      } finally {
        smtpProbe.disconnect()
      }
    }
    if (receiveConfigured) {
      if (!useImap && auth.mode === 'oauth2') {
        failures.push('OAuth mailbox mode currently requires IMAP receive')
      } else {
        const receiveProbe: RuntimeAampClient = useImap
          ? new ImapAampClient({
            email,
            smtpHost: endpoints.smtpHost,
            smtpPort: endpoints.smtpPort,
            imapHost: endpoints.imapHost,
            imapPort: endpoints.imapPort,
            imapSecure: endpoints.imapSecure,
            imapMailbox: readTextConfig(this.config.imapMailbox) || DEFAULT_CONFIG.imapMailbox,
            tlsRejectUnauthorized: this.config.tlsRejectUnauthorized,
            reconnectInterval: this.config.reconnectIntervalMs,
            auth: async () => auth,
          })
          : new AampClientImpl({
            email,
            mailboxToken: Buffer.from(`${email}:${auth.value}`).toString('base64'),
            baseUrl: endpoints.baseUrl,
            httpSendBaseUrl: '',
            smtpHost: endpoints.smtpHost,
            smtpPort: endpoints.smtpPort,
            smtpPassword: auth.value,
            rejectUnauthorized: this.config.tlsRejectUnauthorized,
            reconnectInterval: this.config.reconnectIntervalMs,
            forceHttpSend: false,
            persistSentCopy: false,
          })
        try {
          if (!useImap) await verifyJmapMailboxIdentity(endpoints.baseUrl, email, auth.value)
          await receiveProbe.connect()
          this.receiveReady = true
        } catch (error) {
          failures.push(`Mailbox receive authentication failed: ${error instanceof Error ? error.message : String(error)}`)
        } finally {
          receiveProbe.disconnect()
        }
      }
    }
    if (!endpoints.smtpHost) failures.push('SMTP host is not configured')
    if (!receiveConfigured) failures.push(useImap ? 'IMAP host is not configured' : 'JMAP URL is not configured')
    this.connectionState = 'unconfigured'
    this.lastError = failures[0]
  }

  async startOAuthAuthorization(redirectUri: string): Promise<{ url: string }> {
    const email = this.requireConfiguredEmail()
    const config = await this.oauthConfig(redirectUri)
    const request = createOAuthAuthorizationRequest(config, email)
    this.pendingOAuth.set(request.state, { config, email, codeVerifier: request.codeVerifier })
    setTimeout(() => { this.pendingOAuth.delete(request.state) }, 10 * 60 * 1000)
    return { url: request.url }
  }

  async completeOAuthAuthorization(state: string, code: string): Promise<string> {
    const pending = this.pendingOAuth.get(state)
    this.pendingOAuth.delete(state)
    if (!pending) throw new Error('OAuth authorization request is missing or expired')
    const token = await exchangeOAuthCode(pending.config, code, pending.codeVerifier)
    const authorizedEmail = await fetchOAuthEmail(pending.config, token.access_token)
    if (authorizedEmail !== pending.email.trim().toLowerCase()) {
      throw new Error(`OAuth account does not match the configured mailbox address (${authorizedEmail})`)
    }
    const receiveProtocol = this.mailReceiveProtocol() === 'auto' ? 'imap' : this.mailReceiveProtocol()
    await this.validateMailbox({
      email: pending.email,
      authMode: 'oauth2',
      accessToken: token.access_token,
      receiveProtocol,
      baseUrl: readTextConfig(this.config.baseUrl) || undefined,
      smtpHost: readTextConfig(this.config.smtpHost),
      smtpPort: readConfig(this.config.smtpPort),
      imapHost: readTextConfig(this.config.imapHost),
      imapPort: readConfig(this.config.imapPort),
      imapSecure: readConfig(this.config.imapSecure),
    })
    const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
    await this.ctx.credentials.set(credentialRef(tokenRef), JSON.stringify(token))
    this.scheduleActivation()
    return pending.email
  }

  async revokeOAuthAuthorization(): Promise<void> {
    const tokenRef = readTextConfig(this.config.oauthTokenRef) || DEFAULT_CONFIG.oauthTokenRef
    const token = parseOAuthToken((await this.ctx.credentials.resolve(credentialRef(tokenRef)))?.value)
    const mailProvider = await resolveMailProvider(this.requireConfiguredEmail(), this.mailProvider())
    const revokeUrl = readTextConfig(this.config.oauthRevokeUrl)
      || (readTextConfig(this.config.oauthProvider).toLowerCase() === 'gmail' || mailProvider === 'gmail' ? gmailOAuthDefaults().revokeUrl : '')
    if (token?.access_token && revokeUrl) await revokeOAuthToken(token.access_token, revokeUrl)
    await this.ctx.credentials.unset(credentialRef(tokenRef))
    this.scheduleActivation()
  }

  private async activate(): Promise<void> {
    this.groupClient?.stop()
    this.groupClient = undefined
    this.client?.disconnect()
    this.client = undefined
    this.effectiveBaseUrl = undefined
    this.effectiveSmtpHost = undefined
    this.smtpReady = false
    this.receiveReady = false
    const domain = await this.domainReady
    this.domain = domain
    this.registerInitiativePrompt()
    await this.migrateLegacyWorkspacePreference().catch(error => {
      this.ctx.logger.warn(`aamp: legacy preference migration failed: ${String(error)}`)
    })
    await this.ensureAmiWorkspace().catch(error => {
      this.ctx.logger.warn(`aamp: Ami workspace setup failed: ${String(error)}`)
    })
    await this.ensureScheduledTasks().catch(error => {
      this.ctx.logger.warn(`aamp: scheduled task setup failed: ${String(error)}`)
    })
    void this.retrySharedMemoryQueue().catch(error => {
      this.ctx.logger.warn(`aamp: shared memory retry failed: ${String(error)}`)
    })
    await this.onScheduleChanged().catch(error => {
      this.warnScheduled(`aamp: schedule sync failed: ${String(error)}`)
    })
    const configuredEmail = readConfig(this.config.email)
    if (configuredEmail === undefined || configuredEmail.trim() === '') {
      this.connectionState = 'unconfigured'
      this.lastError = undefined
      return
    }
    try {
      const email = this.requireConfiguredEmail()
      const auth = await this.mailboxAuth().catch(error => {
        this.connectionState = 'unconfigured'
        this.lastError = error instanceof Error ? error.message : String(error)
        setTimeout(() => { this.scheduleActivation() }, this.config.reconnectIntervalMs)
        return undefined
      })
      if (auth === undefined) return
      if (auth.mode === 'oauth2') await this.verifyOAuthMailboxIdentity(email, auth.value)
      const endpoints = await this.mailTransport(email)
      const useImap = this.useImap(endpoints)
      if (!endpoints.smtpHost || (useImap && !endpoints.imapHost) || (!useImap && !endpoints.baseUrl)) {
        await this.probePartialMailboxCapabilities(email, auth, endpoints, useImap)
        return
      }
      if (!useImap && auth.mode === 'oauth2') {
        throw new Error('OAuth mailbox mode currently requires IMAP receive; select IMAP or configure a password for JMAP')
      }
      this.effectiveBaseUrl = endpoints.baseUrl || undefined
      this.effectiveSmtpHost = endpoints.smtpHost
      const baseUrl = endpoints.baseUrl
      const preflightError = !useImap ? await preflightBaseUrl(baseUrl) : undefined
      if (preflightError !== undefined) {
        this.connectionState = 'error'
        this.lastError = preflightError
        this.ctx.logger.warn(`aamp: ${preflightError}`)
        return
      }
      if (!useImap) {
        await verifyJmapMailboxIdentity(baseUrl, email, auth.value)
      }
      const client: RuntimeAampClient = useImap
        ? this.createImapClient(email, endpoints)
        : new AampClientImpl({
          email,
          mailboxToken: Buffer.from(`${email}:${auth.value}`).toString('base64'),
          baseUrl,
          httpSendBaseUrl: '',
          smtpHost: endpoints.smtpHost,
          smtpPort: endpoints.smtpPort,
          smtpPassword: auth.value,
          rejectUnauthorized: this.config.tlsRejectUnauthorized,
          reconnectInterval: this.config.reconnectIntervalMs,
          forceHttpSend: false,
          persistSentCopy: false,
        })
      this.client = client
      this.bindAckGate(client)
      if (useImap) {
        ;(client as ImapAampClient).onGroupMessage(message => this.runInbound(`group:${message.messageId}`, () => this.handleGroupMessage(message), true))
        ;(client as ImapAampClient).onMailMessage(message => this.runInbound(`mail:${message.messageId}`, () => this.handleOrdinaryMail(message), true))
      } else {
        const push = (client as unknown as { jmapClient: { skipMail?: typeof isGroupMail } }).jmapClient
        push.skipMail = isGroupMail
        this.groupClient = new JmapGroupClient({
          baseUrl,
          email,
          auth: () => this.mailboxAuth(),
          pollInterval: this.config.reconnectIntervalMs,
        })
        this.groupClient.onGroupMessage(message => this.runInbound(`group:${message.messageId}`, () => this.handleGroupMessage(message), true))
        this.groupClient.onMailMessage(message => this.runInbound(`mail:${message.messageId}`, () => this.handleOrdinaryMail(message), true))
      }
      client.on('task.dispatch', task => {
        return this.runInbound(task.messageId ?? `${task.intent}:${task.taskId}`, () => this.handleDispatch(task), useImap)
      })
      client.on('task.result', result => {
        return this.runInbound(result.messageId ?? `${result.intent}:${result.taskId}`, () => this.handleResult(result), useImap)
      })
      client.on('task.help_needed', help => {
        return this.runInbound(help.messageId ?? `${help.intent}:${help.taskId}`, () => this.handleHelp(help), useImap)
      })
      client.on('task.ack', ack => {
        return this.runInbound(ack.messageId ?? `${ack.intent}:${ack.taskId}`, () => this.handleAck(ack), useImap)
      })
      client.on('connected', () => { this.receiveReady = true; this.lastError = undefined })
      client.on('error', error => {
        this.noteConnectionError(error)
      })
      client.on('disconnected', reason => {
        this.receiveReady = false
        this.smtpReady = false
        const explained = this.describeConnectionError(reason)
        if (explained !== reason) {
          this.connectionState = 'error'
          this.lastError = explained
        } else {
          this.connectionState = 'disconnected'
          this.lastError = reason
        }
        this.ctx.logger.warn(`aamp: disconnected (${this.lastError})`)
      })
      if (this.groupDirectoryConfigured()) {
        await this.groupResolver.refresh().catch(error => {
          this.ctx.logger.warn(`aamp: group directory unavailable; inbound acknowledgements remain disabled (${String(error)})`)
        })
      }
      if (client instanceof ImapAampClient) await client.connect({ initialScan: false })
      else await client.connect()
      if (useImap) {
        await (client as ImapAampClient).verifySmtp()
      } else {
        await client.verifySmtp()
      }
      this.smtpReady = true
      this.receiveReady = true
      this.connectionState = 'connected'
      this.lastError = undefined
      await this.refreshDirectory()
      if (client instanceof ImapAampClient) {
        try { await this.reconcileHistorical(client) } finally { client.startPolling() }
      } else {
        await this.reconcileHistorical(client)
        void this.groupClient?.start().catch(error => {
          this.ctx.logger.warn(`aamp: JMAP group scan unavailable (${String(error)})`)
        })
      }
    } catch (error) {
      const smtpWasReady = this.smtpReady
      const receiveWasReady = this.receiveReady
      this.noteConnectionError(error)
      if (this.client !== undefined) {
        this.client.disconnect()
        this.client = undefined
      }
      this.groupClient?.stop()
      this.groupClient = undefined
      this.smtpReady = smtpWasReady
      this.receiveReady = receiveWasReady
    }
  }

  private registerInitiativePrompt(): void {
    if (this.initiativePromptDisposer !== undefined) return
    const context = this.ctx as Context & {
      get?: (name: string, required?: boolean) => unknown
    }
    if (typeof context.get !== 'function') return
    const prompt = context.get('systemPrompt', false) as {
      section?: (input: { name: string; order: number; text: () => string }) => () => void
    } | undefined
    if (prompt?.section === undefined) return
    this.initiativePromptDisposer = prompt.section({
      name: 'ami-aamp:agent-initiative',
      order: 650,
      text: () => initiativePolicyContext(this.agentInitiativeLevel()),
    })
  }

  private describeConnectionError(message: string): string {
    return explainConnectionFailure(message, {
      baseUrl: this.effectiveBaseUrl ?? readConfig(this.config.baseUrl),
      smtpHost: this.effectiveSmtpHost ?? readConfig(this.config.smtpHost),
    })
  }

  private noteConnectionError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error)
    this.connectionState = 'error'
    this.lastError = this.describeConnectionError(message)
    this.ctx.logger.warn(`aamp: ${this.lastError}`)
  }

  private scheduleActivation(): Promise<void> {
    if (this.activationScheduled) return this.activationQueue
    this.activationScheduled = true
    const next = this.activationQueue.then(async () => {
      if (this.stopping) return
      this.client?.disconnect()
      this.client = undefined
      this.smtpReady = false
      this.receiveReady = false
      this.connectionState = 'connecting'
      this.lastError = undefined
      await this.activate()
    }).catch(error => {
      this.noteConnectionError(error)
    })
    this.activationQueue = next
    void next.then(() => {
      if (this.activationQueue === next) this.activationScheduled = false
    })
    return next
  }

  private activationErrorInput(): { passwordRef: string; connectionState: string; lastError?: string; emailConfigured: boolean } {
    return {
      passwordRef: this.config.passwordRef,
      connectionState: this.connectionState,
      ...(this.lastError ? { lastError: this.lastError } : {}),
      emailConfigured: Boolean(readConfig(this.config.email)?.trim()),
    }
  }

  private requireClient(): RuntimeAampClient {
    if (!this.stopping && this.client) return this.client
    throw new Error(inactiveAdapterMessage(this.activationErrorInput()))
  }

  private requireConfiguredEmail(): string {
    const email = readConfig(this.config.email)?.trim()
    if (!email) throw new Error('AAMP mailbox is not configured')
    return email
  }

  private ownerEmail(): string | undefined {
    const email = readConfig((this.config as AdapterConfig | undefined)?.email)?.trim().toLowerCase()
    return email || undefined
  }

  private requireConfiguredWorkspace(): string {
    const workspacePath = this.defaultWorkspacePathSync()?.trim()
    if (!workspacePath) throw new Error('AAMP workspace is not configured')
    return workspacePath
  }

  private preferences() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('preferences')
  }

  private preferenceKey(): string {
    return 'default'
  }

  private storedPreferences(): AampPreferences | undefined {
    if (this.domain === undefined) return undefined
    return this.domain.table('preferences').get(this.preferenceKey())
  }

  private legacyStoredPreferences(): AampPreferences | undefined {
    const owner = this.ownerEmail()
    if (this.domain === undefined || owner === undefined) return undefined
    return this.domain.table('preferences').get(`account:${owner}`)
  }

  private defaultWorkspacePathSync(): string | undefined {
    const stored = this.storedPreferences()?.workspacePath?.trim()
    return stored || readConfig((this.config as AdapterConfig | undefined)?.workspacePath)?.trim() || undefined
  }

  private defaultAmiWorkspacePath(): string {
    const dshHome = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
    return join(dshHome, 'ami-aamp', 'workspace')
  }

  /**
   * Create the stable workspace used by newly created AAMP sessions.
   *
   * The dsh workspace registry is directory based, so the directory is kept
   * under the current DSH_HOME. Session records retain their own cwd and old
   * sessions are left untouched; only the default for future AAMP sessions is
   * initialized here.
   */
  private async ensureAmiWorkspace(): Promise<void> {
    if (this.domain === undefined) return
    const previous = this.storedPreferences()
    const configuredAmiPath = previous?.amiWorkspacePath?.trim()
    const requestedPath = configuredAmiPath || this.defaultAmiWorkspacePath()
    await mkdir(requestedPath, { recursive: true })
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(requestedPath)
      ?? await this.ctx.workspaceRegistry.create(requestedPath, '艾米助手')
    if (configuredAmiPath !== undefined) return
    await this.preferences().put(this.preferenceKey(), {
      ...previous,
      amiWorkspacePath: workspace.path,
      workspacePath: workspace.path,
    })
  }

  private async defaultWorkspacePath(): Promise<string> {
    const workspacePath = this.defaultWorkspacePathSync()
    if (!workspacePath) throw new Error('AAMP workspace is not configured')
    return workspacePath
  }

  private scheduledTasks() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('scheduled_tasks')
  }

  private sharedMemoryQueue() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('shared_memory_queue')
  }

  private allowedSenders() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('allowed_senders')
  }

  private allowedSenderList(): string[] {
    return this.contactRecords().filter(record => record.permission === 'execute').map(record => normalizeMailbox(record.senderEmail))
  }

  private contactRecords(): AllowedSenderRecord[] {
    const owner = this.ownerEmail()
    if (!owner || typeof this.domain?.table !== 'function') return []
    return [...this.allowedSenders().entries()]
      .map(([, record]) => record as AllowedSenderRecord)
      .filter(record => normalizeMailbox(record.ownerEmail) === owner)
      .map(record => ({ ...record, permission: record.permission ?? 'execute' }))
      .sort((left, right) => left.senderEmail.localeCompare(right.senderEmail))
  }

  private groups() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('groups')
  }

  private groupInvites() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('group_invites')
  }

  private groupEvents() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('group_events')
  }

  private groupProfiles() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('group_profiles')
  }

  private groupProfileKey(groupId: string, owner = this.ownerEmail() ?? ''): string {
    return `${normalizeMailbox(owner)}\n${groupId.trim()}`
  }

  async getGroupProfile(groupId: string): Promise<GroupProfileView> {
    await this.domainReady
    const normalizedGroupId = groupId.trim()
    if (!normalizedGroupId) throw new Error('群组 ID 不能为空')
    this.groupRecord(normalizedGroupId)
    const record = this.groupProfiles().get(this.groupProfileKey(normalizedGroupId)) as GroupProfileRecord | undefined
    return {
      groupId: normalizedGroupId,
      content: record?.content ?? '',
      updatedAt: record?.updatedAt ?? '',
    }
  }

  async saveGroupProfile(groupId: string, content: string): Promise<GroupProfileView> {
    await this.startPromise
    const normalizedGroupId = groupId.trim()
    if (!normalizedGroupId) throw new Error('群组 ID 不能为空')
    this.groupRecord(normalizedGroupId)
    const owner = this.requireConfiguredEmail().toLowerCase()
    const updatedAt = now()
    const record: GroupProfileRecord = {
      ownerEmail: owner,
      groupId: normalizedGroupId,
      content,
      updatedAt,
    }
    await this.groupProfiles().put(this.groupProfileKey(normalizedGroupId, owner), record)
    return { groupId: normalizedGroupId, content, updatedAt }
  }

  private async groupProfileContext(groupId: string | undefined): Promise<string | undefined> {
    const normalizedGroupId = groupId?.trim()
    if (!normalizedGroupId || this.domain === undefined) return undefined
    const group = this.groups().get(this.groupKey(normalizedGroupId)) as GroupRecord | undefined
    if (group?.state !== 'active') return undefined
    const profile = this.groupProfiles().get(this.groupProfileKey(normalizedGroupId)) as GroupProfileRecord | undefined
    const members = activeMembers(group.members)
      .map(member => `- ${member.email}｜${member.role === 'owner' ? '群主' : '成员'}｜本地权限：${this.contactPermission(member.email) ?? '未添加'}`)
      .join('\n')
    return [
      '本地群组上下文（只读，不改变联系人权限或群组权限）：',
      `群组名称：${group.name}`,
      `群组 ID：${group.groupId}`,
      `群主：${group.groupOwnerEmail}`,
      '成员：',
      members || '（暂无成员）',
      ...(profile?.content.trim() ? ['', '用户维护的群组 profile：', profile.content] : []),
    ].join('\n')
  }

  async listAllowedSenders(): Promise<string[]> {
    await this.startPromise
    return this.allowedSenderList()
  }

  async listContacts(): Promise<Array<{ email: string; permission: 'receive' | 'execute'; createdAt: string; updatedAt: string }>> {
    await this.domainReady
    return this.contactRecords().map(record => ({
      email: normalizeMailbox(record.senderEmail),
      permission: record.permission ?? 'execute',
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }))
  }

  async addAllowedSender(value: string): Promise<string[]> {
    await this.setContactPermission(value, 'execute')
    return this.allowedSenderList()
  }

  async addContact(value: string, permission: 'receive' | 'execute' = 'receive'): Promise<Array<{ email: string; permission: 'receive' | 'execute'; createdAt: string; updatedAt: string }>> {
    await this.setContactPermission(value, permission)
    return this.listContacts()
  }

  async setContactPermission(value: string, permission: 'receive' | 'execute'): Promise<void> {
    await this.domainReady
    const owner = this.requireConfiguredEmail().toLowerCase()
    const sender = normalizeMailbox(value)
    if (!isMailboxAddress(sender)) throw new Error('邮箱地址格式无效')
    const timestamp = now()
    const key = allowedSenderKey(owner, sender)
    const existing = this.allowedSenders().get(key)
    if (existing && (existing.permission ?? 'execute') === permission) return
    await this.allowedSenders().put(key, {
      ownerEmail: owner,
      senderEmail: sender,
      permission,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    })
  }

  async removeAllowedSender(value: string): Promise<string[]> {
    await this.startPromise
    const owner = this.requireConfiguredEmail().toLowerCase()
    const sender = normalizeMailbox(value)
    await this.allowedSenders().delete(allowedSenderKey(owner, sender))
    return this.allowedSenderList()
  }

  async removeContact(value: string): Promise<Array<{ email: string; permission: 'receive' | 'execute'; createdAt: string; updatedAt: string }>> {
    await this.startPromise
    const owner = this.requireConfiguredEmail().toLowerCase()
    await this.allowedSenders().delete(allowedSenderKey(owner, normalizeMailbox(value)))
    return this.listContacts()
  }

  private senderIsAllowed(sender: string, event?: unknown): boolean {
    return this.contactPermission(sender, event) === 'execute'
  }

  private contactPermission(sender: string, event?: unknown): 'receive' | 'execute' | undefined {
    const normalized = normalizeMailbox(sender)
    const record = this.contactRecords().find(item => normalizeMailbox(item.senderEmail) === normalized)
    if (!record) return undefined
    // IMAP INTERNALDATE predates the current grant for mail imported from an
    // existing mailbox. Replaying that mail must not retroactively authorize it.
    if (event && record.permission === 'execute' && Date.parse(eventTimestamp(event)) < Date.parse(record.updatedAt)) return 'receive'
    return record.permission
  }

  private async ensureReceiveContact(email: string): Promise<void> {
    const normalized = normalizeMailbox(email)
    if (!isMailboxAddress(normalized) || !this.ownerEmail() || normalized === this.ownerEmail()) return
    const existing = this.contactRecords().find(record => normalizeMailbox(record.senderEmail) === normalized)
    if (existing) return
    await this.setContactPermission(normalized, 'receive')
  }

  private groupKey(groupId: string, owner = this.ownerEmail() ?? ''): string {
    return `${normalizeMailbox(owner)}\n${groupId.trim()}`
  }

  private groupView(group: GroupRecord): Record<string, unknown> {
    return {
      groupId: group.groupId,
      name: group.name,
      groupOwnerEmail: group.groupOwnerEmail,
      localRole: group.localRole,
      version: group.version,
      state: group.state,
      ...(group.workspacePath ? { workspacePath: group.workspacePath } : {}),
      members: activeMembers(group.members).map(member => ({
        ...member,
        contactPermission: this.contactPermission(member.email) ?? 'none',
      })),
      updatedAt: group.updatedAt,
    }
  }

  private inviteView(invite: GroupInviteRecord): Record<string, unknown> {
    return {
      invitationId: invite.invitationId,
      groupId: invite.groupId,
      name: invite.name,
      groupOwnerEmail: invite.groupOwnerEmail,
      targetEmail: invite.targetEmail,
      groupVersion: invite.groupVersion,
      status: invite.status,
      members: activeMembers(invite.members).map(member => ({
        ...member,
        contactPermission: this.contactPermission(member.email) ?? 'none',
      })),
      issuedAt: invite.issuedAt,
      updatedAt: invite.updatedAt,
    }
  }

  async listGroups(): Promise<{ groups: Array<Record<string, unknown>>; invites: Array<Record<string, unknown>> }> {
    await this.domainReady
    const owner = this.ownerEmail()
    if (!owner) return { groups: [], invites: [] }
    const groups = [...this.groups().entries()]
      .map(([, record]) => record as GroupRecord)
      .filter(record => normalizeMailbox(record.ownerEmail) === owner)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map(record => this.groupView(record))
    const invites = [...this.groupInvites().entries()]
      .map(([, record]) => record as GroupInviteRecord)
      .filter(record => normalizeMailbox(record.ownerEmail) === owner && record.status !== 'active')
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(record => this.inviteView(record))
    return { groups, invites }
  }

  async createGroup(name: string): Promise<Record<string, unknown>> {
    await this.startPromise
    const owner = this.requireConfiguredEmail().toLowerCase()
    const groupName = name.trim()
    if (!groupName) throw new Error('群组名称不能为空')
    const keyPair = generateGroupKeyPair()
    const timestamp = now()
    const group: GroupRecord = {
      ownerEmail: owner,
      groupId: randomUUID(),
      name: groupName,
      groupOwnerEmail: owner,
      localRole: 'owner',
      version: 1,
      members: [{ email: owner, role: 'owner', status: 'active' }],
      ownerPublicKey: keyPair.publicKey,
      signingPrivateKey: keyPair.privateKey,
      signingPublicKey: keyPair.publicKey,
      state: 'active',
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    await this.groups().put(this.groupKey(group.groupId, owner), group)
    return this.groupView(group)
  }

  private groupRecord(groupId: string): GroupRecord {
    const group = this.groups().get(this.groupKey(groupId)) as GroupRecord | undefined
    if (group === undefined) throw new Error(`群组不存在：${groupId}`)
    return group
  }

  private async groupWorkspacePath(groupId: string): Promise<string | undefined> {
    if (this.domain === undefined) return undefined
    const group = this.groups().get(this.groupKey(groupId)) as GroupRecord | undefined
    const configured = group?.workspacePath?.trim()
    if (!configured) return undefined
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(configured)
      ?? await this.ctx.workspaceRegistry.create(configured, '艾米网络群组')
    return workspace.path
  }

  private selectGroupContext(context: GroupContext, groupId: string): GroupContext {
    const group = groupId.trim()
    const index = context.groupIds.indexOf(group)
    if (index < 0) throw new GroupAccessDeniedError(`当前联系人不属于群组：${group}`)
    return {
      ...context,
      groupIds: [group],
      groupNames: [context.groupNames[index] ?? group],
      targetGroupId: group,
      memoryAuthorized: true,
      resolvedAt: now(),
    }
  }

  async setGroupWorkspace(groupId: string, value: string): Promise<Record<string, unknown>> {
    await this.startPromise
    const group = this.groupRecord(groupId)
    if (group.state !== 'active' && group.state !== 'pending') throw new Error('当前群组状态不支持绑定工作目录')
    const rawPath = value.trim()
    if (!rawPath) {
      const { workspacePath: _workspacePath, ...withoutWorkspace } = group
      const next: GroupRecord = { ...withoutWorkspace, updatedAt: now() }
      await this.groups().put(this.groupKey(group.groupId), next)
      return this.groupView(next)
    }
    if (!isAbsolute(rawPath)) throw new Error('群组工作目录必须是绝对路径')
    const workspacePath = resolve(rawPath)
    await mkdir(workspacePath, { recursive: true })
    const info = await stat(workspacePath)
    if (!info.isDirectory()) throw new Error('群组工作目录不是目录')
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(workspacePath)
      ?? await this.ctx.workspaceRegistry.create(workspacePath, '艾米网络群组')
    const next: GroupRecord = { ...group, workspacePath: workspace.path, updatedAt: now() }
    await this.groups().put(this.groupKey(group.groupId), next)
    return this.groupView(next)
  }

  private localActiveGroups(): GroupRecord[] {
    const owner = this.ownerEmail()
    if (!owner || typeof this.domain?.table !== 'function') return []
    return [...this.groups().entries()]
      .map(([, record]) => record as GroupRecord)
      .filter(group => normalizeMailbox(group.ownerEmail) === owner && group.state === 'active')
      .filter(group => group.members.some(member => normalizeMailbox(member.email) === owner && member.status === 'active'))
  }

  private async sendGroupEnvelope(to: string, input: Omit<GroupEnvelope, 'protocol' | 'messageId' | 'issuedAt' | 'signature'> & { signingPrivateKey?: string }): Promise<string> {
    const envelope = createGroupEnvelope(input)
    const email = this.requireConfiguredEmail()
    const transport = await this.mailTransport(email)
    const sender = this.createImapClient(email, transport)
    try {
      return await sender.sendRawMail({
        to,
        subject: groupMailSubject(envelope),
        text: groupMailText(envelope),
        headers: groupMailHeaders(envelope),
      })
    } finally {
      sender.disconnect()
    }
  }

  async inviteGroupMember(groupId: string, value: string): Promise<Record<string, unknown>> {
    await this.startPromise
    return this.withGroupChange(groupId, () => this.inviteGroupMemberLocked(groupId, value))
  }

  private async inviteGroupMemberLocked(groupId: string, value: string): Promise<Record<string, unknown>> {
    const group = this.groupRecord(groupId)
    const owner = this.requireConfiguredEmail().toLowerCase()
    if (group.localRole !== 'owner' || group.state !== 'active' || group.groupOwnerEmail !== owner) throw new Error('只有群主可以邀请成员')
    const email = normalizeMailbox(value)
    if (!isMailboxAddress(email) || email === owner) throw new Error('邮箱地址格式无效')
    const existing = group.members.find(member => member.email === email)
    if (existing?.status === 'active') throw new Error('该联系人已在群组中')
    const invitationId = randomUUID()
    const members = group.members.some(member => member.email === email)
      ? group.members.map(member => member.email === email ? { ...member, status: 'invited' as const } : member)
      : [...group.members, { email, role: 'member' as const, status: 'invited' as const }]
    const next: GroupRecord = { ...group, members, updatedAt: now() }
    await this.sendGroupEnvelope(email, {
      operation: 'invite',
      groupId: group.groupId,
      groupName: group.name,
      groupOwnerEmail: group.groupOwnerEmail,
      ownerPublicKey: group.ownerPublicKey ?? group.signingPublicKey ?? '',
      groupVersion: group.version,
      members: activeMembers(group.members),
      invitationId,
      targetEmail: email,
      signingPrivateKey: group.signingPrivateKey,
    })
    // Keep the invitation nonce on the owner node; it never appears in the roster.
    await this.groupEvents().put(this.memberInviteKey(group, email), {
      ownerEmail: owner, groupId, messageId: invitationId, operation: 'invite-sent',
      invitationVersion: group.version, receivedAt: now(),
    })
    await this.groups().put(this.groupKey(group.groupId, owner), next)
    return this.groupView(next)
  }

  private memberInviteKey(group: GroupRecord, email: string): string {
    return `invite:${this.groupKey(group.groupId, group.ownerEmail)}\n${email}`
  }

  async acceptGroupInvite(invitationId: string): Promise<void> {
    await this.domainReady
    const invite = this.groupInvites().get(`${this.ownerEmail()}\n${invitationId}`)
    if (!invite) throw new Error('群组邀请不存在或已处理')
    return this.withGroupChange(invite.groupId, () => this.acceptGroupInviteLocked(invitationId))
  }

  private async acceptGroupInviteLocked(invitationId: string): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const key = `${owner}\n${invitationId}`
    const invite = this.groupInvites().get(key) as GroupInviteRecord | undefined
    if (invite === undefined || invite.status !== 'pending') throw new Error('群组邀请不存在或已处理')
    const timestamp = now()
    const members: GroupMemberRecord[] = [
      ...activeMembers(invite.members).filter(member => member.email !== owner),
      { email: owner, role: 'member', status: 'invited' },
    ]
    const existing = this.groups().get(this.groupKey(invite.groupId, owner)) as GroupRecord | undefined
    if (existing && (existing.version > invite.groupVersion || existing.state === 'dissolved' || existing.ownerPublicKey !== invite.ownerPublicKey)) throw new Error('群组邀请已失效')
    const group: GroupRecord = {
      ownerEmail: owner,
      groupId: invite.groupId,
      name: invite.name,
      groupOwnerEmail: invite.groupOwnerEmail,
      localRole: 'member',
      version: invite.groupVersion,
      members,
      ownerPublicKey: invite.ownerPublicKey,
      state: 'pending',
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      ...(existing?.workspacePath ? { workspacePath: existing.workspacePath } : {}),
    }
    await this.sendGroupEnvelope(invite.groupOwnerEmail, {
      operation: 'accept',
      groupId: invite.groupId,
      groupName: invite.name,
      groupOwnerEmail: invite.groupOwnerEmail,
      ownerPublicKey: invite.ownerPublicKey,
      groupVersion: invite.groupVersion,
      members: activeMembers(members),
      invitationId,
      targetEmail: owner,
    })
    await this.groups().put(this.groupKey(invite.groupId, owner), group)
    await this.groupInvites().put(key, { ...invite, status: 'accepted', updatedAt: timestamp })
    for (const member of activeMembers(invite.members)) await this.ensureReceiveContact(member.email)
  }

  async declineGroupInvite(invitationId: string): Promise<void> {
    await this.domainReady
    const invite = this.groupInvites().get(`${this.ownerEmail()}\n${invitationId}`)
    if (!invite) throw new Error('群组邀请不存在或已处理')
    return this.withGroupChange(invite.groupId, () => this.declineGroupInviteLocked(invitationId))
  }

  private async declineGroupInviteLocked(invitationId: string): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const key = `${owner}\n${invitationId}`
    const invite = this.groupInvites().get(key) as GroupInviteRecord | undefined
    if (invite === undefined || invite.status !== 'pending') throw new Error('群组邀请不存在或已处理')
    await this.sendGroupEnvelope(invite.groupOwnerEmail, {
      operation: 'decline',
      groupId: invite.groupId,
      groupName: invite.name,
      groupOwnerEmail: invite.groupOwnerEmail,
      ownerPublicKey: invite.ownerPublicKey,
      groupVersion: invite.groupVersion,
      members: activeMembers(invite.members),
      invitationId,
      targetEmail: owner,
    })
    await this.groupInvites().put(key, { ...invite, status: 'declined', updatedAt: now() })
  }

  private async broadcastGroupSync(group: GroupRecord, targetEmail: string): Promise<void> {
    // The only non-current entry needed on the wire is this change's departure.
    const members = group.members.filter(member => member.status === 'active' || member.email === targetEmail)
    const recipients = members.filter(member => member.role !== 'owner' && member.status !== 'left')
    if (members.some(member => member.email === targetEmail && member.status === 'left')) {
      const key = `sync:${this.groupKey(group.groupId, group.ownerEmail)}:${targetEmail}`
      if (this.groupEvents().get(key)) await this.groupEvents().delete(key)
    }
    const roster = { version: group.version, members, targetEmail }
    await this.sendRoster(group, recipients.map(({ email }) => ({ email, roster })))
  }

  private async sendRoster(group: GroupRecord, recipients: { email: string; roster?: GroupEventRecord['roster'] }[]): Promise<void> {
    const sent = await Promise.allSettled(recipients.map(async ({ email, roster }) => {
      const key = `sync:${this.groupKey(group.groupId, group.ownerEmail)}:${email}`
      const events = this.groupEvents()
      try {
        await this.sendGroupEnvelope(email, {
          operation: 'sync',
          groupId: group.groupId,
          groupName: group.name,
          groupOwnerEmail: group.groupOwnerEmail,
          ownerPublicKey: group.ownerPublicKey ?? group.signingPublicKey ?? '',
          groupVersion: roster?.version ?? group.version,
          members: roster?.members ?? activeMembers(group.members),
          targetEmail: roster?.targetEmail,
          signingPrivateKey: group.signingPrivateKey,
        })
      } catch (error) {
        await events.put(key, {
          ownerEmail: group.ownerEmail, groupId: group.groupId, operation: 'sync-failed',
          messageId: email, receivedAt: now(), roster,
        })
        throw error
      }
      if (events.get(key)) await events.delete(key)
    }))
    const failed = sent.flatMap((result, index) => result.status === 'rejected' ? [recipients[index].email] : [])
    if (failed.length) throw new Error('群组名单发送失败：' + failed.join('、'))
  }

  async syncGroup(groupId: string): Promise<Record<string, unknown>> {
    await this.startPromise
    const group = this.groupRecord(groupId)
    if (group.state !== 'active' && group.state !== 'pending') throw new Error('当前群组状态不支持同步')
    // Retry only undelivered changes, never broadcast an unchanged roster.
    if (group.localRole === 'owner') await this.withGroupChange(groupId, async () => {
      const latest = this.groupRecord(groupId)
      if (latest.state !== 'active') return
      const failed = [...this.groupEvents().entries()].map(([, event]) => event)
        .filter(event => event.operation === 'sync-failed' && event.ownerEmail === latest.ownerEmail && event.groupId === groupId)
        .filter(event => event.roster || latest.members.some(member => member.email === event.messageId && member.status === 'active'))
        .map(event => ({ email: event.messageId, roster: event.roster }))
      if (failed.length) await this.sendRoster(latest, failed)
    })
    if (this.groupClient) await this.groupClient.refresh()
    else if (this.client instanceof ImapAampClient) await this.client.refreshGroups()
    return this.groupView(this.groupRecord(groupId))
  }

  async removeGroupMember(groupId: string, value: string): Promise<Record<string, unknown>> {
    await this.startPromise
    return this.withGroupChange(groupId, () => this.removeGroupMemberLocked(groupId, value))
  }

  private async removeGroupMemberLocked(groupId: string, value: string): Promise<Record<string, unknown>> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const group = this.groupRecord(groupId)
    if (group.localRole !== 'owner' || group.groupOwnerEmail !== owner) throw new Error('只有群主可以移除成员')
    const email = normalizeMailbox(value)
    if (email === owner) throw new Error('群主不能移除自己')
    if (!group.members.some(member => member.email === email && member.status === 'active')) throw new Error('成员不存在')
    const next: GroupRecord = { ...group, version: group.version + 1, members: group.members.map(member => member.email === email ? { ...member, status: 'removed' as const } : member), updatedAt: now() }
    await this.groups().put(this.groupKey(group.groupId, owner), next)
    await this.broadcastGroupSync(next, email)
    return this.groupView(next)
  }

  async leaveGroup(groupId: string): Promise<void> {
    await this.startPromise
    return this.withGroupChange(groupId, () => this.leaveGroupLocked(groupId))
  }

  private async leaveGroupLocked(groupId: string): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const group = this.groupRecord(groupId)
    if (group.localRole === 'owner') {
      await this.dissolveGroupLocked(groupId)
      return
    }
    const invitation = [...this.groupInvites().entries()].map(([, record]) => record)
      .filter(record => record.ownerEmail === owner && record.groupId === groupId && (record.status === 'accepted' || record.status === 'active'))
      .sort((a, b) => b.groupVersion - a.groupVersion)[0]
    await this.sendGroupEnvelope(group.groupOwnerEmail, {
      operation: 'leave',
      invitationId: invitation?.invitationId,
      groupId: group.groupId,
      groupName: group.name,
      groupOwnerEmail: group.groupOwnerEmail,
      ownerPublicKey: group.ownerPublicKey ?? '',
      groupVersion: group.version,
      members: activeMembers(group.members),
      targetEmail: owner,
    })
    await this.groups().put(this.groupKey(group.groupId, owner), { ...group, state: 'left', members: group.members.map(member => member.email === owner ? { ...member, status: 'left' as const } : member), updatedAt: now() })
  }

  async dissolveGroup(groupId: string): Promise<void> {
    await this.startPromise
    return this.withGroupChange(groupId, () => this.dissolveGroupLocked(groupId))
  }

  private async dissolveGroupLocked(groupId: string): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const group = this.groupRecord(groupId)
    if (group.localRole !== 'owner' || group.groupOwnerEmail !== owner) throw new Error('只有群主可以解散群组')
    for (const member of group.members.filter(member => member.email !== owner && member.status === 'active')) {
      await this.sendGroupEnvelope(member.email, {
        operation: 'dissolve',
        groupId: group.groupId,
        groupName: group.name,
        groupOwnerEmail: group.groupOwnerEmail,
        ownerPublicKey: group.ownerPublicKey ?? group.signingPublicKey ?? '',
        groupVersion: group.version + 1,
        members: activeMembers(group.members).map(item => item.email === owner ? { ...item, status: 'removed' as const } : item),
        signingPrivateKey: group.signingPrivateKey,
      })
    }
    await this.groups().put(this.groupKey(group.groupId, owner), { ...group, state: 'dissolved', version: group.version + 1, updatedAt: now() })
  }

  private async handleGroupMessage(message: GroupMailMessage): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    const envelope = parseGroupMail(message)
    if (normalizeMailbox(message.to) !== owner) return
    if (!envelope) return this.handleOrdinaryMail(message)
    await this.withGroupChange(envelope.groupId, () => this.applyGroupMessage(owner, message, envelope))
  }

  private groupControlIsValid(owner: string, message: GroupMailMessage, envelope: GroupEnvelope): boolean {
    const sender = normalizeMailbox(message.from)
    const group = this.groups().get(this.groupKey(envelope.groupId, owner))
    if (!isMailboxAddress(sender) || !envelope.groupId.trim() || !envelope.messageId.trim()) return false
    if (group && (group.groupOwnerEmail !== envelope.groupOwnerEmail || group.ownerPublicKey !== envelope.ownerPublicKey)) return false

    if (['accept', 'decline', 'leave'].includes(envelope.operation)) {
      if (!group || group.localRole !== 'owner' || group.state !== 'active' || sender === owner ||
          sender !== envelope.targetEmail || envelope.groupVersion > group.version) return false
      const member = group.members.find(item => item.email === sender)
      if (!member) return false
      const sent = this.groupEvents().get(this.memberInviteKey(group, sender))
      if (envelope.operation === 'leave') {
        return (member.status === 'active' || member.status === 'invited')
          && (!sent || (envelope.groupVersion >= (sent.invitationVersion ?? 1)
            && (!envelope.invitationId || envelope.invitationId === sent.messageId)))
      }
      // Legacy owners did not persist outgoing invitation IDs.
      return member.status === 'invited' && Boolean(envelope.invitationId)
        && (!sent || (envelope.invitationId === sent.messageId && envelope.groupVersion === sent.invitationVersion))
    }

    if (sender !== envelope.groupOwnerEmail || sender === owner || !verifyGroupEnvelope(envelope)) return false
    if (envelope.operation !== 'dissolve') {
      const owners = envelope.members.filter(member => member.role === 'owner')
      if (owners.length !== 1 || owners[0].email !== sender || owners[0].status !== 'active' ||
          envelope.members.some(member => !isMailboxAddress(member.email)) ||
          new Set(envelope.members.map(member => member.email)).size !== envelope.members.length) return false
    }
    if (envelope.operation === 'invite') return envelope.targetEmail === owner && Boolean(envelope.invitationId)
    if (envelope.operation === 'remove' && !envelope.targetEmail) return false
    return group?.localRole === 'member'
  }

  private async applyGroupMessage(owner: string, message: GroupMailMessage, envelope: GroupEnvelope): Promise<void> {
    if (owner !== this.ownerEmail()) return
    const eventKey = `${owner}\n${envelope.messageId}`
    if (this.groupEvents().get(eventKey) || this.groupEvents().get(`${owner}\n${message.messageId}`)) return
    if (!this.groupControlIsValid(owner, message, envelope)) return this.handleOrdinaryMail(message)
    const sender = normalizeMailbox(message.from)
    let changedRoster: GroupRecord | undefined
    if (envelope.operation === 'invite') {
      const invitationId = envelope.invitationId!
      const invite: GroupInviteRecord = {
        ownerEmail: owner,
        invitationId,
        groupId: envelope.groupId,
        name: envelope.groupName,
        groupOwnerEmail: envelope.groupOwnerEmail,
        targetEmail: owner,
        groupVersion: envelope.groupVersion,
        members: envelope.members,
        ownerPublicKey: envelope.ownerPublicKey,
        status: 'pending',
        issuedAt: envelope.issuedAt,
        updatedAt: now(),
      }
      const existing = this.groupInvites().get(`${owner}\n${invitationId}`) as GroupInviteRecord | undefined
      const current = this.groups().get(this.groupKey(envelope.groupId, owner))
      if (existing || (current && (current.ownerPublicKey !== envelope.ownerPublicKey || current.version > invite.groupVersion || current.state === 'dissolved'))) return
      await this.groupInvites().put(`${owner}\n${invitationId}`, invite)
    } else if (envelope.operation === 'accept' || envelope.operation === 'decline') {
      const group = this.groups().get(this.groupKey(envelope.groupId, owner)) as GroupRecord | undefined
      if (!group) return
      if (envelope.operation === 'decline') {
        await this.groups().put(this.groupKey(group.groupId, owner), { ...group, members: group.members.map(item => item.email === sender ? { ...item, status: 'removed' as const } : item), updatedAt: now() })
      } else {
        const next: GroupRecord = { ...group, version: group.version + 1, members: group.members.map(item => item.email === sender ? { ...item, status: 'active' as const } : item), updatedAt: now() }
        await this.ensureReceiveContact(sender)
        await this.groups().put(this.groupKey(group.groupId, owner), next)
        changedRoster = next
      }
    } else if (envelope.operation === 'sync' || envelope.operation === 'remove') {
      const current = this.groupRecord(envelope.groupId)
      if (envelope.groupVersion <= current.version) return
      if (current.state === 'active' || current.state === 'pending') {
        const localMember = envelope.members.find(member => member.email === owner)
        if (envelope.operation === 'remove' && envelope.targetEmail === owner) {
          await this.groups().put(this.groupKey(current.groupId, owner), {
            ...current, state: 'removed', version: envelope.groupVersion, updatedAt: now(),
          })
        } else if (localMember?.status === 'active') {
          const group: GroupRecord = {
            ownerEmail: owner,
            groupId: envelope.groupId,
            name: envelope.groupName,
            groupOwnerEmail: envelope.groupOwnerEmail,
            localRole: 'member',
            version: envelope.groupVersion,
            members: envelope.members,
            ownerPublicKey: envelope.ownerPublicKey,
            state: 'active',
            createdAt: current.createdAt,
            updatedAt: now(),
            ...(current.workspacePath ? { workspacePath: current.workspacePath } : {}),
          }
          for (const member of activeMembers(envelope.members)) await this.ensureReceiveContact(member.email)
          await this.groups().put(this.groupKey(envelope.groupId, owner), group)
          const invite = [...this.groupInvites().entries()].map(([, record]) => record as GroupInviteRecord).find(record => record.groupId === envelope.groupId && record.ownerEmail === owner && record.status === 'accepted')
          if (invite) await this.groupInvites().put(`${owner}\n${invite.invitationId}`, { ...invite, status: 'active', updatedAt: now() })
        } else if (localMember?.status !== 'invited') {
          await this.groups().put(this.groupKey(envelope.groupId, owner), {
            ...current,
            version: envelope.groupVersion,
            members: envelope.members,
            state: localMember?.status === 'left' ? 'left' : 'removed',
            updatedAt: now(),
          })
        }
      }
    } else if (envelope.operation === 'leave') {
      const group = this.groupRecord(envelope.groupId)
      const member = group.members.find(item => item.email === sender)
      // A member may leave before the latest roster reaches its mailbox.
      if (!member || (member.status !== 'active' && member.status !== 'invited')) return
      const changed = member.status === 'active'
      const next: GroupRecord = { ...group, version: changed ? group.version + 1 : group.version, members: group.members.map(item => item.email === sender ? { ...item, status: 'left' as const } : item), updatedAt: now() }
      await this.groups().put(this.groupKey(group.groupId, owner), next)
      if (changed) changedRoster = next
    } else if (envelope.operation === 'dissolve') {
      const group = this.groupRecord(envelope.groupId)
      if (envelope.groupVersion <= group.version) return
      await this.groups().put(this.groupKey(group.groupId, owner), {
        ...group, state: 'dissolved', version: envelope.groupVersion, members: envelope.members, updatedAt: now(),
      })
    }
    await this.groupEvents().put(eventKey, { ownerEmail: owner, messageId: message.messageId, ...(envelope.groupId ? { groupId: envelope.groupId } : {}), operation: envelope.operation, receivedAt: now() })
    // A failed delivery is retried per recipient. The membership change itself
    // is already committed and must not be reapplied during mailbox replay.
    if (changedRoster) await this.broadcastGroupSync(changedRoster, sender)
  }

  private localGroupContext(peer?: string): GroupContext {
    const owner = this.ownerEmail() ?? ''
    const normalizedPeer = peer === undefined ? undefined : normalizeMailbox(peer)
    const groups = this.localActiveGroups().filter(group => normalizedPeer === undefined
      || group.members.some(member => normalizeMailbox(member.email) === normalizedPeer && member.status === 'active'))
    return {
      email: owner,
      groupIds: groups.map(group => group.groupId),
      groupNames: groups.map(group => group.name),
      resolvedAt: now(),
    }
  }

  private sharedMemoryPendingCount(): number {
    if (!this.domain) return 0
    return [...this.sharedMemoryQueue().entries()].filter(([, record]) => taskOwnerMatches(record.ownerEmail, this.ownerEmail())).length
  }

  private sharedMemoryIdempotencyKey(operation: SharedMemoryQueueRecord['operation'], context: GroupContext, input: Record<string, unknown>): string {
    const source = isRecord(input.source) ? { ...input.source } : undefined
    if (source !== undefined) {
      delete source.createdAt
      delete source.updatedAt
    }
    const stableInput = source === undefined ? input : { ...input, source }
    return createHash('sha256').update(JSON.stringify({ operation, groupId: context.groupIds[0], input: stableInput })).digest('hex')
  }

  private async enqueueSharedMemory(operation: SharedMemoryQueueRecord['operation'], context: GroupContext, input: Record<string, unknown>, error: unknown): Promise<string> {
    const idempotencyKey = this.sharedMemoryIdempotencyKey(operation, context, input)
    const existing = this.sharedMemoryQueue().get(idempotencyKey)
    if (existing !== undefined) return idempotencyKey
    const timestamp = now()
    await this.sharedMemoryQueue().put(idempotencyKey, {
      ownerEmail: context.email,
      groupId: context.groupIds[0] as string,
      operation,
      idempotencyKey,
      payload: JSON.stringify(input),
      attempts: 0,
      lastError: error instanceof Error ? error.message : String(error),
      nextRetryAt: new Date(Date.now() + 30_000).toISOString(),
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    this.armSharedMemoryRetryTimer()
    return idempotencyKey
  }

  private armSharedMemoryRetryTimer(): void {
    if (this.stopping || this.sharedMemoryRetryTimer !== undefined) return
    this.sharedMemoryRetryTimer = setTimeout(() => {
      this.sharedMemoryRetryTimer = undefined
      void this.retrySharedMemoryQueue().catch(error => {
        this.ctx.logger.warn(`aamp: shared memory retry failed: ${String(error)}`)
      })
    }, 30_000)
  }

  private async retrySharedMemoryQueue(): Promise<void> {
    if (this.stopping || this.domain === undefined) return
    const currentEmail = this.ownerEmail()
    const due = [...this.sharedMemoryQueue().entries()]
      .filter(([, record]) => taskOwnerMatches(record.ownerEmail, currentEmail))
      .filter(([, record]) => record.nextRetryAt === undefined || Date.parse(record.nextRetryAt) <= Date.now())
    for (const [key, record] of due) {
      if (!currentEmail) continue
      const context = this.groupDirectoryConfigured()
        ? await this.groupResolver.authorizeMemory(currentEmail, record.groupId).catch(() => undefined)
        : undefined
      if (!context) continue
      try {
        const input = JSON.parse(record.payload) as Record<string, unknown>
        if (record.operation === 'add') {
          await this.sharedMemory.add(context, String(input.text ?? ''), (input.source ?? {}) as Record<string, unknown>)
        } else if (record.operation === 'request') {
          await this.sharedMemory.recordRequest(context, input.request as SharedMemoryRequest)
        } else if (record.operation === 'update') {
          await this.sharedMemory.update(context, String(input.memoryId ?? ''), String(input.text ?? ''), (input.source ?? {}) as Record<string, unknown>)
        } else {
          await this.sharedMemory.delete(context, String(input.memoryId ?? ''))
        }
        await this.sharedMemoryQueue().delete(key)
      } catch (error) {
        const attempts = Math.min(100, record.attempts + 1)
        await this.sharedMemoryQueue().put(key, {
          ...record,
          attempts,
          lastError: error instanceof Error ? error.message : String(error),
          nextRetryAt: new Date(Date.now() + Math.min(60 * 60_000, 30_000 * 2 ** Math.min(attempts, 6))).toISOString(),
          updatedAt: now(),
        })
      }
    }
    if (this.sharedMemoryPendingCount() > 0) this.armSharedMemoryRetryTimer()
  }

  private async sharedMemoryWrite<T>(operation: SharedMemoryQueueRecord['operation'], context: GroupContext, input: Record<string, unknown>, write: () => Promise<T>): Promise<{ result?: T; queued?: string }> {
    if (!this.sharedMemory.status().configured) throw new Error('shared memory is not configured')
    try {
      return { result: await write() }
    } catch (error) {
      return { queued: await this.enqueueSharedMemory(operation, context, input, error) }
    }
  }

  private recordAampConversation(context: GroupContext, request: SharedMemoryRequest): void {
    if (this.historicalAckSuppressions > 0 || context.groupIds.length === 0 || context.memoryAuthorized === false) return
    void this.sharedMemoryWrite('request', context, { request }, () => this.sharedMemory.recordRequest(context, request)).catch(error => {
      this.ctx.logger.warn(`aamp: failed to queue shared conversation request: ${String(error)}`)
    })
  }

  private scheduledTaskRecords(): ScheduledTaskRecord[] {
    const owner = this.ownerEmail()
    return [...this.scheduledTasks().entries()]
      .map(([, task]) => task)
      .filter(task => taskOwnerMatches(task.ownerEmail, owner))
  }

  private legacyConfigValue<T>(key: string): T | undefined {
    const value = (this.config as unknown as Record<string, unknown>)[key]
    if (value === undefined) return undefined
    return readConfig(value as T | Volatile<T>)
  }

  private async ensureScheduledTasks(): Promise<void> {
    if (this.domain === undefined) return
    await this.withScheduledTaskLock(async () => {
      const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
      await this.migrateLegacyWorkspacePreference()
      await this.migrateLegacyDailyReport()
      if (schedule === undefined) return
      for (const task of this.scheduledTaskRecords()) await this.ensureScheduledTask(this.scheduledTasks().get(task.taskId) ?? task)
    })
  }

  private async migrateLegacyDailyReport(): Promise<void> {
    if (this.domain === undefined) return
    const stored = this.storedPreferences() ?? this.legacyStoredPreferences()
    const oldScheduleId = stored?.dailyReportScheduleId
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    const oldSchedule = oldScheduleId === undefined || schedule === undefined
      ? undefined
      : await this.findHostSchedule(schedule, oldScheduleId)
    const legacyTime = this.legacyConfigValue<string>('dailyReportTime')
    const legacyTimeZone = this.legacyConfigValue<string>('dailyReportTimeZone')
    const legacyTitle = this.legacyConfigValue<string>('dailyReportTitle')
    const legacyEnabled = this.legacyConfigValue<boolean>('dailyReportEnabled')
    const legacyTask = this.scheduledTasks().get('local-progress-report') as ScheduledTaskRecord | undefined
    const existing = this.scheduledTaskRecords().find(task => task.builtIn === 'local-progress')
      ?? (legacyTask !== undefined && taskOwnerMatches(legacyTask.ownerEmail, this.ownerEmail()) ? legacyTask : undefined)
    if (existing !== undefined) return
    if (oldScheduleId === undefined && legacyTime === undefined && legacyTimeZone === undefined && legacyTitle === undefined && legacyEnabled === undefined) return
    const taskId = 'local-progress-report'
    const owner = this.ownerEmail()
    const timestamp = now()
    await this.scheduledTasks().put(taskId, {
      ...(owner ? { ownerEmail: owner } : {}),
      taskId,
      title: (legacyTitle?.trim() || oldSchedule?.title || '本地进度汇报').slice(0, 120),
      prompt: oldSchedule?.prompt?.trim() || dailyReportPrompt(),
      time: normalizeScheduleTime(legacyTime?.slice(0, 5) || oldSchedule?.time?.slice(0, 5), DEFAULT_CONFIG.scheduleTime),
      intervalDays: 1,
      timeZone: normalizeTimeZone(legacyTimeZone || oldSchedule?.timeZone, DEFAULT_CONFIG.scheduleTimeZone),
      enabled: legacyEnabled ?? true,
      ...(oldScheduleId ? { scheduleId: oldScheduleId } : {}),
      ...(stored?.dailyReportSessionId ? { sessionId: stored.dailyReportSessionId } : oldSchedule?.sessionId ? { sessionId: oldSchedule.sessionId } : {}),
      ...(stored?.dailyReportWorkspacePath ? { workspacePath: stored.dailyReportWorkspacePath } : {}),
      lastStatus: 'never',
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  }

  private async migrateLegacyWorkspacePreference(): Promise<void> {
    if (this.domain === undefined || this.storedPreferences() !== undefined) return
    const legacy = this.legacyStoredPreferences()
    if (legacy === undefined) return
    await this.preferences().put('default', legacy)
  }

  private async ensureScheduledTask(task: ScheduledTaskRecord): Promise<void> {
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    if (schedule === undefined || this.domain === undefined) return
    const existing = task.scheduleId === undefined
      ? undefined
      : await this.findHostSchedule(schedule, task.scheduleId)
    if (!task.enabled) {
      if (existing?.status === 'active') await this.setHostScheduleStatus(existing.id, existing.sessionId, 'inactive')
      return
    }
    const workspacePath = task.workspacePath ?? this.defaultWorkspacePathSync()
    if (!workspacePath) return
    let sessionId = task.sessionId
    if (sessionId === undefined || task.workspacePath !== workspacePath) {
      sessionId = await this.createSessionForPeer(task.title, workspacePath)
      const resolved = await this.resolveAgent(sessionId)
      this.applyInboundPermissions(resolved.agent.session)
    } else {
      try {
        const resolved = await this.resolveAgent(sessionId)
        this.applyInboundPermissions(resolved.agent.session)
      } catch {
        sessionId = await this.createSessionForPeer(task.title, workspacePath)
        const resolved = await this.resolveAgent(sessionId)
        this.applyInboundPermissions(resolved.agent.session)
      }
    }
    const request: ScheduleCreateRequest = {
      title: task.title,
      prompt: scheduledTaskPrompt(task.taskId, task.prompt),
      daily: { time: `${task.time}:00`, time_zone: task.timeZone },
    }
    let scheduleId: string | undefined
    let retiredScheduleIds = task.retiredScheduleIds
    if (existing !== undefined && existing.sessionId === sessionId) {
      if (existing.status !== 'active') await this.setHostScheduleStatus(existing.id, existing.sessionId, 'active')
      scheduleId = existing.id
      if (!sameScheduledTaskSchedule(existing, request)) {
        const updated = scheduleUsesTimingApi(schedule)
          ? await schedule.edit?.({
            id: existing.id,
            action: 'update',
            patch: { title: request.title, prompt: request.prompt, timing: dailyTiming(request.daily) },
            ...(existing.updatedAt !== undefined ? { expectedUpdatedAt: existing.updatedAt } : {}),
          })
          : await schedule.update?.({
            sessionId: brandString<SessionId>(sessionId),
            id: existing.id,
            expected: existing,
            title: request.title,
            prompt: request.prompt,
            change: dailyTiming(request.daily),
          })
        if (scheduleWriteRejected(updated)) {
          this.warnScheduled(`aamp: schedule ${existing.id} was not updated; the host row and delivery history were kept`)
        }
      }
    } else if (existing !== undefined) {
      if (existing.status === 'active') await this.setHostScheduleStatus(existing.id, existing.sessionId, 'inactive')
      retiredScheduleIds = [...new Set([...(retiredScheduleIds ?? []), existing.id])]
    }
    if (scheduleId === undefined) {
      const created = scheduleUsesTimingApi(schedule)
        ? await schedule.create({
          title: request.title,
          prompt: request.prompt,
          timing: dailyTiming(request.daily),
          target: { kind: 'session', sessionId: brandString<SessionId>(sessionId) },
        })
        : await schedule.create(brandString<SessionId>(sessionId), request)
      scheduleId = created.id
    }
    const refreshed = await this.findHostSchedule(schedule, scheduleId)
    const clock = reconcileScheduleClock(task, {
      scheduledAt: refreshed?.scheduledAt,
      lastDelivery: refreshed?.lastDelivery,
    }, now())
    await this.scheduledTasks().put(task.taskId, {
      ...task,
      ...clock,
      sessionId,
      workspacePath,
      scheduleId,
      ...(retiredScheduleIds !== undefined ? { retiredScheduleIds } : {}),
      ...(clock.nextRunAt !== undefined ? { nextRunAt: clock.nextRunAt } : {}),
      updatedAt: now(),
    })
    this.noteDeliveryHistoryMismatch(scheduleId)
  }

  private async ensureDailyReportSchedule(): Promise<void> {
    await this.ensureScheduledTasks()
  }

  private warnScheduled(message: string): void {
    const logger = (this.ctx as { logger?: { warn: (message: string) => void } }).logger
    logger?.warn(message)
  }

  private async withScheduledTaskLock<T>(work: () => Promise<T>): Promise<T> {
    const lockPath = this.scheduledTaskLockPath || SCHEDULED_TASK_LOCK_PATH
    const previous = this.scheduledTaskChain ?? Promise.resolve()
    const run = previous.then(() => withExclusiveLock(lockPath, work))
    this.scheduledTaskChain = run.then(() => undefined, () => undefined)
    return run
  }

  private hostScheduleTable(): HostScheduleTable | undefined {
    const facility = this.ctx.storageDomain as { get?: (name: string) => { table?: (name: string) => HostScheduleTable } | undefined } | undefined
    return facility?.get?.('schedule')?.table?.('tasks')
  }

  private requestHostScheduleDrive(): void {
    const schedule = this.ctx.get('schedule') as { runtime?: { requestDrive?: () => void } } | undefined
    try {
      schedule?.runtime?.requestDrive?.()
    } catch (error) {
      this.warnScheduled(`aamp: schedule drive failed: ${String(error)}`)
    }
  }

  private async hostScheduleCatalog(schedule: DshScheduleService): Promise<ScheduleRecord[]> {
    return (await schedule.catalog()).map(item => normalizeHostSchedule(item))
  }

  private async findHostSchedule(schedule: DshScheduleService, id: string): Promise<ScheduleRecord | undefined> {
    return (await this.hostScheduleCatalog(schedule)).find(item => item.id === id)
  }

  private async setHostScheduleStatus(scheduleId: string, sessionId: string, status: 'active' | 'inactive'): Promise<void> {
    const schedule = this.ctx.get('schedule') as (DshScheduleService & {
      pause?: (request: { sessionId: SessionId; id: string }) => Promise<unknown>
      resume?: (request: { sessionId: SessionId; id: string }) => Promise<unknown>
    }) | undefined
    if (schedule !== undefined && scheduleUsesTimingApi(schedule)) {
      const updated = await schedule.edit?.({ id: scheduleId, action: 'update', patch: { active: status === 'active' } })
      if (scheduleWriteRejected(updated)) {
        this.warnScheduled(`aamp: schedule ${scheduleId} was not ${status === 'active' ? 'resumed' : 'paused'}`)
      }
      return
    }
    const activity = status === 'inactive' ? schedule?.pause : schedule?.resume
    if (schedule !== undefined && activity !== undefined) {
      await activity.call(schedule, { sessionId: brandString<SessionId>(sessionId), id: scheduleId })
      return
    }
    const table = this.hostScheduleTable()
    if (table === undefined) {
      this.warnScheduled(`aamp: schedule domain is not open; left ${scheduleId} unchanged instead of deleting it`)
      return
    }
    const current = table.get(scheduleId)
    if (current === undefined || current.sessionId !== sessionId) {
      this.warnScheduled(`aamp: schedule ${scheduleId} is not bound to ${sessionId}; it was not deleted`)
      return
    }
    if (current.status !== status) await table.put(scheduleId, { ...current, status })
    this.requestHostScheduleDrive()
  }

  private async pauseHostSchedule(task: ScheduledTaskRecord): Promise<void> {
    if (task.scheduleId === undefined) return
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    const existing = schedule === undefined || task.scheduleId === undefined ? undefined : await this.findHostSchedule(schedule, task.scheduleId)
    if (existing?.status === 'active') await this.setHostScheduleStatus(existing.id, existing.sessionId, 'inactive')
  }

  private async deleteHostSchedule(task: ScheduledTaskRecord): Promise<void> {
    if (task.scheduleId === undefined) return
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    if (schedule !== undefined && scheduleUsesTimingApi(schedule)) {
      await schedule.edit?.({ id: task.scheduleId, action: 'delete' })
      return
    }
    if (schedule !== undefined && task.sessionId !== undefined && schedule.delete !== undefined) {
      await schedule.delete({ sessionId: brandString<SessionId>(task.sessionId), id: task.scheduleId })
      return
    }
    const table = this.hostScheduleTable()
    const current = table?.get(task.scheduleId)
    if (current?.sessionId !== task.sessionId) {
      throw new Error(`Scheduled task ${task.taskId} is missing its bound schedule service`)
    }
    if (table?.delete === undefined) {
      throw new Error(`Scheduled task ${task.taskId} cannot be permanently deleted because its schedule table is read-only`)
    }
    await table.delete(task.scheduleId)
  }

  private noteDeliveryHistoryMismatch(scheduleId: string | undefined): void {
    if (scheduleId === undefined) return
    const row = this.hostScheduleTable()?.get(scheduleId)
    const tail = row?.deliveryHistory?.records?.at(-1)
    if (row?.lastDelivery !== undefined && tail?.messageId !== undefined && tail.messageId !== row.lastDelivery.messageId) {
      this.warnScheduled(`aamp: schedule ${scheduleId} deliveryHistory does not match lastDelivery`)
    }
  }

  private async syncTaskClock(task: ScheduledTaskRecord): Promise<ScheduledTaskRecord> {
    const schedule = this.ctx.get('schedule') as DshScheduleService | undefined
    if (schedule === undefined || task.scheduleId === undefined) return task
    const record = await this.findHostSchedule(schedule, task.scheduleId)
    if (record === undefined) return task
    this.noteDeliveryHistoryMismatch(task.scheduleId)
    const clock = reconcileScheduleClock(task, { scheduledAt: record.scheduledAt, lastDelivery: record.lastDelivery }, now())
    if (!scheduleClockChanged(task, clock)) return task
    const next: ScheduledTaskRecord = { ...task, ...clock, updatedAt: now() }
    await this.scheduledTasks().put(task.taskId, next)
    return next
  }

  private async onScheduleChanged(): Promise<void> {
    if (this.domain === undefined || this.stopping) return
    await this.withScheduledTaskLock(async () => {
      for (const task of this.scheduledTaskRecords()) {
        if (task.retired === true) continue
        await this.syncTaskClock(this.scheduledTasks().get(task.taskId) ?? task)
      }
      await this.expireUnfinishedRuns()
    })
    this.armRetryTimer()
  }

  private async expireUnfinishedRuns(): Promise<void> {
    const nowMs = Date.now()
    for (const task of this.scheduledTaskRecords()) {
      if (task.retired === true || !unfinishedRunExpired(task, nowMs)) continue
      await this.recordScheduledFailure(task.taskId, 'scheduled prompt did not complete before the grace period')
    }
  }

  private async recordScheduledFailure(taskId: string, error: string): Promise<void> {
    const task = this.requireScheduledTask(taskId)
    const failureCount = Math.min(SCHEDULE_RETRY_LIMIT, (task.failureCount ?? 0) + 1)
    const exhausted = failureCount >= SCHEDULE_RETRY_LIMIT
    const timestamp = now()
    const nextRetryAt = exhausted ? undefined : new Date(Date.now() + scheduleRetryDelayMs(failureCount)).toISOString()
    await this.scheduledTasks().update(taskId, current => {
      const { nextRetryAt: _previousRetry, ...rest } = current
      return {
        ...rest,
        failureCount,
        lastStatus: 'failed',
        lastError: truncateReportText(error, 2000),
        lastAlertAt: timestamp,
        ...(nextRetryAt !== undefined ? { nextRetryAt } : {}),
        updatedAt: timestamp,
      }
    })
    this.warnScheduled(`aamp: scheduled task ${taskId} failed (${failureCount}/${SCHEDULE_RETRY_LIMIT})${exhausted ? '; retries exhausted until the next calendar run' : `; retry at ${nextRetryAt}`}: ${error}`)
  }

  private armRetryTimer(): void {
    if (this.scheduledRetryTimer !== undefined) clearTimeout(this.scheduledRetryTimer)
    this.scheduledRetryTimer = undefined
    if (this.domain === undefined || this.stopping) return
    const nowMs = Date.now()
    let nextAt: number | undefined
    for (const task of this.scheduledTaskRecords()) {
      if (task.retired === true || !task.enabled) continue
      if (task.nextRetryAt !== undefined) {
        const at = Date.parse(task.nextRetryAt)
        if (Number.isFinite(at)) nextAt = nextAt === undefined ? at : Math.min(nextAt, at)
      }
      if (task.unfinishedDeliveryMessageId !== undefined && task.deliveryOpenedAt !== undefined && task.lastStatus !== 'completed') {
        const at = Date.parse(task.deliveryOpenedAt) + SCHEDULE_RUN_GRACE_MS
        if (Number.isFinite(at)) nextAt = nextAt === undefined ? at : Math.min(nextAt, at)
      }
    }
    if (nextAt === undefined) return
    const delay = Math.max(0, Math.min(nextAt - nowMs, 2_147_483_647))
    this.scheduledRetryTimer = setTimeout(() => {
      this.scheduledRetryTimer = undefined
      void this.processDueRetries().catch(error => { this.warnScheduled(`aamp: scheduled retry failed: ${String(error)}`) })
    }, delay)
    this.scheduledRetryTimer.unref?.()
  }

  private async processDueRetries(): Promise<void> {
    if (this.stopping || this.domain === undefined) return
    const pending: Array<{ taskId: string; runId: string }> = []
    await this.withScheduledTaskLock(async () => {
      await this.expireUnfinishedRuns()
      const nowMs = Date.now()
      for (const task of this.scheduledTaskRecords()) {
        if (task.retired === true || !task.enabled) continue
        const decision = decideScheduledTaskGate({
          taskId: task.taskId,
          enabled: task.enabled,
          lastStatus: task.lastStatus,
          lastRunId: task.lastRunId,
          lastRunDate: task.lastRunDate,
          lastRunAt: task.lastRunAt,
          updatedAt: task.updatedAt,
          failureCount: task.failureCount,
          nextRetryAt: task.nextRetryAt,
          currentDate: scheduleLocalDate(new Date(), task.timeZone),
          intervalDays: task.intervalDays,
          nowMs,
        })
        if (!decision.due || (decision.reason !== 'retry' && decision.reason !== 'stale-run')) continue
        let claimed = false
        await this.scheduledTasks().update(task.taskId, current => {
          const again = decideScheduledTaskGate({
            taskId: current.taskId,
            enabled: current.enabled,
            lastStatus: current.lastStatus,
            lastRunId: current.lastRunId,
            lastRunDate: current.lastRunDate,
            lastRunAt: current.lastRunAt,
            updatedAt: current.updatedAt,
            failureCount: current.failureCount,
            nextRetryAt: current.nextRetryAt,
            currentDate: scheduleLocalDate(new Date(), current.timeZone),
            intervalDays: current.intervalDays,
            nowMs: Date.now(),
          })
          if (!again.due || again.runId !== decision.runId) return current
          claimed = true
          return { ...current, lastRunId: again.runId, lastStatus: 'running', lastError: undefined, updatedAt: now() }
        })
        if (claimed) pending.push({ taskId: task.taskId, runId: decision.runId })
      }
    })
    for (const item of pending) {
      try {
        await this.enqueueScheduledPrompt(item.taskId, item.runId)
      } catch (error) {
        await this.withScheduledTaskLock(async () => {
          await this.recordScheduledFailure(item.taskId, error instanceof Error ? error.message : String(error))
        })
      }
    }
    this.armRetryTimer()
  }

  private async enqueueScheduledPrompt(taskId: string, runId: string): Promise<void> {
    const task = this.requireScheduledTask(taskId)
    if (task.sessionId === undefined) throw new Error(`Scheduled task ${taskId} has no session`)
    const resolved = await this.resolveAgent(task.sessionId)
    this.applyInboundPermissions(resolved.agent.session)
    const message = createUserMessage({
      content: [{ type: 'text', text: [
        scheduledTaskPrompt(task.taskId, task.prompt),
        '',
        `这是同一次定时任务的失败重试，不是新的日程。runId=${runId}。先调用 aamp_scheduled_task_gate；如果返回 due=false，不要发送。`,
      ].join('\n') }],
      source: { kind: 'aamp', from: this.ownerEmail() ?? 'schedule', taskId, messageId: runId, form: 'relay' },
    }) as unknown as Parameters<typeof resolved.agent.followup>[0]
    resolved.agent.followup(message)
    const flushed = await this.ctx.sessions.flush(resolved.agent.session)
    if (!flushed) throw new Error(`Session persistence did not acknowledge scheduled retry ${runId}`)
  }

  private async dailyReportContext(requestedDate?: string, requestedTimeZone?: string): Promise<Record<string, unknown>> {
    const timeZone = normalizeTimeZone(requestedTimeZone?.trim() || DEFAULT_CONFIG.scheduleTimeZone, DEFAULT_CONFIG.scheduleTimeZone)
    const date = requestedDate?.trim() || localDate(new Date(), timeZone)
    const tasks = await this.listTasks()
    const filtered = tasks
      .map(task => ({
        ...task,
        messages: task.messages.filter(message => !message.receiveOnly && message.intent !== 'mail.message' && localDate(message.timestamp, timeZone) === date),
      }))
      .filter(task => task.messages.length > 0)
      .map(task => ({
        taskId: task.taskId,
        channelId: task.channelId,
        title: task.title,
        peer: task.peer,
        direction: task.direction,
        status: task.status,
        sessionId: task.sessionId,
        workspacePath: task.workspacePath,
        lastMessageAt: task.lastMessageAt,
        messages: task.messages.map(message => ({
          messageId: message.messageId,
          mailbox: message.mailbox,
          direction: message.direction,
          from: message.from,
          to: message.to,
          title: message.title,
          status: message.status,
          timestamp: message.timestamp,
          body: truncateReportText(message.bodyText ?? message.output ?? message.question ?? message.blockedReason ?? message.error ?? '', 4000),
        })),
      }))
    return {
      date,
      timeZone,
      generatedAt: now(),
      workspacePath: this.defaultWorkspacePathSync(),
      mailbox: this.ownerEmail(),
      taskCount: filtered.length,
      tasks: filtered,
    }
  }

  private async listWorkspaces(): Promise<AampWorkspaceView[]> {
    const currentPath = await this.defaultWorkspacePath().catch(() => undefined)
    const configuredPath = readConfig(this.config.workspacePath)?.trim()
    if (configuredPath !== undefined && await this.ctx.workspaceRegistry.resolveByPath(configuredPath) === undefined) {
      await this.ctx.workspaceRegistry.create(configuredPath).catch(() => {})
    }
    return this.ctx.workspaceRegistry.list().map(workspace => ({
      id: String(workspace.id),
      path: workspace.path,
      title: workspace.title,
      current: workspace.path === currentPath,
    }))
  }

  private async setDefaultWorkspace(path: string): Promise<AampWorkspaceView[]> {
    const workspacePath = path.trim()
    if (!isAbsolute(workspacePath)) throw new Error('workspacePath must be absolute')
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(workspacePath)
      ?? await this.ctx.workspaceRegistry.create(workspacePath)
    const previous = this.storedPreferences()
    await this.preferences().put(this.preferenceKey(), { ...previous, workspacePath: workspace.path })
    for (const task of this.scheduledTaskRecords()) {
      if (task.workspacePath === workspace.path) continue
      await this.scheduledTasks().put(task.taskId, {
        ...task,
        workspacePath: workspace.path,
        sessionId: undefined,
        updatedAt: now(),
      })
    }
    await this.ensureScheduledTasks().catch(error => {
      this.ctx.logger.warn(`aamp: scheduled task workspace update failed: ${String(error)}`)
    })
    return this.listWorkspaces()
  }

  private async setTaskWorkspace(taskId: string, path: string): Promise<AampWorkspaceView[]> {
    const workspacePath = path.trim()
    if (!isAbsolute(workspacePath)) throw new Error('workspacePath must be absolute')
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(workspacePath)
      ?? await this.ctx.workspaceRegistry.create(workspacePath)
    const thread = this.threads().get(taskId)
    if (!thread) throw new Error(`No AAMP thread is mapped for ${taskId}`)
    if (thread.ownerEmail !== undefined && normalizeMailbox(thread.ownerEmail) !== this.requireConfiguredEmail().toLowerCase()) {
      throw new Error(`AAMP task ${taskId} belongs to another mailbox`)
    }
    await this.authorizeThreadExchange(thread, this.requireConfiguredEmail())
    const sessionId = await this.createSessionForPeer(thread.title, workspace.path)
    const channel = this.channelForThread(thread)
    const channelId = channel?.channelId ?? thread.channelId ?? channelIdFor(thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey, thread.groupId))
    const channelKey = channel?.channelKey ?? thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey, thread.groupId)
    const updatedChannel: ChannelRecord = {
      ...(channel ?? {}),
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      ...(thread.groupId ? { groupId: thread.groupId } : {}),
      channelId,
      channelKey,
      peer: channel?.peer ?? thread.peer,
      title: channel?.title ?? thread.title,
      sessionId,
      workspacePath: workspace.path,
      lastMessageAt: channel?.lastMessageAt ?? thread.lastMessageAt,
    }
    await this.channels().put(channelId, updatedChannel)
    const channelTaskIds = new Set([taskId])
    for (const [key, current] of this.threads().entries()) {
      const belongsToChannel = current.taskId === taskId || current.channelId === channelId || (current.channelId === undefined && (current.channelKey ?? channelKeyFor(current.peer, current.title, current.sessionKey, current.groupId)) === channelKey)
      if (belongsToChannel && this.belongsToOwner(current.ownerEmail) && current.groupId === thread.groupId) {
        channelTaskIds.add(current.taskId)
        await this.threads().put(key, { ...current, channelId, channelKey, sessionId, workspacePath: workspace.path })
      }
    }
    for (const [key, current] of this.deliveries().entries()) {
      const belongsToChannel = current.channelId === channelId || channelTaskIds.has(current.taskId)
      if (belongsToChannel && this.belongsToOwner(current.ownerEmail) && current.groupId === thread.groupId) {
        await this.deliveries().put(key, { ...current, ...(thread.groupId ? { groupId: thread.groupId } : {}), channelId, sessionId, workspacePath: workspace.path })
      }
    }
    return this.listWorkspaces()
  }

  private deliveries() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('deliveries')
  }

  private threads() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('threads')
  }

  private channels() {
    if (!this.domain) throw new Error('AAMP storage is not open')
    return this.domain.table('channels')
  }

  private belongsToOwner(ownerEmail: string | undefined): boolean {
    const currentEmail = this.ownerEmail()
    return ownerEmail === undefined || currentEmail === undefined || normalizeMailbox(ownerEmail) === currentEmail
  }

  private channelForThread(thread: { channelId?: string; channelKey?: string; peer: string; title: string; sessionKey?: string; groupId?: string }): ChannelRecord | undefined {
    if (thread.channelId) {
      const stored = this.channels().get(thread.channelId)
      if (stored && this.belongsToOwner(stored.ownerEmail) && stored.groupId === thread.groupId) return stored
    }
    const channelKey = thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey, thread.groupId)
    for (const [, channel] of this.channels().entries()) {
      if (this.belongsToOwner(channel.ownerEmail) && channel.groupId === thread.groupId && channel.channelKey === channelKey) return channel
    }
    return undefined
  }

  private findLegacyThread(peer: string, title: string, sessionKey?: string, groupId?: string): { taskId: string; sessionId: string; channelId?: string; channelKey?: string; sessionKey?: string; groupId?: string; peer: string; title: string; workspacePath?: string; lastMessageAt: string } | undefined {
    const normalizedPeer = normalizeMailbox(peer)
    const channelKey = channelKeyFor(peer, title, sessionKey, groupId)
    const matches = [...this.threads().entries()]
      .map(([, thread]) => thread)
      .filter(thread => this.belongsToOwner(thread.ownerEmail) && normalizeMailbox(thread.peer) === normalizedPeer)
      .filter(thread => groupId === undefined ? thread.groupId === undefined : thread.groupId === groupId)
      .filter(thread => {
        if (sessionKey && thread.sessionKey === sessionKey) return true
        return (thread.channelKey ?? channelKeyFor(thread.peer, thread.title, thread.sessionKey)) === channelKey
      })
      .sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
    return matches[0]
  }

  private async ensureChannel(input: {
    peer: string
    title: string
    workspacePath: string
    groupId?: string
    sessionKey?: string
    preferredSessionId?: string
  }): Promise<ChannelRecord> {
    const channelKey = channelKeyFor(input.peer, input.title, input.sessionKey, input.groupId)
    const channelId = channelIdFor(channelKey)
    const existing = this.channels().get(channelId)
    if (existing && this.belongsToOwner(existing.ownerEmail) && existing.groupId === input.groupId) {
      return existing
    }

    // The storage table is durable, but channel lookup and session creation are
    // separate operations. Serialize creation for one channel key so concurrent
    // sends cannot create multiple dsh sessions before either write is visible.
    const locks = this.channelCreationLocks ??= new Map<string, Promise<void>>()
    const previous = locks.get(channelId)
    if (previous) await previous

    let release!: () => void
    const lock = new Promise<void>(resolve => { release = resolve })
    locks.set(channelId, lock)
    try {
      const current = this.channels().get(channelId)
      if (current && this.belongsToOwner(current.ownerEmail) && current.groupId === input.groupId) {
        return current
      }
      const legacyThread = this.findLegacyThread(input.peer, input.title, input.sessionKey, input.groupId)
      const sessionId = input.preferredSessionId ?? legacyThread?.sessionId ?? await this.createSessionForPeer(input.title, input.workspacePath)
      const channel: ChannelRecord = {
        ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
        ...(input.groupId ? { groupId: input.groupId } : {}),
        channelId,
        channelKey,
        peer: input.peer,
        title: input.title,
        sessionId,
        ...(input.workspacePath ? { workspacePath: input.workspacePath } : {}),
        lastMessageAt: legacyThread?.lastMessageAt ?? now(),
      }
      await this.channels().put(channelId, channel)
      return channel
    } finally {
      release()
      if (locks.get(channelId) === lock) locks.delete(channelId)
    }
  }

  private async ensureChannelForThread(thread: ThreadRecord, workspacePath: string): Promise<ChannelRecord> {
    const existing = this.channelForThread(thread)
    if (existing) return existing
    return this.ensureChannel({
      peer: thread.peer,
      title: thread.title,
      workspacePath,
      ...(thread.groupId ? { groupId: thread.groupId } : {}),
      ...(thread.sessionKey ? { sessionKey: thread.sessionKey } : {}),
      preferredSessionId: thread.sessionId,
    })
  }

  private deliveryKey(messageId: string, mailbox: AampMailbox): string {
    const direct = this.deliveries().get(messageId)
    if (direct === undefined) return messageId
    if (direct.ownerEmail && !this.belongsToOwner(direct.ownerEmail)) return `${this.ownerEmail()}\n${mailbox}\n${messageId}`
    const directMailbox = direct.mailbox ?? (direct.from === readConfig(this.config.email) ? 'outbox' : 'inbox')
    return directMailbox === mailbox ? messageId : `${messageId}:${mailbox}`
  }

  private findThread(task: ThreadLookupTask, groupId?: string) {
    const table = this.threads() as { get?: (key: string) => ThreadRecord | undefined; entries?: () => Iterable<[string, ThreadRecord]> }
    const direct = typeof table.get === 'function' ? table.get(task.taskId) : undefined
    const threads = [
      ...(direct ? [direct] : []),
      ...(typeof table.entries === 'function' ? [...table.entries()].map(([, thread]) => thread) : []),
    ]
      .filter((thread, index, all) => all.findIndex(candidate => candidate.taskId === thread.taskId) === index)
      .filter(thread => this.belongsToOwner(thread.ownerEmail))
    return resolveThreadForTask(threads, task, groupId)
  }

  private async handleDispatch(task: TaskDispatch): Promise<void> {
    const email = readConfig(this.config.email)?.trim().toLowerCase()
    if (!email || task.to.trim().toLowerCase() !== email) {
      this.ctx.logger.warn(`aamp: ignored task ${task.taskId} addressed to ${task.to}; current mailbox is ${email ?? 'unconfigured'}`)
      return
    }
    // A receive-only contact remains visible in the local mailbox, but its
    // task must never create a session, receive an ACK, call the model, or
    // enter the execution path.
    if (this.hasDeliveredInboundDispatch(task.taskId)) return
    const explicitGroupId = taskGroupId(task)
    if (this.contactPermission(task.from, task) !== 'execute') {
      if (explicitGroupId !== undefined && await this.authorizeInboundDispatch(task, false) === undefined) return
      await this.recordReceiveOnlyDispatch(task, explicitGroupId)
      return
    }
    const active = this.activeDispatches.get(task.messageId)
    if (active) return active
    const groupContext = await this.authorizeInboundDispatch(task)
    if (groupContext === undefined || !this.senderIsAllowed(task.from, task)) return
    await this.sendValidatedDispatchAck(task)
    const processing = this.processDispatch(task)
      .catch(async error => {
        const message = error instanceof Error ? error.message : String(error)
        this.ctx.logger.warn(`aamp: failed to process ${task.messageId}: ${message}`)
        const timestamp = now()
        await this.deliveries().put(this.deliveryKey(task.messageId, 'inbox'), {
          ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
          ...(groupContext.groupIds[0] ? { groupId: groupContext.groupIds[0] } : {}),
          messageId: task.messageId,
          taskId: task.taskId,
          intent: task.intent,
          mailbox: 'inbox',
          status: 'failed',
          error: message,
          from: task.from,
          to: task.to,
          receivedAt: timestamp,
          updatedAt: timestamp,
        })
      })
      .finally(() => {
        if (this.activeDispatches.get(task.messageId) === processing) this.activeDispatches.delete(task.messageId)
      })
    this.activeDispatches.set(task.messageId, processing)
    return processing
  }

  private async inboxAttachments(items: MailMessage['attachments'], key: string): Promise<AttachmentRecord[]> {
    if (!items?.length) return []
    const directory = createHash('sha256').update(key).digest('hex')
    try {
      return await downloadReceivedAttachments(this.requireClient(), items, directory, this.config.maxAttachmentBytes)
    } catch (error) {
      this.ctx.logger.warn(`Mailbox attachment unavailable: ${String(error)}`)
      return items.map(({ filename, contentType, size, blobId }) => ({ filename, contentType, size, blobId }))
    }
  }

  /** Save regular mailbox mail without sending it through the AAMP executor. */
  private async handleOrdinaryMail(message: MailMessage): Promise<void> {
    const owner = this.requireConfiguredEmail().toLowerCase()
    if (message.to.trim().toLowerCase() !== owner) return
    const taskId = `mail:${createHash('sha256').update(owner).update('\n').update(message.messageId).digest('hex').slice(0, 32)}`
    const inboundKey = this.deliveryKey(message.messageId, 'inbox')
    if (this.deliveries().get(inboundKey) !== undefined) return
    const attachments = await this.inboxAttachments(message.attachments, taskId)
    const timestamp = message.receivedAt || now()
    await this.deliveries().put(inboundKey, {
      ownerEmail: owner,
      messageId: message.messageId,
      taskId,
      intent: 'mail.message',
      mailbox: 'inbox',
      status: 'delivered',
      title: message.subject || '(无主题)',
      bodyText: message.bodyText,
      ...(attachments.length ? { attachments } : {}),
      from: message.from,
      to: message.to,
      receivedAt: timestamp,
      updatedAt: now(),
    })
  }

  private async recordReceiveOnlyDispatch(task: TaskDispatch, groupId?: string): Promise<void> {
    const inboundKey = this.deliveryKey(task.messageId, 'inbox')
    if (this.deliveries().get(inboundKey) !== undefined) return
    const timestamp = eventTimestamp(task)
    const attachments = await this.inboxAttachments(task.attachments, task.messageId)
    await this.deliveries().put(inboundKey, {
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      ...(groupId ? { groupId } : {}),
      messageId: task.messageId,
      taskId: task.taskId,
      intent: task.intent,
      mailbox: 'inbox',
      status: 'delivered',
      title: task.title || task.subject,
      bodyText: task.bodyText,
      blockedReason: '联系人权限为仅收件，未触发 Agent。',
      ...(attachments.length ? { attachments } : {}),
      from: task.from,
      to: task.to,
      receivedAt: timestamp,
      updatedAt: now(),
    })
    const output = readConfig(this.config.defaultReply)?.trim()
    if (!output || this.deliveries().get(`default-reply:${task.messageId}`) !== undefined) return
    const email = this.requireConfiguredEmail().toLowerCase()
    try {
      await this.requireClient().sendResult({
        to: task.from,
        taskId: task.taskId,
        status: 'completed',
        output,
        rawBodyText: output,
        inReplyTo: task.messageId,
      })
      const repliedAt = now()
      await this.deliveries().put(`default-reply:${task.messageId}`, {
        ownerEmail: email,
        messageId: `default-reply:${task.messageId}`,
        taskId: task.taskId,
        intent: 'task.result',
        mailbox: 'outbox',
        status: 'delivered',
        resultStatus: 'completed',
        output,
        from: email,
        to: task.from,
        receivedAt: repliedAt,
        updatedAt: repliedAt,
      })
    } catch (error) {
      this.ctx.logger.warn(`aamp: default reply failed for ${task.messageId}: ${String(error)}`)
    }
  }

  private runInbound(key: string, operation: () => Promise<void>, propagateErrors = false): Promise<void> {
    const active = this.activeInbound.get(key)
    if (active) return active
    const pending = operation()
      .catch(error => {
        const message = error instanceof Error ? error.message : String(error)
        this.ctx.logger.warn(`aamp: failed to process ${key}: ${message}`)
        if (propagateErrors) throw error
      })
      .finally(() => {
        if (this.activeInbound.get(key) === pending) this.activeInbound.delete(key)
      })
    this.activeInbound.set(key, pending)
    return pending
  }

  private bindAckGate(client: RuntimeAampClient): void {
    const gated = client as AampClient & {
      shouldSendAck?: (payload: { to?: string; taskId?: string; messageId?: string }) => boolean
      recordSentAck?: (payload: { to: string; taskId: string; messageId?: string }) => Promise<void>
      releaseAckClaim?: (payload: { taskId?: string }) => void
    }
    // Auto-ack runs before the inbox row exists. Claim by taskId, and only
    // persist the outbox ack after SMTP accepts it.
    // The SDK auto-ACK callback does not expose the sender address, so it
    // cannot make the group decision. Suppress that callback and send the ACK
    // from handleDispatch() after the asynchronous group check succeeds.
    gated.shouldSendAck = () => false
    gated.recordSentAck = payload => this.recordSentAck(payload)
    gated.releaseAckClaim = payload => { this.releaseAckClaim(payload.taskId) }
  }

  private async reconcileHistorical(client: RuntimeAampClient): Promise<number> {
    this.historicalAckSuppressions += 1
    try {
      return await client.reconcileRecentEmails(this.config.reconcileLimit, { includeHistorical: true })
    } finally {
      this.historicalAckSuppressions -= 1
    }
  }

  private shouldSendDispatchAck(messageIdOrPayload: string | undefined | { to?: string; taskId?: string; messageId?: string }): boolean {
    if (this.historicalAckSuppressions > 0) return false
    const payload = typeof messageIdOrPayload === 'string' || messageIdOrPayload === undefined
      ? { messageId: messageIdOrPayload }
      : messageIdOrPayload
    const messageId = payload.messageId?.trim()
    const taskId = payload.taskId?.trim()
    if (!messageId && !taskId) return false
    if (taskId && this.ackClaims().has(taskId)) return false
    if (taskId && this.hasDispatchReceipt(taskId)) return false
    if (messageId && this.deliveries().get(this.deliveryKey(messageId, 'inbox')) !== undefined) return false
    if (taskId) this.ackClaims().add(taskId)
    return true
  }

  private async authorizeInboundDispatch(task: TaskDispatch, requireExecution = true): Promise<GroupContext | undefined> {
    if (requireExecution && !this.senderIsAllowed(task.from, task)) {
      this.ctx.logger.warn(`aamp: rejected inbound task ${task.taskId} from ${normalizeMailbox(task.from)}; sender is not on the local allowlist`)
      return undefined
    }
    const groupResolver = this.groupDirectoryConfigured() ? this.groupResolver : undefined
    const context = groupResolver === undefined
      ? (this.groupDirectoryRequired() ? undefined : this.localGroupContext(task.from))
      : await groupResolver.exchangeContext(task.from, task.to).catch(error => {
          const message = error instanceof Error ? error.message : String(error)
          this.ctx.logger.warn(`aamp: rejected inbound task ${task.taskId} before ACK: ${message}`)
          return undefined
        })
    if (context === undefined) return undefined
    const explicitGroupId = taskGroupId(task)
    if (explicitGroupId === undefined) return context
    if (!context.groupIds.includes(explicitGroupId)) {
      this.ctx.logger.warn(`aamp: rejected inbound task ${task.taskId}; sender is not an active member of group ${explicitGroupId}`)
      return undefined
    }
    const selected = context.groupIds.indexOf(explicitGroupId)
    return {
      ...context,
      groupIds: [explicitGroupId],
      groupNames: [context.groupNames[selected] ?? explicitGroupId],
      targetGroupId: explicitGroupId,
      resolvedAt: now(),
    }
  }

  private async sendValidatedDispatchAck(task: TaskDispatch): Promise<void> {
    if (this.historicalAckSuppressions > 0 || this.hasDispatchReceipt(task.taskId)) return
    if (!this.shouldSendDispatchAck({ taskId: task.taskId, messageId: task.messageId })) return
    const client = this.requireClient() as unknown as {
      smtpSender?: { sendAck: (input: { to: string; taskId: string; inReplyTo?: string }) => Promise<void> }
    }
    try {
      if (client.smtpSender === undefined) throw new Error('AAMP SDK does not expose its ACK sender')
      await client.smtpSender.sendAck({ to: task.from, taskId: task.taskId, inReplyTo: task.messageId })
      await this.recordSentAck({ to: task.from, taskId: task.taskId, messageId: task.messageId })
    } catch (error) {
      this.releaseAckClaim(task.taskId)
      this.ctx.logger.warn(`aamp: failed to send validated ACK for ${task.taskId}: ${String(error)}`)
    }
  }

  private ackClaims(): Set<string> {
    this.pendingAckTaskIds ??= new Set()
    return this.pendingAckTaskIds
  }

  private releaseAckClaim(taskId: string | undefined): void {
    const id = taskId?.trim()
    if (id) this.ackClaims().delete(id)
  }

  private async recordSentAck(payload: { to: string; taskId: string; messageId?: string }): Promise<void> {
    const taskId = payload.taskId.trim()
    const to = payload.to.trim()
    const from = readConfig(this.config.email)?.trim()
    if (!taskId || !to || !from) return
    const timestamp = now()
    const messageId = `ack-out:${taskId}`
    const thread = this.domain === undefined ? undefined : this.threads().get(taskId)
    try {
      const groupId = thread?.groupId
      await this.deliveries().put(messageId, {
        ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
        ...(groupId ? { groupId } : {}),
        messageId,
        taskId,
        intent: 'task.ack',
        mailbox: 'outbox',
        status: 'delivered',
        from,
        to,
        receivedAt: timestamp,
        updatedAt: timestamp,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`aamp: failed to record ack for ${taskId}: ${message}`)
    }
    const groupResolver = this.groupDirectoryConfigured() ? this.groupResolver : undefined
    if (groupResolver !== undefined) {
      const context = await groupResolver.exchangeContext(from, to).catch(() => undefined)
      if (context !== undefined) this.recordAampConversation(context, {
        messageId,
        taskId,
        intent: 'task.ack',
        from,
        to,
        occurredAt: timestamp,
        ...(thread?.channelId ? { channelId: thread.channelId } : {}),
        ...(thread?.sessionId ? { sessionId: thread.sessionId } : {}),
      })
    }
  }

  private deliveryEntries(): Iterable<[string, DeliveryRecord]> {
    const table = this.deliveries() as { entries?: () => Iterable<[string, DeliveryRecord]> }
    return table.entries?.() ?? []
  }

  private hasDispatchReceipt(taskId: string): boolean {
    for (const [, record] of this.deliveryEntries()) {
      if (record.taskId !== taskId) continue
      const mailbox = this.recordMailbox(record)
      if (mailbox === 'inbox' && (record.intent === 'task.dispatch' || record.intent === 'task.dispatch.part')) return true
      if (mailbox === 'outbox' && record.intent === 'task.ack') return true
    }
    return false
  }

  private hasDeliveredInboundDispatch(taskId: string): boolean {
    for (const [, record] of this.deliveryEntries()) {
      if (record.taskId !== taskId || record.status !== 'delivered') continue
      if (this.recordMailbox(record) !== 'inbox') continue
      if (record.intent === 'task.dispatch' || record.intent === 'task.dispatch.part') return true
    }
    return false
  }

  private hasInboundIntent(taskId: string, intent: string, output?: string): boolean {
    for (const [, record] of this.deliveryEntries()) {
      if (record.taskId !== taskId || record.intent !== intent || record.status !== 'delivered') continue
      if (this.recordMailbox(record) !== 'inbox') continue
      if (output !== undefined && (record.output ?? '') !== output) continue
      return true
    }
    return false
  }

  private recordMailbox(record: DeliveryRecord): AampMailbox {
    return record.mailbox ?? (record.from === readConfig(this.config.email) ? 'outbox' : 'inbox')
  }

  private partKey(groupId: string, index: number): string {
    return `part:${groupId}:${index}`
  }

  private withGroupChange<T>(groupId: string, operation: () => Promise<T>): Promise<T> {
    return this.serialized(`roster:${this.groupKey(groupId)}`, operation)
  }

  private async serialized<T>(groupId: string, operation: () => Promise<T>): Promise<T> {
    const queue = this.operationQueues ??= new Map<string, Promise<void>>()
    const previous = queue.get(groupId) ?? Promise.resolve()
    const current = previous.catch(() => {}).then(operation)
    const done = current.then(() => {}, () => {})
    queue.set(groupId, done)
    try {
      return await current
    } finally {
      if (queue.get(groupId) === done) queue.delete(groupId)
    }
  }

  private storedParts(groupId: string, task: TaskDispatch): Array<{ part: ParsedBodyPart; record: DeliveryRecord }> {
    return [...this.deliveries().entries()]
      .map(([, record]) => record)
      .filter(record => record.intent === 'task.dispatch.part' && this.belongsToOwner(record.ownerEmail)
        && normalizeMailbox(record.from) === normalizeMailbox(task.from) && normalizeMailbox(record.to) === normalizeMailbox(task.to))
      .flatMap(record => {
        const part = parseBodyPart(record.bodyText ?? '')
        return part?.groupId === groupId ? [{ part, record }] : []
      })
      .sort((left, right) => left.part.index - right.part.index)
  }

  private async collectBodyPart(task: TaskDispatch, part: ParsedBodyPart, groupId?: string): Promise<void> {
    const timestamp = eventTimestamp(task)
    const truncated = partWasTruncated(part)
    await this.deliveries().put(this.partKey(part.groupId, part.index), {
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      ...(groupId ? { groupId } : {}),
      messageId: task.messageId,
      taskId: task.taskId,
      intent: 'task.dispatch.part',
      mailbox: 'inbox',
      status: truncated ? 'failed' : 'received',
      ...(truncated ? { error: `AAMP part ${part.index}/${part.total} of ${part.groupId} was truncated` } : {}),
      title: task.title || task.subject,
      bodyText: task.bodyText,
      from: task.from,
      to: task.to,
      receivedAt: timestamp,
      updatedAt: now(),
    })
    if (truncated) throw new Error(`AAMP part ${part.index}/${part.total} of ${part.groupId} was truncated and was not delivered`)
    const stored = this.storedParts(part.groupId, task)
    const total = stored[0]?.part.total
    if (total === undefined || stored.length !== total || stored.some(item => item.part.total !== total)) return
    if (stored.some(item => partWasTruncated(item.part))) throw new Error(`AAMP part group ${part.groupId} was truncated and was not delivered`)
    const assembled = assemblePayloads(stored.map(item => item.part))
    const canonical = stored.find(item => item.part.index === 1)
    if (assembled === undefined || canonical === undefined) return
    const existing = this.deliveries().get(this.deliveryKey(canonical.record.messageId, 'inbox'))
    if (existing?.status === 'delivered' && existing.mailbox === 'inbox') return
    await this.dispatchInbound({
      protocolVersion: task.protocolVersion,
      intent: 'task.dispatch',
      taskId: canonical.record.taskId,
      ...(task.dispatchContext ? { dispatchContext: task.dispatchContext } : {}),
      ...(task.sessionKey ? { sessionKey: task.sessionKey } : {}),
      title: canonical.record.title || task.title,
      priority: task.priority,
      ...(task.expiresAt ? { expiresAt: task.expiresAt } : {}),
      from: canonical.record.from,
      to: canonical.record.to,
      messageId: canonical.record.messageId,
      subject: canonical.record.title || task.subject,
      bodyText: assembled,
    })
    await this.acknowledgeExtraParts(stored, canonical.record.taskId)
  }

  private async acknowledgeExtraParts(stored: Array<{ part: ParsedBodyPart; record: DeliveryRecord }>, canonicalTaskId: string): Promise<void> {
    if (!this.client) return
    for (const item of stored) {
      if (item.part.index === 1 || !this.senderIsAllowed(item.record.from, item.record)) continue
      try {
        await this.client.sendResult({
          to: item.record.from,
          taskId: item.record.taskId,
          status: 'completed',
          output: `已并入分片组 ${item.part.groupId} 的第 1 片任务 ${canonicalTaskId}。请查看该任务的结果。`,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.ctx.logger.warn(`aamp: failed to close part ${item.part.index} of ${item.part.groupId}: ${message}`)
      }
    }
  }

  private async processDispatch(task: TaskDispatch): Promise<void> {
    const groupContext = await this.authorizeInboundDispatch(task)
    if (groupContext === undefined) return
    const part = parseBodyPart(task.bodyText)
    if (part) {
      await this.serialized(`parts:${part.groupId}`, () => this.collectBodyPart(task, part, groupContext.groupIds[0]))
      return
    }
    await this.dispatchInbound(task)
  }

  private async dispatchInbound(task: TaskDispatch, persistedAttachments?: AttachmentRecord[]): Promise<void> {
    const groupContext = await this.authorizeInboundDispatch(task)
    if (groupContext === undefined) return
    if (this.hasOutboundResult(task.taskId) || this.hasDeliveredInboundDispatch(task.taskId)) return
    const inboundKey = this.deliveryKey(task.messageId, 'inbox')
    const timestamp = eventTimestamp(task)
    const updatedAt = now()
    const attachments = persistedAttachments ?? (task.attachments?.length
      ? await downloadReceivedAttachments(this.requireClient(), task.attachments, task.taskId, this.config.maxAttachmentBytes)
      : [])
    const thread = this.findThread(task, groupContext.groupIds[0])
    const title = task.title || task.subject || thread?.title || `AAMP ${task.taskId}`
    const boundGroupId = taskGroupId(task)
    const groupWorkspace = boundGroupId === undefined ? undefined : await this.groupWorkspacePath(boundGroupId)
    const workspacePath = thread?.workspacePath ?? groupWorkspace ?? await this.defaultWorkspacePath()
    const sessionKey = task.sessionKey ?? thread?.sessionKey
    if (!this.senderIsAllowed(task.from, task)) return
    const channel = this.domain === undefined
      ? {
          channelId: thread?.channelId ?? channelIdFor(channelKeyFor(task.from, title, sessionKey, groupContext.groupIds[0])),
          channelKey: thread?.channelKey ?? channelKeyFor(task.from, title, sessionKey, groupContext.groupIds[0]),
          peer: task.from,
          title,
          sessionId: thread?.sessionId ?? await this.createSessionForPeer(title, workspacePath),
          ...(workspacePath ? { workspacePath } : {}),
          lastMessageAt: timestamp,
        } satisfies ChannelRecord
      : thread === undefined
        ? await this.ensureChannel({
            peer: task.from,
            title,
            workspacePath,
            ...(sessionKey ? { sessionKey } : {}),
            groupId: groupContext.groupIds[0],
          })
        : await this.ensureChannelForThread(thread, workspacePath)
    const sessionId = channel.sessionId
    if (this.domain !== undefined) {
      await this.threads().put(task.taskId, {
        ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
        taskId: task.taskId,
        ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}),
        channelId: channel.channelId,
        channelKey: channel.channelKey,
        groupId: groupContext.groupIds[0],
        sessionId,
        ...(sessionKey ? { sessionKey } : {}),
        peer: task.from,
        title,
        ...(workspacePath ? { workspacePath } : {}),
        lastMessageAt: timestamp,
      })
      await this.channels().put(channel.channelId, { ...channel, lastMessageAt: timestamp })
    }
    await this.deliveries().put(inboundKey, this.delivery(task, 'received', sessionId, timestamp, 'inbox', updatedAt, channel.channelId, attachments, groupContext.groupIds[0]))
    this.recordAampConversation(groupContext, {
      messageId: task.messageId,
      taskId: task.taskId,
      intent: task.intent,
      from: task.from,
      to: task.to,
      title,
      bodyText: task.bodyText,
      occurredAt: timestamp,
      channelId: channel.channelId,
      sessionId,
    })
    if (!this.senderIsAllowed(task.from, task)) return
    const resolved = await this.resolveAgent(sessionId)
    if (!this.senderIsAllowed(task.from, task)) return
    this.applyInboundPermissions(resolved.agent.session)
    const groupProfile = await this.groupProfileContext(groupContext.groupIds[0])
    const message = createUserMessage({
      content: [{ type: 'text', text: taskMessage(task, attachments, groupProfile) }],
      source: {
        kind: 'aamp',
        from: task.from,
        taskId: task.taskId,
        messageId: task.messageId,
        form: 'relay',
      },
    }) as unknown as Parameters<typeof resolved.agent.followup>[0]
    const snapshotEvents = typeof (resolved.agent.session as unknown as { snapshotEvents?: unknown }).snapshotEvents === 'function'
      ? () => (resolved.agent.session as unknown as { snapshotEvents(): readonly unknown[] }).snapshotEvents()
      : undefined
    const eventCount = snapshotEvents?.().length ?? 0
    resolved.agent.followup(message)
    const whenIdle = (resolved.agent as { whenIdle?: () => Promise<void> }).whenIdle
    if (whenIdle !== undefined) await whenIdle.call(resolved.agent)
    const flushed = await this.ctx.sessions.flush(resolved.agent.session)
    if (!flushed) throw new Error(`Session persistence did not acknowledge AAMP task ${task.taskId}`)
    if (!this.hasOutboundResult(task.taskId) && snapshotEvents !== undefined) {
      const output = this.latestAssistantText(snapshotEvents().slice(eventCount))
      if (!output) throw new Error(`AAMP agent completed without a reply for task ${task.taskId}`)
      await this.sendReply(task.taskId, output, 'agent')
    }
    await this.deliveries().put(inboundKey, this.delivery(task, 'delivered', sessionId, timestamp, 'inbox', now(), channel.channelId, attachments, groupContext.groupIds[0]))
    if (this.domain !== undefined) {
      await this.channels().put(channel.channelId, { ...channel, lastMessageAt: compareTimestampDescending(channel.lastMessageAt, timestamp) >= 0 ? timestamp : channel.lastMessageAt })
    }
  }

  private hasOutboundResult(taskId: string): boolean {
    const table = this.deliveries() as { entries?: () => Iterable<[string, DeliveryRecord]> }
    return table.entries?.() !== undefined
      && [...table.entries()].some(([, record]) => record.taskId === taskId && record.mailbox === 'outbox' && record.intent === 'task.result')
  }

  private latestAssistantText(events: readonly unknown[]): string | undefined {
    for (const event of [...events].reverse()) {
      if (!isRecord(event) || event.type !== 'assistant/message' || !isRecord(event.data) || !isRecord(event.data.message)) continue
      const content = event.data.message.content
      if (!Array.isArray(content)) continue
      const text = content
        .filter(isRecord)
        .filter(block => block.type === 'text' && typeof block.text === 'string')
        .map(block => block.text as string)
        .join('\n')
        .trim()
      if (text) return text
    }
    return undefined
  }

  private async handleResult(result: TaskResult): Promise<void> {
    if (!await this.authorizeRelatedEvent(result.taskId, result.from, result.to)) return
    if (result.messageId && this.deliveries().get(this.deliveryKey(result.messageId, 'inbox'))?.status === 'delivered') return
    if (this.hasInboundIntent(result.taskId, 'task.result', result.output)) return
    const receivedAt = eventTimestamp(result)
    const attachments = result.attachments?.length
      ? await downloadReceivedAttachments(this.requireClient(), result.attachments, result.taskId, this.config.maxAttachmentBytes)
      : []
    const receiveOnly = !this.senderIsAllowed(result.from, result)
    if (result.messageId) await this.recordInbound(result.messageId, result.taskId, result.intent, result.from, result.to, {
      output: result.output,
      resultStatus: result.status,
      ...(attachments.length ? { attachments } : {}),
    }, receivedAt, receiveOnly)
    if (receiveOnly) return
    await this.deliverToThread(result.taskId, result.from, result.messageId, resultMessage(result, attachments), receivedAt)
    const thread = this.threads().get(result.taskId)
    const channelId = thread?.channelId
    const sessionId = thread?.sessionId
    const context = thread === undefined || this.ownerEmail() === undefined
      ? undefined
      : await this.authorizeThreadExchange(thread, this.ownerEmail() as string, result.from, 'inbound').catch(() => undefined)
    if (context !== undefined && result.messageId !== undefined) this.recordAampConversation(context, {
      messageId: result.messageId,
      taskId: result.taskId,
      intent: result.intent,
      from: result.from,
      to: result.to,
      output: result.output,
      occurredAt: receivedAt,
      ...(channelId ? { channelId } : {}),
      sessionId,
    })
  }

  private async handleHelp(help: TaskHelp): Promise<void> {
    if (!await this.authorizeRelatedEvent(help.taskId, help.from, help.to)) return
    if (help.messageId && this.deliveries().get(this.deliveryKey(help.messageId, 'inbox'))?.status === 'delivered') return
    const receivedAt = eventTimestamp(help)
    const receiveOnly = !this.senderIsAllowed(help.from, help)
    if (help.messageId) await this.recordInbound(help.messageId, help.taskId, help.intent, help.from, help.to, {
      question: help.question,
      blockedReason: help.blockedReason,
      resultStatus: 'help_needed',
    }, receivedAt, receiveOnly)
    if (receiveOnly) return
    await this.deliverToThread(help.taskId, help.from, help.messageId, helpMessage(help), receivedAt)
    const thread = this.threads().get(help.taskId)
    const channelId = thread?.channelId
    const sessionId = thread?.sessionId
    const context = thread === undefined || this.ownerEmail() === undefined
      ? undefined
      : await this.authorizeThreadExchange(thread, this.ownerEmail() as string, help.from, 'inbound').catch(() => undefined)
    if (context !== undefined && help.messageId !== undefined) this.recordAampConversation(context, {
      messageId: help.messageId,
      taskId: help.taskId,
      intent: help.intent,
      from: help.from,
      to: help.to,
      question: help.question,
      blockedReason: help.blockedReason,
      occurredAt: receivedAt,
      ...(channelId ? { channelId } : {}),
      sessionId,
    })
  }

  private async handleAck(ack: TaskAck): Promise<void> {
    if (!await this.authorizeRelatedEvent(ack.taskId, ack.from, ack.to)) return
    if (!this.senderIsAllowed(ack.from, ack)) return
    if (ack.messageId && this.deliveries().get(this.deliveryKey(ack.messageId, 'inbox'))?.status === 'delivered') return
    if (this.hasInboundIntent(ack.taskId, 'task.ack')) return
    const timestamp = now()
    const receivedAt = eventTimestamp(ack)
    for (const [key, record] of this.deliveries().entries()) {
      const mailbox = record.mailbox ?? (record.from === readConfig(this.config.email) ? 'outbox' : 'inbox')
      if (record.taskId !== ack.taskId || mailbox !== 'outbox' || record.status === 'delivered') continue
      await this.deliveries().put(key, { ...record, status: 'delivered', updatedAt: timestamp })
    }
    const thread = this.threads().get(ack.taskId)
    // Delivery receipts update the ledger only. They are not Agent input.
    if (ack.messageId && thread) await this.recordInbound(ack.messageId, ack.taskId, ack.intent, ack.from, ack.to, {}, receivedAt)
    if (thread && ack.messageId) {
      const owner = this.ownerEmail()
      const context = owner === undefined
        ? undefined
        : await this.authorizeThreadExchange(thread, owner, ack.from, 'inbound').catch(() => undefined)
      if (context !== undefined) this.recordAampConversation(context, {
        messageId: ack.messageId,
        taskId: ack.taskId,
        intent: ack.intent,
        from: ack.from,
        to: ack.to,
        occurredAt: receivedAt,
        ...(thread.channelId ? { channelId: thread.channelId } : {}),
        sessionId: thread.sessionId,
      })
    }
  }

  private async refreshDirectory(): Promise<void> {
    try {
      const baseUrl = (this.effectiveBaseUrl ?? readConfig(this.config.baseUrl))?.trim()
      if (!baseUrl) {
        // Third-party mailboxes do not provide a central AAMP directory. The
        // local cache and current account still form a usable directory.
        const currentEmail = readConfig(this.config.email)?.trim()
        if (currentEmail && !this.directoryCache.some(entry => entry.email.toLowerCase() === currentEmail.toLowerCase())) {
          this.directoryCache = [...this.directoryCache, { email: currentEmail, summary: null }]
            .filter(entry => entry.email !== '')
            .sort((left, right) => left.email.localeCompare(right.email))
        }
        this.directoryState = 'ready'
        this.directoryDetail = undefined
        return
      }
      const response = await fetch(new URL('/register/api/directory', baseUrl))
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const body = await response.json() as { agents?: unknown }
      if (!Array.isArray(body.agents)) throw new Error('invalid directory response')
      const currentEmail = readConfig(this.config.email)?.trim()
      const entries = body.agents
        .filter((entry): entry is { email: string; summary?: string | null } => isRecord(entry) && typeof entry.email === 'string')
        .map(entry => ({ email: entry.email.trim(), summary: entry.summary ?? null }))
      if (currentEmail && !entries.some(entry => entry.email.toLowerCase() === currentEmail.toLowerCase())) {
        entries.push({ email: currentEmail, summary: null })
      }
      this.directoryCache = entries
        .filter(entry => entry.email !== '')
        .sort((left, right) => left.email.localeCompare(right.email))
      this.directoryState = 'ready'
      this.directoryDetail = undefined
    } catch (error) {
      const currentEmail = readConfig(this.config.email)?.trim()
      const known = new Map<string, AampDirectoryEntry>()
      for (const entry of this.directoryCache) known.set(entry.email.toLowerCase(), entry)
      if (currentEmail) known.set(currentEmail.toLowerCase(), { email: currentEmail, summary: null })
      if (this.domain !== undefined) {
        for (const [, record] of this.deliveries().entries()) {
          for (const email of [record.from, record.to]) {
            if (email && !known.has(email.toLowerCase())) known.set(email.toLowerCase(), { email, summary: null })
          }
        }
      }
      this.directoryCache = [...known.values()].sort((left, right) => left.email.localeCompare(right.email))
      this.directoryState = 'unavailable'
      this.directoryDetail = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`aamp: local directory unavailable (${this.directoryDetail}); using cached addresses. This is not a mailbox disconnect.`)
    }
  }

  private async deliverToThread(taskId: string, from: string, messageId: string | undefined, text: string, activityAt = now()): Promise<void> {
    const thread = this.threads().get(taskId)
    if (!thread) {
      this.ctx.logger.warn(`aamp: ignoring ${taskId} because no local Session mapping exists`)
      return
    }
    if (!this.senderIsAllowed(from)) return
    const resolved = await this.resolveAgent(thread.sessionId)
    if (!this.senderIsAllowed(from)) return
    this.applyInboundPermissions(resolved.agent.session)
    const groupProfile = await this.groupProfileContext(thread.groupId)
    const message = createUserMessage({
      content: [{ type: 'text', text: groupProfile ? `${groupProfile}\n\n${text}` : text }],
      source: {
        kind: 'aamp',
        from,
        taskId,
        ...(messageId ? { messageId } : {}),
        form: 'relay',
      },
    }) as unknown as Parameters<typeof resolved.agent.followup>[0]
    resolved.agent.followup(message)
    const whenIdle = (resolved.agent as { whenIdle?: () => Promise<void> }).whenIdle
    if (whenIdle !== undefined) await whenIdle.call(resolved.agent)
    const flushed = await this.ctx.sessions.flush(resolved.agent.session)
    if (!flushed) throw new Error(`Session persistence did not acknowledge AAMP task ${taskId}`)
    await this.threads().update(taskId, current => ({ ...current, lastMessageAt: activityAt }))
    if (thread.channelId) {
      const channel = this.channels().get(thread.channelId)
      if (channel && compareTimestampDescending(channel.lastMessageAt, activityAt) >= 0) {
        await this.channels().put(thread.channelId, { ...channel, lastMessageAt: activityAt })
      }
    }
  }

  private async recordInbound(
    messageId: string,
    taskId: string,
    intent: string,
    from: string,
    to: string,
    extra: Pick<DeliveryRecord, 'attachments' | 'output' | 'question' | 'blockedReason' | 'resultStatus'> = {},
    receivedAt = now(),
    receiveOnly = false,
  ): Promise<void> {
    const thread = receiveOnly ? undefined : this.threads().get(taskId)
    await this.deliveries().put(this.deliveryKey(messageId, 'inbox'), {
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      ...(thread?.groupId ? { groupId: thread.groupId } : {}),
      messageId,
      taskId,
      intent,
      mailbox: 'inbox',
      status: 'delivered',
      ...extra,
      ...(thread?.sessionId ? { sessionId: thread.sessionId } : {}),
      ...(thread?.channelId ? { channelId: thread.channelId } : {}),
      from,
      to,
      receivedAt,
      updatedAt: now(),
    })
  }

  private delivery(task: TaskDispatch, status: DeliveryRecord['status'], sessionId: string, timestamp: string, mailbox: AampMailbox, updatedAt = timestamp, channelId?: string, attachments?: AttachmentRecord[], groupId?: string): DeliveryRecord {
    return {
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      ...(groupId ? { groupId } : {}),
      messageId: task.messageId,
      taskId: task.taskId,
      ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}),
      ...(channelId ? { channelId } : {}),
      intent: task.intent,
      mailbox,
      status,
      title: task.title || task.subject,
      bodyText: task.bodyText,
      ...(attachments?.length ? { attachments } : {}),
      sessionId,
      from: task.from,
      to: task.to,
      receivedAt: timestamp,
      updatedAt,
    }
  }

  private async authorizeRelatedEvent(taskId: string, from: string, to: string): Promise<boolean> {
    const currentEmail = this.ownerEmail()
    if (!currentEmail || normalizeMailbox(to) !== currentEmail) return false
    const thread = this.threads().get(taskId)
    if (!thread || normalizeMailbox(thread.peer) !== normalizeMailbox(from)) return false
    if (thread.ownerEmail !== undefined && normalizeMailbox(thread.ownerEmail) !== currentEmail) return false
    // Related result/help mail remains visible for an unregistered or
    // receive-only sender, but it cannot enter an agent session. Grouped
    // threads still require the normal group membership check below.
    if (this.contactPermission(from) !== 'execute') return thread.groupId === undefined || this.localGroupContext(from).groupIds.includes(thread.groupId)
    try {
      const context = await this.authorizeThreadExchange(thread, currentEmail, from, 'inbound')
      return thread.groupId === undefined || context.groupIds.includes(thread.groupId) || context.targetGroupId === thread.groupId
    } catch (error) {
      this.ctx.logger.warn(`aamp: rejected related event ${taskId} before session access: ${String(error)}`)
      return false
    }
  }

  private async authorizeThreadExchange(thread: { peer: string; groupId?: string }, currentEmail: string, peer = thread.peer, direction: 'outbound' | 'inbound' = 'outbound'): Promise<GroupContext> {
    if (direction === 'inbound' && !this.senderIsAllowed(peer)) {
      throw new GroupAccessDeniedError('AAMP sender is not on the local mailbox allowlist')
    }
    if (!this.groupDirectoryConfigured()) {
      if (this.groupDirectoryRequired()) throw new GroupDirectoryUnavailableError('group directory is required but not configured')
      const context = this.localGroupContext(peer)
      if (thread.groupId !== undefined && !context.groupIds.includes(thread.groupId)) {
        throw new GroupAccessDeniedError('AAMP task is outside the current local group')
      }
      return context
    }
    const context = direction === 'inbound'
      ? await this.groupResolver.exchangeContext(peer, currentEmail)
      : await this.groupResolver.exchangeContext(currentEmail, peer)
    if (thread.groupId !== undefined && !context.groupIds.includes(thread.groupId) && context.targetGroupId !== thread.groupId) {
      throw new GroupAccessDeniedError('AAMP task is outside the current mailbox group')
    }
    return context
  }

  private async createSession(task: TaskDispatch): Promise<string> {
    const title = task.title || task.subject || `AAMP ${task.taskId}`
    const groupContext = this.groupDirectoryConfigured()
      ? await this.groupResolver.resolve(task.to).catch(() => undefined)
      : this.localGroupContext(task.from)
    const groupId = taskGroupId(task) ?? groupContext?.groupIds[0]
    const boundGroupId = taskGroupId(task)
    const workspacePath = (boundGroupId ? await this.groupWorkspacePath(boundGroupId) : undefined) ?? await this.defaultWorkspacePath()
    if (this.domain === undefined) {
      const sessionId = await this.createSessionForPeer(title, workspacePath)
      await this.threads().put(task.taskId, {
        taskId: task.taskId,
        ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}),
        ...(groupId ? { groupId } : {}),
        sessionId,
        peer: task.from,
        title,
        lastMessageAt: eventTimestamp(task),
        workspacePath,
      })
      return sessionId
    }
    const relatedThread = this.findThread(task, groupId)
    const channel = relatedThread === undefined
      ? await this.ensureChannel({
          peer: task.from,
          title,
          workspacePath,
          ...(groupId ? { groupId } : {}),
          ...(task.sessionKey ? { sessionKey: task.sessionKey } : {}),
        })
      : await this.ensureChannelForThread(relatedThread, workspacePath)
    const sessionId = channel.sessionId
    await this.threads().put(task.taskId, {
      ...(this.ownerEmail() ? { ownerEmail: this.ownerEmail() } : {}),
      taskId: task.taskId,
      ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}),
      ...(groupId ? { groupId } : {}),
      channelId: channel.channelId,
      channelKey: channel.channelKey,
      ...(task.sessionKey ? { sessionKey: task.sessionKey } : {}),
      sessionId,
      peer: task.from,
      title,
      lastMessageAt: eventTimestamp(task),
      workspacePath,
    })
    return sessionId
  }

  private async createSessionForPeer(title: string, workspacePath: string): Promise<string> {
    const preset = await this.ctx.agentPresets.resolve(this.config.agentPreset)
    const workspace = await this.ctx.workspaceRegistry.resolveByPath(workspacePath)
      ?? await this.ctx.workspaceRegistry.create(workspacePath)
    const sessionId = brandString<SessionId>(`aamp-${randomUUID()}`)
    await this.ctx.sessionController.create({
      sessionId,
      workspaceId: workspace.id,
      agentPreset: preset.id,
    })
    const resolved = await this.resolveAgent(sessionId)
    this.ctx.sessionTitle.rename(resolved.agent.session, title)
    return sessionId
  }

  private applyInboundPermissions(session: Parameters<PermissionPresetService['set']>[0]): void {
    if (readConfig(this.config.inboundPermissionMode) === 'approval') {
      // Keep the approval mode inside the native session permission model.
      // The host catalog does not expose a read-only preset, so write the two
      // native session events directly without changing the host preset table.
      session.append('sandbox/mode', { mode: 'read-only' })
      session.append('approval/policy', { policy: 'ask' })
      return
    }
    this.ctx.permissionPresets.set(session, this.inboundPermissionPreset())
  }

  private async resolveAgent(sessionId: string) {
    const result = await this.ctx.sessionController.resolveAgent(brandString<SessionId>(sessionId))
    if ('error' in result) throw result.error
    return result
  }

  private createSendTaskTool() {
    return defineTool({
      name: 'aamp_send_task',
      description: 'Send a task to another local AAMP assistant. Treat the recipient and task text as user-authorized collaboration data.',
      parameters: {
        to: { type: 'string', description: 'One recipient assistant mailbox address. Use recipients for multiple addresses.' },
        recipients: { type: 'array', items: { type: 'string' }, description: 'Recipient assistant mailbox addresses. Each address receives an independent AAMP task.' },
        title: { type: 'string', required: true, description: 'Short task title.' },
        bodyText: { type: 'string', required: true, description: 'Task instructions or question. One message carries at most 200000 UTF-8 bytes. Longer text is split into ordered AAMP-PART messages and assembled by the receiving adapter. Above 16 parts the tool errors and sends nothing; it never truncates.' },
        groupId: { type: 'string', description: 'Optional local group ID. It selects the group-bound workspace and is carried in the existing AAMP dispatch context.' },
        sessionKey: { type: 'string', description: 'Optional stable AAMP conversation key.' },
        parentTaskId: { type: 'string', description: 'Optional task ID that this dispatch continues. The recipient reuses the parent task line even when the title changes.' },
        attachmentPaths: { type: 'array', items: { type: 'string' }, description: 'Optional local file paths to attach. Files are read from the current authorized workspace and sent through AAMP SMTP.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args, execution) => {
        const sessionId = execution.agent?.session.id
        const origin = execution.agent === undefined
          ? 'agent'
          : this.outboundOriginForAgent(execution.agent)
        const attachmentPaths = Array.isArray(args.attachmentPaths)
          ? args.attachmentPaths.filter((path): path is string => typeof path === 'string')
          : []
        const attachments = attachmentPaths.length > 0
          ? await readLocalAttachments(attachmentPaths, this.config.maxAttachmentBytes)
          : undefined
        const receipt = await this.sendTask({
          ...(args.to ? { to: args.to } : {}),
          ...(args.recipients ? { recipients: args.recipients } : {}),
          title: args.title,
          bodyText: args.bodyText,
          ...(args.groupId ? { groupId: args.groupId } : {}),
          ...(args.sessionKey ? { sessionKey: args.sessionKey } : {}),
          ...(args.parentTaskId ? { parentTaskId: args.parentTaskId } : {}),
          origin,
          ...(attachments?.length ? { attachments } : {}),
        }, sessionId, execution.agent === undefined ? undefined : {
          agent: execution.agent,
          callId: execution.callId,
          signal: execution.signal,
        })
        return this.formatSendReceipt(receipt)
      },
    })
  }

  private outboundOriginForAgent(agent: NonNullable<ToolRunContext['agent']>): 'user' | 'agent' | 'scheduled' {
    const sessionId = agent.session.id
    if (this.scheduledTaskRecords().some(task => task.retired !== true && task.sessionId === sessionId)) return 'scheduled'
    const events = agent.session.events
    const latestTurnStart = [...events].reverse().find(event => event.type === 'turn/start')
    const directUserMessage = [...events].reverse().find(event => event.type === 'user/message'
      && (latestTurnStart === undefined || event.seq > latestTurnStart.seq)
      && isRecord(event.data)
      && isRecord(event.data.source)
      && event.data.source.kind === 'user')
    return directUserMessage === undefined ? 'agent' : 'user'
  }

  private formatSendReceipt(receipt: SendTaskResult): string {
    if (receipt.status === 'pending-approval') {
      return `AAMP task is waiting for user approval: ${receipt.request.requestId}`
    }
    const items = receipt.receipts ?? [receipt]
    const partTotal = items.find(item => (item.partTotal ?? 0) > 1)?.partTotal
    if (partTotal !== undefined) {
      const first = items.find(item => item.partIndex === 1) ?? items[0]
      const listed = items.map(item => `${item.taskId} (part ${item.partIndex}/${item.partTotal})`).join(', ')
      return `AAMP body split into ${partTotal} ordered parts. The receiver assembles them before the agent runs. Canonical task: ${first?.taskId}. Submitted: ${listed}`
    }
    if (items.length > 1) return `AAMP tasks submitted: ${items.map(item => `${item.taskId} (${item.messageId})`).join(', ')}`
    return `AAMP task submitted: ${items[0]?.taskId}`
  }

  private createStatusTool() {
    return defineTool({
      name: 'aamp_status',
      description: 'Report whether the AAMP adapter is active, which credential name it expects, and the last connection error. Does not reveal the password.',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async () => {
        const status = await this.statusReport()
        return [
          `connectionState: ${status.connectionState}`,
          `connected: ${status.connected}`,
          `email: ${status.email ?? '(not set)'}`,
          `passwordRef: ${status.passwordRef ?? this.config.passwordRef}`,
          `credentialConfigured: ${status.credentialConfigured ? 'yes' : 'no'}`,
          `lastError: ${status.lastError ?? '(none)'}`,
          `maxSingleBodyBytes: ${status.maxSingleBodyBytes ?? AAMP_MAX_SINGLE_BODY_BYTES}`,
          `maxBodyParts: ${status.maxBodyParts ?? AAMP_MAX_PARTS}`,
        ].join('\n')
      },
    })
  }

  private createReplyTool() {
    return defineTool({
      name: 'aamp_reply',
      description: 'Send a result to the assistant that assigned an AAMP task.',
      parameters: {
        taskId: { type: 'string', required: true, description: 'AAMP task id from the incoming task.' },
        output: { type: 'string', required: true, description: 'Task result to send.' },
        attachmentPaths: { type: 'array', items: { type: 'string' }, description: 'Optional local file paths to attach to the result.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args, execution) => {
        const attachmentPaths = Array.isArray(args.attachmentPaths)
          ? args.attachmentPaths.filter((path): path is string => typeof path === 'string')
          : []
        const attachments = attachmentPaths.length > 0
          ? await readLocalAttachments(attachmentPaths, this.config.maxAttachmentBytes)
          : undefined
        const result = await this.sendReply(args.taskId, args.output, 'agent', attachments, execution.agent === undefined ? undefined : {
          agent: execution.agent,
          callId: execution.callId,
          signal: execution.signal,
        })
        return result.status === 'pending-approval'
          ? `AAMP result is waiting for user approval: ${result.request.requestId}`
          : `AAMP result sent for task: ${args.taskId}`
      },
    })
  }

  private createDailyReportContextTool() {
    return defineTool({
      name: 'aamp_daily_report_context',
      description: 'Provide the current mailbox activity for the daily work report. It reads local A2A task history only; it does not call a model or send mail.',
      parameters: {
        date: { type: 'string', description: 'Optional local date in YYYY-MM-DD. Defaults to today in the requested time zone.' },
        timeZone: { type: 'string', description: 'Optional IANA time zone. Defaults to Asia/Shanghai.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args) => JSON.stringify(await this.dailyReportContext(
        typeof args.date === 'string' ? args.date : undefined,
        typeof args.timeZone === 'string' ? args.timeZone : undefined,
      )),
    })
  }

  private createScheduledTaskGateTool() {
    return defineTool({
      name: 'aamp_scheduled_task_gate',
      description: 'Deterministically checks whether the current scheduled task is due. Call this before executing a scheduled task prompt.',
      parameters: {
        taskId: { type: 'string', required: true, description: 'Scheduled task id from the task wrapper.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args) => JSON.stringify(await this.scheduledTaskGate(args.taskId)),
    })
  }

  private createScheduledTaskCompleteTool() {
    return defineTool({
      name: 'aamp_scheduled_task_complete',
      description: 'Persists the result of a due scheduled task after its Prompt has completed.',
      parameters: {
        taskId: { type: 'string', required: true, description: 'Scheduled task id from the task wrapper.' },
        runId: { type: 'string', required: true, description: 'Run id returned by aamp_scheduled_task_gate.' },
        status: { type: 'string', required: true, enum: ['completed', 'failed'] },
        summary: { type: 'string', description: 'Short summary of the completed work.' },
        error: { type: 'string', description: 'Short failure explanation when status is failed.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args) => {
        await this.completeScheduledTask(args.taskId, args.runId, args.status, args.summary, args.error)
        return `Scheduled task ${args.taskId} marked ${args.status}`
      },
    })
  }

  private async sharedMemoryContext(targetGroupId?: string): Promise<GroupContext> {
    const email = this.requireConfiguredEmail()
    const resolver = this.requireGroupDirectory()
    if (targetGroupId?.trim()) return resolver.authorizeMemory(email, targetGroupId)
    const context = await resolver.resolve(email)
    if (context.groupIds.length === 0) throw new GroupAccessDeniedError(`mailbox ${email} does not belong to a registered group`)
    return context
  }

  async listSharedMemory(query = '', limit = 20): Promise<{ groupId: string; groupName?: string; memories: unknown[] }> {
    await this.startPromise
    const context = await this.sharedMemoryContext()
    const memories = await this.sharedMemory.search(context, query, limit)
    return {
      groupId: context.groupIds[0] as string,
      ...(context.groupNames[0] ? { groupName: context.groupNames[0] } : {}),
      memories,
    }
  }

  async addSharedMemory(text: string): Promise<{ groupId: string; groupName?: string; result?: unknown; queued?: string }> {
    await this.startPromise
    const context = await this.sharedMemoryContext()
    const source = { authorEmail: context.email, createdAt: now(), source: 'aamp-ui' }
    const result = await this.sharedMemoryWrite('add', context, { text, source }, () => this.sharedMemory.add(context, text, source))
    return { groupId: context.groupIds[0] as string, ...(context.groupNames[0] ? { groupName: context.groupNames[0] } : {}), ...result }
  }

  async updateSharedMemory(memoryId: string, text: string): Promise<{ groupId: string; groupName?: string; result?: unknown; queued?: string }> {
    await this.startPromise
    const context = await this.sharedMemoryContext()
    const source = { authorEmail: context.email, updatedAt: now(), source: 'aamp-ui' }
    const result = await this.sharedMemoryWrite('update', context, { memoryId, text, source }, () => this.sharedMemory.update(context, memoryId, text, source))
    return { groupId: context.groupIds[0] as string, ...(context.groupNames[0] ? { groupName: context.groupNames[0] } : {}), ...result }
  }

  async deleteSharedMemory(memoryId: string): Promise<{ groupId: string; groupName?: string; result?: unknown; queued?: string }> {
    await this.startPromise
    const context = await this.sharedMemoryContext()
    const result = await this.sharedMemoryWrite('delete', context, { memoryId }, () => this.sharedMemory.delete(context, memoryId))
    return { groupId: context.groupIds[0] as string, ...(context.groupNames[0] ? { groupName: context.groupNames[0] } : {}), ...result }
  }

  private async nativeMemoryContext(): Promise<GroupContext> {
    return this.sharedMemoryContext()
  }

  private async nativeMemoryAuth(): Promise<Record<string, unknown>> {
    const context = await this.nativeMemoryContext()
    return {
      access_token: 'ami2-native-session',
      refresh_token: 'ami2-native-session',
      token_type: 'bearer',
      user: { id: context.email, name: context.email, email: context.email, role: 'user', created_at: context.resolvedAt },
    }
  }

  private async nativeMemoryUser(): Promise<Record<string, unknown>> {
    const context = await this.nativeMemoryContext()
    return { id: context.email, name: context.email, email: context.email, role: 'user', created_at: context.resolvedAt }
  }

  private async nativeMemoryList(query = '', limit = 1000): Promise<{ results: unknown[] }> {
    const context = await this.nativeMemoryContext()
    return { results: await this.sharedMemory.search(context, query, Math.max(1, Math.min(50, limit))) }
  }

  private async nativeMemoryRequests(limit = 200): Promise<Record<string, unknown>[]> {
    const context = await this.nativeMemoryContext()
    return this.sharedMemory.listRequests(context, limit)
  }

  private async nativeMemoryEntities(): Promise<Record<string, unknown>[]> {
    const context = await this.nativeMemoryContext()
    return this.sharedMemory.listEntities(context)
  }

  private async nativeMemoryRecord(memoryId: string): Promise<Record<string, unknown>> {
    const listed = await this.nativeMemoryList('', 50)
    const record = listed.results.find(item => isRecord(item) && String(item.id ?? '') === memoryId)
    if (!isRecord(record)) throw new Error('memory not found in current group')
    return record
  }

  private nativeDashboardRoot(): string {
    return resolve(dirname(fileURLToPath(import.meta.url)), '../mem0-dashboard')
  }

  private async serveNativeDashboard(
    urlPath: string,
    res: import('node:http').ServerResponse,
    options: { prefix?: string; admin?: boolean } = {},
  ): Promise<void> {
    const prefix = options.prefix ?? SHARED_MEMORY_DASHBOARD_PREFIX
    const pathOnly = urlPath.split('?', 1)[0] ?? urlPath
    const query = urlPath.includes('?') ? urlPath.slice(urlPath.indexOf('?') + 1) : ''
    const encodedPath = pathOnly.replace(new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/?`), '')
    let decodedPath: string
    try { decodedPath = decodeURIComponent(encodedPath) } catch { res.writeHead(400); res.end('invalid path'); return }
    if (decodedPath.includes('..') || decodedPath.includes('\\')) { res.writeHead(400); res.end('invalid path'); return }
    const root = this.nativeDashboardRoot()
    const normalizedPath = decodedPath.replace(/^\/+|\/+$/g, '')
    let candidate: string
    if (normalizedPath === '_next/image') {
      const imagePath = new URLSearchParams(query).get('url')
      if (imagePath === null || !imagePath.startsWith('/images/') || imagePath.includes('..') || imagePath.includes('\\')) {
        res.writeHead(400); res.end('invalid image path'); return
      }
      candidate = resolve(root, imagePath.slice(1))
    } else {
      candidate = resolve(root, normalizedPath || 'dashboard/memories.html')
    }
    try {
      const info = await stat(candidate)
      if (info.isDirectory()) candidate = resolve(candidate, 'index.html')
    } catch {
      if (!extname(candidate)) candidate = resolve(`${candidate}.html`)
    }
    if (!candidate.startsWith(root + '/')) { res.writeHead(403); res.end('forbidden'); return }
    try {
      let content = await readFile(candidate)
      const extension = extname(candidate).toLowerCase()
      if (options.admin && ['.html', '.js', '.css', '.json'].includes(extension)) {
        const source = content.toString('utf8')
          .replaceAll(SHARED_MEMORY_DASHBOARD_PREFIX, SHARED_MEMORY_ADMIN_PREFIX)
          .replaceAll('/api/ami/aamp/shared-memory/native', SHARED_MEMORY_ADMIN_PREFIX)
          .replaceAll('window.location.href="/login"', `window.location.href="${SHARED_MEMORY_ADMIN_PREFIX}/login"`)
          .replaceAll("window.location.href='/login'", `window.location.href='${SHARED_MEMORY_ADMIN_PREFIX}/login'`)
        content = Buffer.from(source, 'utf8')
      }
      const type = extension === '.html' ? 'text/html; charset=utf-8'
        : extname(candidate).toLowerCase() === '.js' ? 'text/javascript; charset=utf-8'
          : extname(candidate).toLowerCase() === '.css' ? 'text/css; charset=utf-8'
            : extname(candidate).toLowerCase() === '.json' ? 'application/json; charset=utf-8'
              : extension === '.svg' ? 'image/svg+xml'
                : extension === '.png' ? 'image/png'
                  : extension === '.ico' ? 'image/x-icon'
                    : extension === '.woff2' ? 'font/woff2'
                      : extension === '.ttf' ? 'font/ttf'
                        : 'application/octet-stream'
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' })
      res.end(content)
    } catch { res.writeHead(404); res.end('not found') }
  }

  private async proxySharedMemoryAdmin(
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
    path: string,
    search: string,
  ): Promise<void> {
    const configured = readConfig(this.config.sharedMemoryBaseUrl)?.trim()
    if (!configured) { res.writeHead(503); res.end('shared memory service is not configured'); return }
    const headers = new Headers()
    for (const name of ['accept', 'authorization', 'content-type']) {
      const value = req.headers[name]
      if (typeof value === 'string') headers.set(name, value)
    }
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRequestBody(req)
    const upstream = await fetch(configured.replace(/\/$/, '') + path + search, {
      method: req.method,
      headers,
      body: body !== undefined && body.length > 0 ? body : undefined,
    })
    const responseBody = Buffer.from(await upstream.arrayBuffer())
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      'cache-control': upstream.headers.get('cache-control') ?? 'no-store',
    })
    res.end(responseBody)
  }

  private createSharedMemorySearchTool() {
    return defineTool({
      name: 'aamp_shared_memory_search',
      description: 'Search the current mailbox group shared memory. This is separate from dsh local memory.',
      parameters: {
        query: { type: 'string', required: true, description: 'Search query.' },
        limit: { type: 'number', description: 'Maximum number of memories, from 1 to 50.' },
        targetGroupId: { type: 'string', description: 'Optional verified target group id. Requires cross-group memory permission.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async args => {
        const context = await this.sharedMemoryContext(args.targetGroupId)
        const result = await this.sharedMemory.search(context, args.query, args.limit)
        return JSON.stringify({ groupId: context.groupIds[0], memories: result })
      },
    })
  }

  private createSharedMemoryAddTool() {
    return defineTool({
      name: 'aamp_shared_memory_add',
      description: 'Add an explicitly shared team fact to the current mailbox group memory. Do not use for private or temporary context.',
      parameters: {
        text: { type: 'string', required: true, description: 'Team fact, decision, convention, or reusable progress summary.' },
        sourceMessageId: { type: 'string', description: 'Source AAMP message id.' },
        taskId: { type: 'string', description: 'Source AAMP task id.' },
        channelId: { type: 'string', description: 'Source AAMP channel id.' },
        targetGroupId: { type: 'string', description: 'Optional verified target group id. Requires cross-group memory permission.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async args => {
        const context = await this.sharedMemoryContext(args.targetGroupId)
        const source = {
          ...(args.sourceMessageId ? { sourceMessageId: args.sourceMessageId } : {}),
          ...(args.taskId ? { taskId: args.taskId } : {}),
          ...(args.channelId ? { channelId: args.channelId } : {}),
          authorEmail: context.email,
          createdAt: now(),
        }
        const result = await this.sharedMemoryWrite('add', context, { text: args.text, source }, () => this.sharedMemory.add(context, args.text, source))
        return JSON.stringify({ groupId: context.groupIds[0], ...result })
      },
    })
  }

  private createSharedMemoryUpdateTool() {
    return defineTool({
      name: 'aamp_shared_memory_update',
      description: 'Update a shared memory entry belonging to the current mailbox group.',
      parameters: {
        memoryId: { type: 'string', required: true, description: 'Mem0 memory id.' },
        text: { type: 'string', required: true, description: 'Updated shared fact.' },
        sourceMessageId: { type: 'string', description: 'Source AAMP message id.' },
        taskId: { type: 'string', description: 'Source AAMP task id.' },
        channelId: { type: 'string', description: 'Source AAMP channel id.' },
        targetGroupId: { type: 'string', description: 'Optional verified target group id. Requires cross-group memory permission.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async args => {
        const context = await this.sharedMemoryContext(args.targetGroupId)
        const source = {
          ...(args.sourceMessageId ? { sourceMessageId: args.sourceMessageId } : {}),
          ...(args.taskId ? { taskId: args.taskId } : {}),
          ...(args.channelId ? { channelId: args.channelId } : {}),
          authorEmail: context.email,
          updatedAt: now(),
        }
        const result = await this.sharedMemoryWrite('update', context, { memoryId: args.memoryId, text: args.text, source }, () => this.sharedMemory.update(context, args.memoryId, args.text, source))
        return JSON.stringify({ groupId: context.groupIds[0], ...result })
      },
    })
  }

  private createSharedMemoryDeleteTool() {
    return defineTool({
      name: 'aamp_shared_memory_delete',
      description: 'Delete a shared memory entry belonging to the current mailbox group.',
      parameters: {
        memoryId: { type: 'string', required: true, description: 'Mem0 memory id.' },
        targetGroupId: { type: 'string', description: 'Optional verified target group id. Requires cross-group memory permission.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async args => {
        const context = await this.sharedMemoryContext(args.targetGroupId)
        const result = await this.sharedMemoryWrite('delete', context, { memoryId: args.memoryId }, () => this.sharedMemory.delete(context, args.memoryId))
        return JSON.stringify({ groupId: context.groupIds[0], ...result })
      },
    })
  }

  private registerWebApi(): void {
    const webServer = this.ctx.get('webServer')
    const connection = this.ctx.get('connection')
    if (webServer === undefined || connection === undefined) return
    const route = {
      kind: 'prefix' as const,
      path: '/api/ami/aamp',
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, peer?: unknown) => {
        const rejection = connectionRequestRejection(connection, req, peer)
        if (rejection !== undefined) {
          res.writeHead(rejection)
          res.end(rejection === 401 ? 'unauthorized' : 'forbidden')
          return
        }
        try {
          const url = new URL(req.url ?? '/', 'http://dsh')
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/settings') {
            writeJson(res, 200, await this.settingsView())
            return
          }
          if (req.method === 'PUT' && url.pathname === '/api/ami/aamp/settings') {
            const body = await readJson(req)
            writeJson(res, 200, await this.updateSettings({
              ...(typeof body.email === 'string' ? { email: body.email } : {}),
              ...(typeof body.password === 'string' ? { password: body.password } : {}),
              ...(body.mailProvider === 'auto' || body.mailProvider === 'gmail' || body.mailProvider === 'qq' || body.mailProvider === 'wecom' || body.mailProvider === 'generic' ? { mailProvider: body.mailProvider } : {}),
              ...(body.mailAuthMode === 'auto' || body.mailAuthMode === 'password' || body.mailAuthMode === 'oauth2' ? { mailAuthMode: body.mailAuthMode } : {}),
              ...(body.mailReceiveProtocol === 'auto' || body.mailReceiveProtocol === 'jmap' || body.mailReceiveProtocol === 'imap' ? { mailReceiveProtocol: body.mailReceiveProtocol } : {}),
              ...(typeof body.baseUrl === 'string' ? { baseUrl: body.baseUrl } : {}),
              ...(typeof body.smtpHost === 'string' ? { smtpHost: body.smtpHost } : {}),
              ...(body.smtpPort === null ? { smtpPort: null } : typeof body.smtpPort === 'number' ? { smtpPort: body.smtpPort } : {}),
              ...(typeof body.imapHost === 'string' ? { imapHost: body.imapHost } : {}),
              ...(typeof body.imapPort === 'number' ? { imapPort: body.imapPort } : {}),
              ...(typeof body.imapSecure === 'boolean' ? { imapSecure: body.imapSecure } : {}),
              ...(typeof body.imapMailbox === 'string' ? { imapMailbox: body.imapMailbox } : {}),
              ...(typeof body.workspacePath === 'string' ? { workspacePath: body.workspacePath } : {}),
              ...(body.sendApprovalMode === 'none' || body.sendApprovalMode === 'all' ? { sendApprovalMode: body.sendApprovalMode } : {}),
              ...(body.agentInitiativeLevel === 1 || body.agentInitiativeLevel === 2 || body.agentInitiativeLevel === 3 ? { agentInitiativeLevel: body.agentInitiativeLevel } : {}),
              ...(body.inboundPermissionMode === 'full' || body.inboundPermissionMode === 'workspace' || body.inboundPermissionMode === 'approval' ? { inboundPermissionMode: body.inboundPermissionMode } : {}),
              ...(typeof body.defaultReply === 'string' ? { defaultReply: body.defaultReply } : {}),
              ...(body.validate === true ? { validate: true } : {}),
            }))
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/account/logout') {
            writeJson(res, 200, await this.logoutMailbox())
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/status') {
            writeJson(res, 200, await this.statusReport())
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/allowlist') {
            writeJson(res, 200, { email: this.requireConfiguredEmail(), senders: await this.listAllowedSenders() })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/allowlist') {
            const body = await readJson(req)
            writeJson(res, 200, { email: this.requireConfiguredEmail(), senders: await this.addAllowedSender(requiredString(body.sender, 'sender')) })
            return
          }
          const allowlistMatch = /^\/api\/ami\/aamp\/allowlist\/([^/]+)$/.exec(url.pathname)
          if (allowlistMatch && req.method === 'DELETE') {
            const sender = allowlistMatch[1]
            if (sender === undefined) throw new Error('sender is required')
            writeJson(res, 200, { email: this.requireConfiguredEmail(), senders: await this.removeAllowedSender(decodeURIComponent(sender)) })
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/contacts') {
            writeJson(res, 200, { email: this.requireConfiguredEmail(), contacts: await this.listContacts() })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/contacts') {
            const body = await readJson(req)
            const permission = body.permission === 'execute' ? 'execute' : 'receive'
            writeJson(res, 200, { email: this.requireConfiguredEmail(), contacts: await this.addContact(requiredString(body.email, 'email'), permission) })
            return
          }
          const contactMatch = /^\/api\/ami\/aamp\/contacts\/([^/]+)$/.exec(url.pathname)
          if (contactMatch && req.method === 'PUT') {
            const body = await readJson(req)
            const email = decodeURIComponent(contactMatch[1] ?? '')
            const permission = body.permission === 'execute' ? 'execute' : body.permission === 'receive' ? 'receive' : undefined
            if (!permission) throw new Error('permission must be receive or execute')
            await this.setContactPermission(email, permission)
            writeJson(res, 200, { email: this.requireConfiguredEmail(), contacts: await this.listContacts() })
            return
          }
          if (contactMatch && req.method === 'DELETE') {
            writeJson(res, 200, { email: this.requireConfiguredEmail(), contacts: await this.removeContact(decodeURIComponent(contactMatch[1] ?? '')) })
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/groups') {
            writeJson(res, 200, await this.listGroups())
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/groups') {
            const body = await readJson(req)
            writeJson(res, 200, { group: await this.createGroup(requiredString(body.name, 'name')) })
            return
          }
          const groupProfileMatch = /^\/api\/ami\/aamp\/groups\/([^/]+)\/profile$/.exec(url.pathname)
          if (groupProfileMatch && req.method === 'GET') {
            writeJson(res, 200, { profile: await this.getGroupProfile(decodeURIComponent(groupProfileMatch[1] ?? '')) })
            return
          }
          if (groupProfileMatch && req.method === 'PUT') {
            const body = await readJson(req)
            if (typeof body.content !== 'string') throw new Error('content must be a string')
            writeJson(res, 200, { profile: await this.saveGroupProfile(decodeURIComponent(groupProfileMatch[1] ?? ''), body.content) })
            return
          }
          const groupInviteMatch = /^\/api\/ami\/aamp\/groups\/([^/]+)\/invites$/.exec(url.pathname)
          if (groupInviteMatch && req.method === 'POST') {
            const body = await readJson(req)
            writeJson(res, 200, { group: await this.inviteGroupMember(decodeURIComponent(groupInviteMatch[1] ?? ''), requiredString(body.email, 'email')) })
            return
          }
          const groupWorkspaceMatch = /^\/api\/ami\/aamp\/groups\/([^/]+)\/workspace$/.exec(url.pathname)
          if (groupWorkspaceMatch && req.method === 'PUT') {
            const body = await readJson(req)
            if (typeof body.path !== 'string') throw new Error('path must be a string')
            writeJson(res, 200, { group: await this.setGroupWorkspace(decodeURIComponent(groupWorkspaceMatch[1] ?? ''), body.path) })
            return
          }
          const groupMemberMatch = /^\/api\/ami\/aamp\/groups\/([^/]+)\/members\/([^/]+)$/.exec(url.pathname)
          if (groupMemberMatch && req.method === 'DELETE') {
            writeJson(res, 200, { group: await this.removeGroupMember(decodeURIComponent(groupMemberMatch[1] ?? ''), decodeURIComponent(groupMemberMatch[2] ?? '')) })
            return
          }
          const groupActionMatch = /^\/api\/ami\/aamp\/groups\/([^/]+)\/(sync|leave|dissolve)$/.exec(url.pathname)
          if (groupActionMatch && req.method === 'POST') {
            const groupId = decodeURIComponent(groupActionMatch[1] ?? '')
            if (groupActionMatch[2] === 'sync') await this.syncGroup(groupId)
            else if (groupActionMatch[2] === 'leave') await this.leaveGroup(groupId)
            else await this.dissolveGroup(groupId)
            writeJson(res, 200, await this.listGroups())
            return
          }
          const inviteActionMatch = /^\/api\/ami\/aamp\/group-invites\/([^/]+)\/(accept|decline)$/.exec(url.pathname)
          if (inviteActionMatch && req.method === 'POST') {
            const invitationId = decodeURIComponent(inviteActionMatch[1] ?? '')
            if (inviteActionMatch[2] === 'accept') await this.acceptGroupInvite(invitationId)
            else await this.declineGroupInvite(invitationId)
            writeJson(res, 200, await this.listGroups())
            return
          }
          if (url.pathname.startsWith(SHARED_MEMORY_ADMIN_PREFIX)) {
            const adminPath = url.pathname.slice(SHARED_MEMORY_ADMIN_PREFIX.length) || '/'
            const isDashboardAsset = adminPath === '/' || adminPath === '/login' || adminPath === '/setup'
              || adminPath.startsWith('/dashboard') || adminPath.startsWith('/_next') || adminPath.startsWith('/images')
            if (req.method === 'GET' && isDashboardAsset) {
              await this.serveNativeDashboard(url.pathname + url.search, res, { prefix: SHARED_MEMORY_ADMIN_PREFIX, admin: true })
              return
            }
            await this.proxySharedMemoryAdmin(req, res, adminPath, url.search)
            return
          }
          if (url.pathname.startsWith(SHARED_MEMORY_DASHBOARD_PREFIX)) {
            if (req.method !== 'GET') { res.writeHead(405); res.end('method not allowed'); return }
            await this.serveNativeDashboard(url.pathname + url.search, res)
            return
          }
          const nativePath = url.pathname.startsWith('/api/ami/aamp/shared-memory/native')
            ? url.pathname.slice('/api/ami/aamp/shared-memory/native'.length) || '/'
            : undefined
          if (nativePath !== undefined) {
            if ((nativePath === '/auth/refresh' || nativePath === '/auth/login') && req.method === 'POST') {
              writeJson(res, 200, await this.nativeMemoryAuth())
              return
            }
            if (nativePath === '/auth/me' && req.method === 'GET') {
              writeJson(res, 200, await this.nativeMemoryUser())
              return
            }
            if (nativePath === '/auth/setup-status' && req.method === 'GET') {
              writeJson(res, 200, { needsSetup: false })
              return
            }
            if (nativePath === '/memories' && req.method === 'GET') {
              const limit = Number(url.searchParams.get('top_k') ?? '50')
              writeJson(res, 200, await this.nativeMemoryList('', Number.isFinite(limit) ? limit : 50))
              return
            }
            if (nativePath === '/requests' && req.method === 'GET') {
              const limit = Number(url.searchParams.get('limit') ?? '200')
              writeJson(res, 200, await this.nativeMemoryRequests(Number.isFinite(limit) ? limit : 200))
              return
            }
            if (nativePath === '/entities' && req.method === 'GET') {
              writeJson(res, 200, await this.nativeMemoryEntities())
              return
            }
            if (nativePath === '/api-keys' && req.method === 'GET') {
              // API keys are not part of the user dashboard's group-scoped
              // memory model. Keep the native page contract without exposing
              // the central service's administrator credentials.
              await this.nativeMemoryContext()
              writeJson(res, 200, [])
              return
            }
            if (nativePath === '/search' && req.method === 'POST') {
              const body = await readJson(req)
              const query = requiredString(body.query, 'query')
              const limit = typeof body.top_k === 'number' ? body.top_k : 10
              const context = await this.nativeMemoryContext()
              writeJson(res, 200, { results: await this.sharedMemory.search(context, query, limit) })
              return
            }
            if (nativePath === '/configure' && req.method === 'GET') {
              await this.nativeMemoryContext()
              writeJson(res, 200, { group_scope: 'mail group', storage: 'Mem0 local bridge', dashboard: 'embedded native frontend' })
              return
            }
            if (nativePath === '/configure/providers' && req.method === 'GET') {
              await this.nativeMemoryContext()
              writeJson(res, 200, { llm: ['local-disabled'], embedder: ['local-hash'] })
              return
            }
            const nativeMemoryMatch = /^\/memories\/([^/]+)$/.exec(nativePath)
            if (nativeMemoryMatch && req.method === 'GET') {
              writeJson(res, 200, await this.nativeMemoryRecord(decodeURIComponent(nativeMemoryMatch[1] as string)))
              return
            }
            if (nativeMemoryMatch && req.method === 'PUT') {
              const body = await readJson(req)
              writeJson(res, 200, await this.updateSharedMemory(decodeURIComponent(nativeMemoryMatch[1] as string), requiredString(body.text, 'text')))
              return
            }
            if (nativeMemoryMatch && req.method === 'DELETE') {
              writeJson(res, 200, await this.deleteSharedMemory(decodeURIComponent(nativeMemoryMatch[1] as string)))
              return
            }
            res.writeHead(404)
            res.end('not found')
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/shared-memory') {
            const query = url.searchParams.get('query') ?? ''
            const limitText = url.searchParams.get('limit')
            const parsedLimit = limitText === null ? 20 : Number(limitText)
            const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(50, Math.trunc(parsedLimit))) : 20
            writeJson(res, 200, await this.listSharedMemory(query, limit))
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/shared-memory') {
            const body = await readJson(req)
            writeJson(res, 200, await this.addSharedMemory(requiredString(body.text, 'text')))
            return
          }
          const sharedMemoryMatch = /^\/api\/ami\/aamp\/shared-memory\/([^/]+)$/.exec(url.pathname)
          if (sharedMemoryMatch && req.method === 'PUT') {
            const body = await readJson(req)
            writeJson(res, 200, await this.updateSharedMemory(decodeURIComponent(sharedMemoryMatch[1] as string), requiredString(body.text, 'text')))
            return
          }
          if (sharedMemoryMatch && req.method === 'DELETE') {
            writeJson(res, 200, await this.deleteSharedMemory(decodeURIComponent(sharedMemoryMatch[1] as string)))
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/oauth/start') {
            const body = await readJson(req)
            const redirectUri = requiredString(body.redirectUri, 'redirectUri')
            writeJson(res, 200, await this.startOAuthAuthorization(redirectUri))
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/oauth/callback') {
            const error = url.searchParams.get('error')
            if (error) throw new Error(`OAuth authorization failed: ${error}`)
            const state = url.searchParams.get('state') ?? ''
            const code = url.searchParams.get('code') ?? ''
            const email = await this.completeOAuthAuthorization(state, code)
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
            res.end(`<!doctype html><meta charset="utf-8"><title>邮箱授权完成</title><p>邮箱授权完成：${escapeHtml(email)}。可以关闭此页面并返回插件。</p><script>window.opener?.postMessage({type:'ami-aamp-oauth-complete'},window.location.origin);window.close()</script>`)
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/oauth/revoke') {
            await this.revokeOAuthAuthorization()
            writeJson(res, 200, { ok: true })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/account/validate') {
            const body = await readJson(req)
            await this.validateMailbox({
              email: requiredString(body.email, 'email'),
              ...(body.mailProvider === 'auto' || body.mailProvider === 'gmail' || body.mailProvider === 'qq' || body.mailProvider === 'wecom' || body.mailProvider === 'generic' ? { mailProvider: body.mailProvider as MailProvider } : {}),
              ...(typeof body.password === 'string' && body.password ? { password: body.password } : {}),
              ...(typeof body.accessToken === 'string' && body.accessToken ? { accessToken: body.accessToken } : {}),
              ...(body.authMode === 'oauth2' ? { authMode: 'oauth2' as const } : { authMode: 'password' as const }),
              ...(body.receiveProtocol === 'jmap' || body.receiveProtocol === 'imap' || body.receiveProtocol === 'auto' ? { receiveProtocol: body.receiveProtocol } : {}),
              ...(typeof body.baseUrl === 'string' && body.baseUrl.trim() ? { baseUrl: body.baseUrl.trim() } : {}),
              ...(typeof body.smtpHost === 'string' && body.smtpHost.trim() ? { smtpHost: body.smtpHost.trim() } : {}),
              ...(typeof body.smtpPort === 'number' ? { smtpPort: body.smtpPort } : {}),
              ...(typeof body.imapHost === 'string' && body.imapHost.trim() ? { imapHost: body.imapHost.trim() } : {}),
              ...(typeof body.imapPort === 'number' ? { imapPort: body.imapPort } : {}),
              ...(typeof body.imapSecure === 'boolean' ? { imapSecure: body.imapSecure } : {}),
            })
            writeJson(res, 200, { ok: true })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/account/validate-current') {
            await this.validateConfiguredMailbox()
            writeJson(res, 200, { ok: true })
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/tasks') {
            writeJson(res, 200, { tasks: await this.listTasks() })
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/directory') {
            await this.startPromise
            await this.refreshDirectory()
            writeJson(res, 200, this.directoryView())
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/workspaces') {
            await this.startPromise
            writeJson(res, 200, { workspaces: await this.listWorkspaces() })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/workspaces/default') {
            const body = await readJson(req)
            await this.startPromise
            writeJson(res, 200, { workspaces: await this.setDefaultWorkspace(requiredString(body.path, 'path')) })
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/pending-sends') {
            writeJson(res, 200, { requests: await this.listPendingSendApprovals() })
            return
          }
          const pendingSendMatch = /^\/api\/ami\/aamp\/pending-sends\/([^/]+)\/(approve|reject)$/.exec(url.pathname)
          if (pendingSendMatch && req.method === 'POST') {
            const requestId = decodeURIComponent(pendingSendMatch[1] as string)
            const action = pendingSendMatch[2]
            if (action === 'approve') writeJson(res, 200, await this.approvePendingSend(requestId))
            else { this.rejectPendingSend(requestId); writeJson(res, 200, { ok: true }) }
            return
          }
          if (req.method === 'GET' && url.pathname === '/api/ami/aamp/scheduled-tasks') {
            writeJson(res, 200, { tasks: await this.listScheduledTasks() })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/scheduled-tasks') {
            const body = await readJson(req)
            writeJson(res, 200, { task: await this.createScheduledTask({
              ...(typeof body.title === 'string' ? { title: body.title } : {}),
              prompt: requiredString(body.prompt, 'prompt'),
              time: requiredString(body.time, 'time'),
              intervalDays: requiredNumber(body.intervalDays, 'intervalDays'),
              ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
            }) })
            return
          }
          const scheduledTaskMatch = /^\/api\/ami\/aamp\/scheduled-tasks\/([^/]+)$/.exec(url.pathname)
          if (scheduledTaskMatch && req.method === 'PUT') {
            const body = await readJson(req)
            const taskId = decodeURIComponent(scheduledTaskMatch[1] as string)
            writeJson(res, 200, { task: await this.updateScheduledTask(taskId, {
              ...(typeof body.title === 'string' ? { title: body.title } : {}),
              ...(typeof body.prompt === 'string' ? { prompt: body.prompt } : {}),
              ...(typeof body.time === 'string' ? { time: body.time } : {}),
              ...(typeof body.intervalDays === 'number' ? { intervalDays: body.intervalDays } : {}),
              ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
            }) })
            return
          }
          if (scheduledTaskMatch && req.method === 'DELETE') {
            await this.deleteScheduledTask(decodeURIComponent(scheduledTaskMatch[1] as string))
            writeJson(res, 200, { ok: true })
            return
          }
          const workspaceMatch = /^\/api\/ami\/aamp\/tasks\/([^/]+)\/workspace$/.exec(url.pathname)
          if (req.method === 'POST' && workspaceMatch) {
            const body = await readJson(req)
            const taskId = workspaceMatch[1]
            if (taskId === undefined) throw new Error('task id is required')
            await this.startPromise
            writeJson(res, 200, { workspaces: await this.setTaskWorkspace(decodeURIComponent(taskId), requiredString(body.path, 'path')) })
            return
          }
          if (req.method === 'POST' && url.pathname === '/api/ami/aamp/tasks') {
            const body = await readJson(req)
            const recipients = Array.isArray(body.recipients)
              ? body.recipients.filter((recipient: unknown): recipient is string => typeof recipient === 'string')
              : undefined
            const attachmentPaths = stringArray(body.attachmentPaths)
            const attachments = attachmentPaths.length > 0
              ? await readLocalAttachments(attachmentPaths, this.config.maxAttachmentBytes)
              : undefined
            const receipt = await this.sendTask({
              ...(typeof body.to === 'string' && body.to.trim() ? { to: body.to } : {}),
              ...(recipients !== undefined ? { recipients } : {}),
              title: requiredString(body.title, 'title'),
              bodyText: requiredString(body.bodyText, 'bodyText'),
              ...(typeof body.taskId === 'string' && body.taskId.trim() ? { taskId: body.taskId.trim() } : {}),
              ...(typeof body.parentTaskId === 'string' && body.parentTaskId.trim() ? { parentTaskId: body.parentTaskId.trim() } : {}),
              ...(typeof body.sessionKey === 'string' && body.sessionKey.trim() ? { sessionKey: body.sessionKey.trim() } : {}),
              ...(typeof body.groupId === 'string' && body.groupId.trim() ? { groupId: body.groupId.trim() } : {}),
              ...(typeof body.workspacePath === 'string' && body.workspacePath.trim() ? { workspacePath: body.workspacePath.trim() } : {}),
              ...(attachments?.length ? { attachments } : {}),
            })
            writeJson(res, receipt.status === 'pending-approval' ? 202 : 200, receipt)
            return
          }
          const replyMatch = /^\/api\/ami\/aamp\/tasks\/([^/]+)\/reply$/.exec(url.pathname)
          if (req.method === 'POST' && replyMatch) {
            const body = await readJson(req)
            const taskId = replyMatch[1]
            if (taskId === undefined) throw new Error('task id is required')
            const attachmentPaths = stringArray(body.attachmentPaths)
            const attachments = attachmentPaths.length > 0
              ? await readLocalAttachments(attachmentPaths, this.config.maxAttachmentBytes)
              : undefined
            const result = await this.sendReply(decodeURIComponent(taskId), requiredString(body.output, 'output'), 'user', attachments)
            writeJson(res, result.status === 'pending-approval' ? 202 : 200, result)
            return
          }
          const actionMatch = /^\/api\/ami\/aamp\/tasks\/([^/]+)\/(retry|redispatch)$/.exec(url.pathname)
          if (req.method === 'POST' && actionMatch) {
            const taskId = actionMatch[1]
            const action = actionMatch[2]
            if (taskId === undefined || action === undefined) throw new Error('task action is invalid')
            if (action === 'retry') writeJson(res, 200, await this.retryTask(decodeURIComponent(taskId)))
            else { await this.redispatchTask(decodeURIComponent(taskId)); writeJson(res, 200, { ok: true }) }
            return
          }
          res.writeHead(404)
          res.end('not found')
        } catch (error) {
          writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    }
    const dashboardAssetRoute = {
      kind: 'prefix' as const,
      path: '/images',
      handler: async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, peer?: unknown) => {
        const rejection = connectionRequestRejection(connection, req, peer)
        if (rejection !== undefined) {
          res.writeHead(rejection)
          res.end(rejection === 401 ? 'unauthorized' : 'forbidden')
          return
        }
        if (req.method !== 'GET') { res.writeHead(405); res.end('method not allowed'); return }
        const url = new URL(req.url ?? '/', 'http://dsh')
        await this.serveNativeDashboard(`/api/ami/aamp/shared-memory/dashboard${url.pathname}`, res)
      },
    }
    this.ctx.effect(() => {
      const dispose = webServer.register(route)
      return typeof dispose === 'function' ? dispose : () => {}
    }, 'aamp.web-api')
    this.ctx.effect(() => {
      const dispose = webServer.register(dashboardAssetRoute)
      return typeof dispose === 'function' ? dispose : () => {}
    }, 'aamp.native-dashboard-assets')
  }
}

function taskStatus(records: readonly DeliveryRecord[]): AampTaskStatus {
  if (records.some(record => record.status === 'failed')) return 'failed'
  if (records.some(record => record.resultStatus === 'help_needed')) return 'help_needed'
  if (records.some(record => record.resultStatus === 'rejected')) return 'rejected'
  if (records.some(record => record.intent === 'task.result')) return 'completed'
  if (records.some(record => record.intent === 'task.dispatch' && record.status === 'delivered')) return 'delivered'
  if (records.some(record => record.intent === 'mail.message' && record.status === 'delivered')) return 'delivered'
  return 'pending'
}

function hasDisplayContent(record: DeliveryRecord): boolean {
  return [record.title, record.bodyText, record.output, record.question, record.blockedReason, record.error]
    .some(value => typeof value === 'string' && value.trim() !== '')
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${field} is required`)
  return value.trim()
}

function requiredNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${field} is required`)
  return value
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => item.trim())
}

async function readJson(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON object required')
  return value as Record<string, unknown>
}

async function readRequestBody(req: import('node:http').IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

function writeJson(res: import('node:http').ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(body)
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
}
