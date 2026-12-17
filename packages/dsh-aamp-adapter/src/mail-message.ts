import { GROUP_HEADER, GROUP_PROTOCOL } from './group-protocol.ts'
import { parseAampHeaders, type ReceivedAttachment } from 'aamp-sdk'

/** A regular mailbox message kept outside the AAMP task protocol. */
export interface MailMessage {
  messageId: string
  from: string
  to: string
  subject: string
  bodyText: string
  headers: Record<string, string>
  receivedAt: string
  attachments?: ReceivedAttachment[]
}

export type MailMessageListener = (message: MailMessage) => void | Promise<void>

export function isGroupMail(headers: Record<string, string>): boolean {
  return headers[GROUP_HEADER]?.trim().toLowerCase() === GROUP_PROTOCOL
}

/** Even malformed group control must never fall through to AAMP. */
export function mailboxRoute(message: MailMessage) {
  if (isGroupMail(message.headers)) return 'group'
  if (!message.headers['x-aamp-intent'] || !message.headers['x-aamp-taskid']) return 'mail'
  try {
    const task = parseAampHeaders(message)
    if (task && 'intent' in task && ['task.dispatch', 'task.result', 'task.ack', 'task.help_needed'].includes(task.intent)) return task
  } catch { /* Keep unreadable protocol messages in the inbox. */ }
  return 'mail'
}
