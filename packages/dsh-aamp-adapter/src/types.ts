import type { Volatile } from '@deepseek-ai/cordis'
import type { AampAttachment, TaskDispatch } from 'aamp-sdk'
import type { AttachmentRecord, ScheduledTaskRecord } from './storage.ts'
import type { GroupContext } from './group-context.ts'
import type { MailProvider } from './mail-provider.ts'

type ConfigValue<T> = T | Volatile<T>

export interface AdapterConfig {
  email: Volatile<string | undefined>
  mailProvider: Volatile<MailProvider>
  mailAuthMode: Volatile<MailAuthMode>
  mailReceiveProtocol: Volatile<MailReceiveProtocol>
  baseUrl: Volatile<string>
  smtpHost: Volatile<string>
  smtpPort: Volatile<number | undefined>
  imapHost: Volatile<string>
  imapPort: Volatile<number>
  imapSecure: Volatile<boolean>
  imapMailbox: Volatile<string>
  oauthProvider: Volatile<string>
  oauthClientId: Volatile<string>
  oauthAuthorizationUrl: Volatile<string>
  oauthTokenUrl: Volatile<string>
  oauthRevokeUrl: Volatile<string>
  oauthUserInfoUrl: Volatile<string>
  oauthScopes: Volatile<string>
  oauthRedirectUri: Volatile<string>
  oauthClientSecretRef: Volatile<string>
  oauthTokenRef: Volatile<string>
  groupDirectoryUrl: Volatile<string>
  groupManifestPath: Volatile<string>
  groupManifestPublicKey: Volatile<string>
  groupPolicy: Volatile<'optional' | 'required' | 'off'>
  tlsRejectUnauthorized: boolean
  passwordRef: string
  agentPreset: string
  workspacePath: Volatile<string | undefined>
  maxAttachmentBytes: number
  reconnectIntervalMs: number
  reconcileLimit: number
  sharedMemoryBaseUrl: Volatile<string | undefined>
  sharedMemoryDashboardUrl: Volatile<string | undefined>
  sharedMemoryPasswordRef: Volatile<string>
  permissionPreset: Volatile<string>
  inboundPermissionMode: Volatile<InboundPermissionMode>
  /** Kept only so profiles written by older releases remain loadable. */
  inboundContactPolicy?: Volatile<string>
  defaultReply: Volatile<string>
  sendApprovalMode: Volatile<SendApprovalMode>
  agentInitiativeLevel: Volatile<AgentInitiativeLevel>
}

export type MailAuthMode = 'auto' | 'password' | 'oauth2'
export type MailReceiveProtocol = 'auto' | 'jmap' | 'imap'

export type SendApprovalMode = 'none' | 'allowlisted' | 'all'

export type AgentInitiativeLevel = 1 | 2 | 3
export type OutboundOrigin = 'user' | 'agent' | 'required' | 'scheduled'

export type InboundPermissionMode = 'full' | 'workspace' | 'approval'
export interface SendTaskInput {
  to?: string
  recipients?: string[]
  title: string
  bodyText: string
  taskId?: string
  parentTaskId?: string
  sessionKey?: string
  /** Local group scope carried in the existing AAMP dispatchContext header. */
  groupId?: string
  workspacePath?: string
  attachments?: AampAttachment[]
  origin?: OutboundOrigin
}

export interface SendTaskReceipt {
  taskId: string
  messageId: string
  status: 'submitted'
  partGroupId?: string
  partIndex?: number
  partTotal?: number
  receipts?: SendTaskReceipt[]
}

export interface SendApprovalRequest {
  requestId: string
  kind: 'task' | 'reply'
  from: string
  recipients: string[]
  title: string
  bodyText: string
  attachmentNames: string[]
  reason: string
  expiresAt: string
}

export interface SendTaskPendingReceipt {
  status: 'pending-approval'
  request: SendApprovalRequest
}

export type SendTaskResult = SendTaskReceipt | SendTaskPendingReceipt

export interface SendReplyReceipt {
  status: 'submitted'
}

export type SendReplyResult = SendReplyReceipt | SendTaskPendingReceipt

export type InboundTask = TaskDispatch

export type AampTaskStatus = 'pending' | 'delivered' | 'completed' | 'rejected' | 'help_needed' | 'failed'
export type AampSessionState = 'running' | 'idle' | 'stored' | 'missing'
export type AampMailbox = 'inbox' | 'outbox'

export interface AampTaskMessage {
  messageId: string
  intent: string
  mailbox: AampMailbox
  direction: 'inbound' | 'outbound'
  from: string
  to: string
  title?: string
  bodyText?: string
  output?: string
  question?: string
  receiveOnly?: boolean
  canReply?: boolean
  blockedReason?: string
  error?: string
  attachments?: AttachmentRecord[]
  replySource?: 'agent' | 'user'
  sendOrigin?: OutboundOrigin
  status: string
  timestamp: string
  groupId?: string
}

export interface AampTaskView {
  taskId: string
  channelId: string
  channelTitle?: string
  title: string
  peer: string
  direction: 'inbound' | 'outbound'
  folders: AampMailbox[]
  status: AampTaskStatus
  sessionId?: string
  sessionKey?: string
  workspacePath?: string
  sessionState?: AampSessionState
  lastMessageAt: string
  messages: AampTaskMessage[]
  groupId?: string
}

export type AampDirectoryState = 'unknown' | 'ready' | 'unavailable'

export interface AampStatusView {
  email?: string
  mailProvider?: MailProvider
  mailAuthMode?: MailAuthMode
  mailReceiveProtocol?: MailReceiveProtocol
  oauthCredentialConfigured?: boolean
  connected: boolean
  connectionState: 'unconfigured' | 'connecting' | 'connected' | 'disconnected' | 'error'
  lastError?: string
  directoryState: AampDirectoryState
  groupDirectorySource?: 'signed-manifest' | 'directory' | 'none'
  groupManifestVersion?: number
  directoryDetail?: string
  workspacePath?: string
  agentPreset: string
  passwordRef?: string
  credentialConfigured?: boolean
  maxSingleBodyBytes?: number
  maxBodyParts?: number
  groupIds?: string[]
  groupNames?: string[]
  sharedMemoryConfigured?: boolean
  sharedMemoryConnected?: boolean
  sharedMemoryUserUrl?: string
  sharedMemoryDashboardUrl?: string
  sharedMemoryError?: string
  sharedMemoryPending?: number
  defaultReply?: string
  sendApprovalMode?: SendApprovalMode
  agentInitiativeLevel?: AgentInitiativeLevel
  allowedSenders?: string[]
  mailCapabilities?: {
    authentication: boolean
    sending: boolean
    receiving: boolean
    aamp: boolean
  }
}

export interface ScheduledTaskView extends ScheduledTaskRecord {
  scheduleStatus: 'active' | 'inactive' | 'missing'
}

export interface AampDirectoryView {
  agents: AampDirectoryEntry[]
  available: boolean
  source: 'live' | 'cache'
  detail?: string
}

export interface AampWorkspaceView {
  id: string
  path: string
  title: string
  current: boolean
}

export interface GroupProfileView {
  groupId: string
  content: string
  updatedAt: string
}

export interface AampDirectoryEntry {
  email: string
  summary: string | null
}

export type { GroupContext }
