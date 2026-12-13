import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

const nonEmpty = z.string().min(1)

const scheduledTaskStatus = z.enum(['never', 'running', 'completed', 'failed'])

export const attachmentSchema = z.object({
  filename: nonEmpty,
  contentType: nonEmpty,
  size: z.number().int().min(0),
  blobId: nonEmpty.optional(),
  localPath: nonEmpty.optional(),
}).strict()

export const deliverySchema = z.object({
  ownerEmail: nonEmpty.optional(),
  groupId: nonEmpty.optional(),
  messageId: nonEmpty,
  taskId: nonEmpty,
  parentTaskId: nonEmpty.optional(),
  channelId: nonEmpty.optional(),
  intent: z.string().min(1),
  mailbox: z.enum(['inbox', 'outbox']).optional(),
  status: z.enum(['received', 'delivered', 'failed']),
  error: z.string().optional(),
  resultStatus: z.enum(['completed', 'rejected', 'help_needed']).optional(),
  replySource: z.enum(['agent', 'user']).optional(),
  sendOrigin: z.enum(['user', 'agent', 'required', 'scheduled']).optional(),
  initiativeKey: z.string().optional(),
  title: z.string().optional(),
  bodyText: z.string().optional(),
  output: z.string().optional(),
  question: z.string().optional(),
  blockedReason: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
  sessionId: z.string().optional(),
  workspacePath: z.string().optional(),
  from: nonEmpty,
  to: nonEmpty,
  receivedAt: nonEmpty,
  updatedAt: nonEmpty,
}).strict()

export const threadSchema = z.object({
  ownerEmail: nonEmpty.optional(),
  groupId: nonEmpty.optional(),
  taskId: nonEmpty,
  parentTaskId: nonEmpty.optional(),
  channelId: nonEmpty.optional(),
  channelKey: nonEmpty.optional(),
  sessionKey: z.string().optional(),
  sessionId: nonEmpty,
  peer: nonEmpty,
  title: nonEmpty,
  lastMessageAt: nonEmpty,
  workspacePath: z.string().optional(),
}).strict()

export const channelSchema = z.object({
  ownerEmail: nonEmpty.optional(),
  groupId: nonEmpty.optional(),
  channelId: nonEmpty,
  channelKey: nonEmpty,
  peer: nonEmpty,
  title: nonEmpty,
  sessionId: nonEmpty,
  workspacePath: z.string().optional(),
  lastMessageAt: nonEmpty,
}).strict()

export const preferenceSchema = z.object({
  workspacePath: z.string().optional(),
  amiWorkspacePath: z.string().optional(),
  dailyReportEnabled: z.boolean().optional(),
  dailyReportTime: z.string().optional(),
  dailyReportTimeZone: z.string().optional(),
  dailyReportTitle: z.string().optional(),
  dailyReportScheduleId: z.string().optional(),
  dailyReportSessionId: z.string().optional(),
  dailyReportWorkspacePath: z.string().optional(),
}).strict()

export const scheduledTaskSchema = z.object({
  ownerEmail: nonEmpty.optional(),
  groupId: nonEmpty.optional(),
  taskId: nonEmpty,
  title: nonEmpty,
  prompt: nonEmpty,
  time: nonEmpty,
  intervalDays: z.number().int().min(1).max(3650),
  timeZone: nonEmpty,
  enabled: z.boolean(),
  builtIn: z.enum(['leader-progress', 'local-progress']).optional(),
  scheduleId: nonEmpty.optional(),
  sessionId: nonEmpty.optional(),
  workspacePath: nonEmpty.optional(),
  lastRunAt: nonEmpty.optional(),
  lastRunDate: nonEmpty.optional(),
  lastRunId: nonEmpty.optional(),
  lastStatus: scheduledTaskStatus,
  lastError: z.string().optional(),
  lastSummary: z.string().optional(),
  nextRunAt: nonEmpty.optional(),
  failureCount: z.number().int().min(0).max(100).optional(),
  nextRetryAt: nonEmpty.optional(),
  lastAlertAt: nonEmpty.optional(),
  lastDeliveryMessageId: nonEmpty.optional(),
  lastDeliveryScheduledAt: nonEmpty.optional(),
  unfinishedDeliveryMessageId: nonEmpty.optional(),
  deliveryOpenedAt: nonEmpty.optional(),
  retiredScheduleIds: z.array(nonEmpty).max(50).optional(),
  retired: z.boolean().optional(),
  createdAt: nonEmpty,
  updatedAt: nonEmpty,
}).strict()

export const sharedMemoryQueueSchema = z.object({
  ownerEmail: nonEmpty,
  groupId: nonEmpty,
  operation: z.enum(['add', 'update', 'delete', 'request']),
  idempotencyKey: nonEmpty,
  payload: nonEmpty,
  attempts: z.number().int().min(0).max(100).default(0),
  lastError: z.string().optional(),
  nextRetryAt: nonEmpty.optional(),
  createdAt: nonEmpty,
  updatedAt: nonEmpty,
}).strict()

export const allowedSenderSchema = z.object({
  ownerEmail: nonEmpty,
  senderEmail: nonEmpty,
  createdAt: nonEmpty,
  updatedAt: nonEmpty,
}).strict()

export const aampDomain = defineDomain({
  name: 'ami_aamp',
  version: 1,
  tables: {
    deliveries: domainTable<string, z.infer<typeof deliverySchema>>(deliverySchema),
    threads: domainTable<string, z.infer<typeof threadSchema>>(threadSchema),
    channels: domainTable<string, z.infer<typeof channelSchema>>(channelSchema),
    preferences: domainTable<string, z.infer<typeof preferenceSchema>>(preferenceSchema),
    scheduled_tasks: domainTable<string, z.infer<typeof scheduledTaskSchema>>(scheduledTaskSchema),
    shared_memory_queue: domainTable<string, z.infer<typeof sharedMemoryQueueSchema>>(sharedMemoryQueueSchema),
    allowed_senders: domainTable<string, z.infer<typeof allowedSenderSchema>>(allowedSenderSchema),
  },
})

export type DeliveryRecord = z.infer<typeof deliverySchema>
export type AttachmentRecord = z.infer<typeof attachmentSchema>
export type ThreadRecord = z.infer<typeof threadSchema>
export type ChannelRecord = z.infer<typeof channelSchema>
export type AampPreferences = z.infer<typeof preferenceSchema>
export type ScheduledTaskRecord = z.infer<typeof scheduledTaskSchema>
export type SharedMemoryQueueRecord = z.infer<typeof sharedMemoryQueueSchema>
export type AllowedSenderRecord = z.infer<typeof allowedSenderSchema>
