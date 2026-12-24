import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Button,
  IconCheckCircleOutlineRegular,
  IconChecklistOutlineRegular,
  IconClockOutlineRegular,
  IconPlusOutlineRegular,
  IconRefreshOutlineRegular,
  IconSendOutlineRegular,
  Tag,
  type TagTone,
} from './ui-primitives.tsx'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import css from './AampBody.module.css'

type AampTaskStatus = 'pending' | 'delivered' | 'completed' | 'rejected' | 'help_needed' | 'failed'
type MailboxFolder = 'inbox' | 'outbox'
type TaskFilter = 'all' | 'open' | 'completed'

interface AampTaskMessage {
  messageId: string
  intent: string
  mailbox?: MailboxFolder
  direction: 'inbound' | 'outbound'
  from: string
  to: string
  bodyText?: string
  output?: string
  question?: string
  receiveOnly?: boolean
  canReply?: boolean
  blockedReason?: string
  error?: string
  attachments?: AttachmentView[]
  replySource?: 'agent' | 'user'
  status: string
  timestamp: string
}

interface AttachmentView {
  filename: string
  contentType: string
  size: number
  localPath?: string
}

interface AampTaskView {
  taskId: string
  channelId: string
  channelTitle?: string
  title: string
  peer: string
  direction: 'inbound' | 'outbound'
  folders?: MailboxFolder[]
  status: AampTaskStatus
  sessionId?: string
  workspacePath?: string
  sessionState?: 'running' | 'idle' | 'stored' | 'missing'
  lastMessageAt: string
  messages: AampTaskMessage[]
}

interface AampStatusView {
  email?: string
  connected: boolean
  connectionState: 'unconfigured' | 'connecting' | 'connected' | 'disconnected' | 'error'
  lastError?: string
  directoryState?: 'unknown' | 'ready' | 'unavailable'
  directoryDetail?: string
  workspacePath?: string
  agentPreset: string
  mailCapabilities?: {
    authentication: boolean
    sending: boolean
    receiving: boolean
    aamp: boolean
  }
  sendApprovalMode?: 'none' | 'all'
  defaultReply?: string
}

interface TaskResponse { tasks: AampTaskView[] }
interface WorkspaceView { id: string; path: string; title: string; current: boolean }
interface WorkspaceResponse { workspaces: WorkspaceView[] }
interface NewTaskState { to: string; title: string; bodyText: string; attachmentPaths: string; workspacePath?: string; groupId?: string }
interface SendApprovalRequest {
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
interface PendingSendResponse { requests: SendApprovalRequest[] }
type SendResult = { status: 'submitted' } | { status: 'pending-approval'; request: SendApprovalRequest }
interface ScheduledTaskView {
  taskId: string
  title: string
  prompt: string
  time: string
  intervalDays: number
  timeZone: string
  enabled: boolean
  builtIn?: 'leader-progress' | 'local-progress'
  scheduleId?: string
  sessionId?: string
  lastRunAt?: string
  lastStatus: 'never' | 'running' | 'completed' | 'failed'
  lastError?: string
  nextRunAt?: string
  scheduleStatus: 'active' | 'inactive' | 'missing'
}
interface ScheduledTaskResponse { tasks: ScheduledTaskView[] }
interface ScheduledTaskDraft {
  taskId?: string
  title: string
  time: string
  intervalDays: string
  prompt: string
  enabled: boolean
}

type ContactPermission = 'receive' | 'execute'
interface ContactView { email: string; permission: ContactPermission; createdAt: string; updatedAt: string }
interface GroupMemberView { email: string; role: 'owner' | 'member'; status: 'invited' | 'active' | 'left' | 'removed'; contactPermission: ContactPermission | 'none' }
interface GroupView { groupId: string; name: string; groupOwnerEmail: string; localRole: 'owner' | 'member'; version: number; state: 'pending' | 'active' | 'left' | 'removed' | 'dissolved'; members: GroupMemberView[]; workspacePath?: string; updatedAt: string }
interface GroupProfileView { groupId: string; content: string; updatedAt: string }
interface GroupInviteView { invitationId: string; groupId: string; name: string; groupOwnerEmail: string; targetEmail: string; groupVersion: number; status: 'pending' | 'accepted' | 'declined' | 'active' | 'removed'; members: GroupMemberView[]; issuedAt: string; updatedAt: string }
interface ContactsResponse { contacts: ContactView[] }
interface GroupsResponse { groups: GroupView[]; invites: GroupInviteView[] }

interface AampChannelView {
  channelId: string
  title: string
  peer: string
  direction: 'inbound' | 'outbound'
  folders: MailboxFolder[]
  status: AampTaskStatus
  sessionId?: string
  workspacePath?: string
  sessionState?: AampTaskView['sessionState']
  lastMessageAt: string
  tasks: AampTaskView[]
}

interface ChannelMessage extends AampTaskMessage {
  taskId: string
}

export type AampBodyProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'amiAamp'> & {
  openSession?: (sessionId: string) => void
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // Resolve against the document directory so a DSH deployment mounted under
  // any reverse-proxy prefix keeps its API traffic inside that mount. The
  // backend routes are origin-root paths, but the browser-facing proxy owns
  // the external prefix.
  const url = typeof document === 'undefined'
    ? path
    : new URL(path.replace(/^\/+/, ''), document.baseURI).toString()
  const response = await fetch(url, { credentials: 'same-origin', ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } })
  if (!response.ok) {
    const body = await response.text()
    let detail = body
    try { detail = JSON.parse(body).error ?? body } catch {}
    throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`)
  }
  return response.json() as Promise<T>
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function timestampValue(value: string): number {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function compareTimestampDescending(left: string, right: string): number {
  const difference = timestampValue(right) - timestampValue(left)
  return difference !== 0 ? difference : right.localeCompare(left)
}

function messageText(message: AampTaskMessage): string {
  return message.output ?? message.bodyText ?? message.question ?? message.blockedReason ?? message.error ?? ''
}

function messagePreview(text: string, limit = 50): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  return compact.length > limit ? `${compact.slice(0, limit).trimEnd()}…` : compact
}

async function copyToClipboard(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const input = document.createElement('textarea')
  input.value = value
  input.style.position = 'fixed'
  input.style.opacity = '0'
  document.body.appendChild(input)
  input.select()
  document.execCommand('copy')
  input.remove()
}

function hasMessageText(message: AampTaskMessage): boolean {
  return message.intent === 'mail.message' || Boolean(message.attachments?.length) || messageText(message).trim() !== ''
}

function peerInitial(peer: string): string {
  return peer.trim().charAt(0).toUpperCase() || '?'
}

function taskFolders(task: AampTaskView): MailboxFolder[] {
  return task.folders?.length ? task.folders : [task.direction === 'inbound' ? 'inbox' : 'outbox']
}

function messageFolder(message: AampTaskMessage): MailboxFolder {
  return message.mailbox ?? (message.direction === 'inbound' ? 'inbox' : 'outbox')
}

function taskMessages(task: AampTaskView, folder: MailboxFolder): AampTaskMessage[] {
  return task.messages.filter(message => messageFolder(message) === folder && message.intent !== 'task.ack')
}

function isTimelineMessage(message: AampTaskMessage): boolean {
  return message.intent !== 'task.ack'
}

function channelStatus(tasks: AampTaskView[]): AampTaskStatus {
  return [...tasks].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0]?.status ?? 'pending'
}

function buildChannels(tasks: AampTaskView[], folder: MailboxFolder): AampChannelView[] {
  const grouped = new Map<string, AampChannelView>()
  for (const task of tasks) {
    if (!taskFolders(task).includes(folder)) continue
    const current = grouped.get(task.channelId)
    if (current) {
      current.tasks.push(task)
      for (const candidate of taskFolders(task)) if (!current.folders.includes(candidate)) current.folders.push(candidate)
      if (timestampValue(task.lastMessageAt) > timestampValue(current.lastMessageAt)) {
        current.lastMessageAt = task.lastMessageAt
        if (task.sessionId !== undefined) current.sessionId = task.sessionId
        if (task.workspacePath !== undefined) current.workspacePath = task.workspacePath
        if (task.sessionState !== undefined) current.sessionState = task.sessionState
      }
      current.status = channelStatus(current.tasks)
      continue
    }
    grouped.set(task.channelId, {
      channelId: task.channelId,
      title: task.channelTitle ?? task.title,
      peer: task.peer,
      direction: task.direction,
      folders: [...taskFolders(task)],
      status: task.status,
      ...(task.sessionId ? { sessionId: task.sessionId } : {}),
      ...(task.workspacePath ? { workspacePath: task.workspacePath } : {}),
      ...(task.sessionState ? { sessionState: task.sessionState } : {}),
      lastMessageAt: task.lastMessageAt,
      tasks: [task],
    })
  }
  return [...grouped.values()].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
}

function buildWorkbenchChannels(tasks: AampTaskView[]): AampChannelView[] {
  const merged = new Map<string, AampChannelView>()
  for (const channel of [...buildChannels(tasks, 'inbox'), ...buildChannels(tasks, 'outbox')]) {
    const existing = merged.get(channel.channelId)
    if (existing === undefined) {
      merged.set(channel.channelId, { ...channel, folders: [...channel.folders], tasks: [...channel.tasks] })
      continue
    }
    for (const folder of channel.folders) if (!existing.folders.includes(folder)) existing.folders.push(folder)
    const taskIds = new Set(existing.tasks.map(task => task.taskId))
    for (const task of channel.tasks) if (!taskIds.has(task.taskId)) existing.tasks.push(task)
    existing.lastMessageAt = timestampValue(channel.lastMessageAt) > timestampValue(existing.lastMessageAt) ? channel.lastMessageAt : existing.lastMessageAt
    existing.status = channelStatus(existing.tasks)
  }
  return [...merged.values()].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
}

function channelMatchesSearch(channel: AampChannelView, folder: MailboxFolder, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) return true
  const messages = channel.tasks.flatMap(task => folder === 'inbox' ? task.messages : taskMessages(task, 'outbox'))
  const haystack = [channel.channelId, channel.title, channel.peer, ...messages.flatMap(message => [message.from, message.to, messageText(message)])]
    .join('\n')
    .toLocaleLowerCase()
  return haystack.includes(normalized)
}

function statusTone(status: AampTaskStatus | AampStatusView['connectionState']): TagTone {
  if (status === 'connected' || status === 'completed') return 'success'
  if (status === 'delivered') return 'info'
  if (status === 'pending' || status === 'connecting' || status === 'help_needed') return 'warning'
  if (status === 'failed' || status === 'rejected' || status === 'error' || status === 'disconnected') return 'danger'
  return 'neutral'
}

function statusLabel(status: AampTaskStatus | AampStatusView['connectionState'], t: AampBodyProps['t']): string {
  return t(status)
}

function capabilityLabel(value: boolean, t: AampBodyProps['t']): string {
  return value ? t('available') : t('unavailable')
}

function intentLabel(intent: string, t: AampBodyProps['t']): string {
  if (intent === 'task.dispatch') return t('taskMessage')
  if (intent === 'task.result') return t('resultMessage')
  if (intent === 'task.ack') return t('ackMessage')
  if (intent === 'task.help_needed') return t('helpMessage')
  if (intent === 'mail.message') return t('mailMessage')
  return t('collaborationMessage')
}

function sessionStateLabel(state: AampTaskView['sessionState'], t: AampBodyProps['t']): string {
  if (state === 'running') return t('running')
  if (state === 'idle') return t('idle')
  if (state === 'stored') return t('stored')
  return t('missing')
}

interface DirectoryEntry { email: string; summary: string | null }

function WorkspaceSelect({ t, workspaces, value, onChange }: { t: AampBodyProps['t']; workspaces: WorkspaceView[]; value: string | undefined; onChange: (path: string) => void }): ReactNode {
  return <label className={css.workspaceControl}><span>{t('workspace')}</span><select className={css.workspaceSelect} value={value ?? ''} onChange={event => { onChange(event.target.value) }}><option value="">{t('workspaceDefault')}</option>{workspaces.map(workspace => <option value={workspace.path} key={workspace.id}>{workspace.title}</option>)}</select></label>
}

function parseRecipients(value: string): string[] {
  return [...new Set(value.split(/[;,\n]/).map(recipient => recipient.trim().toLowerCase()).filter(Boolean))]
}

function attachmentPaths(value: string): string[] {
  return value.split(/\r?\n/).map(path => path.trim()).filter(Boolean)
}

function NewTask({ t, initial, workspaces, onCancel, onSent, onPending }: { t: AampBodyProps['t']; initial?: Partial<NewTaskState>; workspaces: WorkspaceView[]; onCancel: () => void; onSent: () => void; onPending: (request: SendApprovalRequest) => void }): ReactNode {
  const initialWorkspacePath = initial?.workspacePath
  const [draft, setDraft] = useState<NewTaskState>(() => ({
    to: initial?.to ?? '',
    title: initial?.title ?? '',
    bodyText: initial?.bodyText ?? '',
    attachmentPaths: initial?.attachmentPaths ?? '',
    ...(initialWorkspacePath !== undefined ? { workspacePath: initialWorkspacePath } : {}),
  }))
  const [error, setError] = useState<string>()
  const [directory, setDirectory] = useState<DirectoryEntry[]>([])
  const [groups, setGroups] = useState<GroupView[]>([])
  useEffect(() => {
    void api<{ agents: DirectoryEntry[]; available?: boolean }>('/api/ami/aamp/directory', { cache: 'no-store' }).then(value => {
      setDirectory(value.agents)
    }).catch(() => {})
  }, [])
  useEffect(() => { void api<GroupsResponse>('/api/ami/aamp/groups', { cache: 'no-store' }).then(value => { setGroups(value.groups) }).catch(() => {}) }, [])
  const typedRecipients = parseRecipients(draft.to)
  const prefix = typedRecipients.length === 1 && !/[;,\n]/.test(draft.to) ? typedRecipients[0] ?? '' : ''
  const candidates = prefix === '' ? [] : directory.filter(entry => entry.email.toLowerCase().startsWith(prefix))
  const submit = async (): Promise<void> => {
    if (typedRecipients.length === 0 || !draft.title.trim() || !draft.bodyText.trim()) { setError(t('required')); return }
    try {
      const result = await api<SendResult>('/api/ami/aamp/tasks', { method: 'POST', body: JSON.stringify({ ...draft, attachmentPaths: attachmentPaths(draft.attachmentPaths), to: typedRecipients[0], recipients: typedRecipients }) })
      if (result.status === 'pending-approval') onPending(result.request)
      else onSent()
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
  }
  return <div className={css.composePage}>
    <div className={css.composeHeader}>
      <div><div className={css.pageTitle}>{t('newTask')}</div></div>
      <Button size="sm" onClick={onCancel}>{t('cancel')}</Button>
    </div>
    <div className={css.composeCard}>
      <label className={css.label}>{t('target')}<input className={css.input} autoFocus value={draft.to} placeholder={t('targetPlaceholder')} onChange={event => { setDraft({ ...draft, to: event.target.value }) }} />{candidates.length > 0 && <div className={css.directoryCandidates}>{candidates.slice(0, 8).map(entry => <button className={css.directoryCandidate} type="button" key={entry.email} onClick={() => { const existing = parseRecipients(draft.to).filter(recipient => recipient !== entry.email.toLowerCase()); setDraft({ ...draft, to: [...existing, entry.email].join(', ') }) }}><strong>{entry.email}</strong>{entry.summary && <span>{entry.summary}</span>}</button>)}</div>}{typedRecipients.length > 1 && <div className={css.subtle}>{t('recipientCount')}</div>}</label>
      {groups.filter(group => group.state === 'active').length > 0 && <label className={css.label}>{t('groupRecipient')}<select className={css.input} value={draft.groupId ?? ''} onChange={event => { const group = groups.find(item => item.groupId === event.target.value); if (!group) { setDraft({ ...draft, groupId: undefined }); return } const members = group.members.filter(member => member.status === 'active').map(member => member.email); setDraft({ ...draft, groupId: group.groupId, to: [...new Set([...parseRecipients(draft.to), ...members])].join(', ') }) }}><option value="">{t('groupRecipientPlaceholder')}</option>{groups.filter(group => group.state === 'active').map(group => <option value={group.groupId} key={group.groupId}>{group.name}</option>)}</select></label>}
      <label className={css.label}>{t('title')}<input className={css.input} value={draft.title} onChange={event => { setDraft({ ...draft, title: event.target.value }) }} /></label>
      <label className={css.label}>{t('body')}<textarea className={css.textarea} value={draft.bodyText} onChange={event => { setDraft({ ...draft, bodyText: event.target.value }) }} /></label>
      <label className={css.label}>{t('attachments')}<textarea className={css.attachmentInput} placeholder={t('attachmentPathPlaceholder')} value={draft.attachmentPaths} onChange={event => { setDraft({ ...draft, attachmentPaths: event.target.value }) }} /></label>
      <WorkspaceSelect t={t} workspaces={workspaces} value={draft.workspacePath} onChange={workspacePath => { setDraft({ ...draft, workspacePath }) }} />
      {error !== undefined && <div className={css.notice}>{error}</div>}
      <div className={css.formActions}><Button variant="primary" icon={<IconSendOutlineRegular size={16} />} onClick={() => { void submit() }}>{t('send')}</Button></div>
    </div>
  </div>
}

function ReplyComposer({ t, onSent }: { t: AampBodyProps['t']; onSent: (output: string, attachmentPaths: string[]) => Promise<void> }): ReactNode {
  const [output, setOutput] = useState('')
  const [attachmentDraft, setAttachmentDraft] = useState('')
  const [error, setError] = useState<string>()
  const [sending, setSending] = useState(false)
  const submit = async (): Promise<void> => {
    if (!output.trim() || sending) return
    setSending(true); setError(undefined)
    try { await onSent(output.trim(), attachmentPaths(attachmentDraft)); setOutput(''); setAttachmentDraft('') } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) } finally { setSending(false) }
  }
  return <div className={css.composer}>
    <div className={css.composerTitle}>{t('reply')}</div>
    <textarea className={css.replyTextarea} placeholder={t('replyPlaceholder')} value={output} onChange={event => { setOutput(event.target.value) }} />
    <textarea className={css.attachmentInput} placeholder={t('attachmentPathPlaceholder')} value={attachmentDraft} onChange={event => { setAttachmentDraft(event.target.value) }} />
    {error !== undefined && <div className={css.errorNotice}>{error}</div>}
    <div className={css.composerActions}><Button variant="primary" icon={<IconSendOutlineRegular size={16} />} disabled={sending || !output.trim()} onClick={() => { void submit() }}>{sending ? t('sending') : t('submit')}</Button></div>
  </div>
}

function MessageCard({ message, isLatest, t }: { message: AampTaskMessage; isLatest: boolean; t: AampBodyProps['t'] }): ReactNode {
  const folder = messageFolder(message)
  const isSuccessfulReply = folder === 'outbox'
    && message.intent === 'task.result'
    && message.replySource !== undefined
    && message.status === 'completed'
  const text = messageText(message) || '—'
  const [copiedPath, setCopiedPath] = useState<string>()
  const copyPath = async (path: string): Promise<void> => {
    await copyToClipboard(path)
    setCopiedPath(path)
    window.setTimeout(() => { setCopiedPath(current => current === path ? undefined : current) }, 1200)
  }
  return <details className={`${css.message} ${isSuccessfulReply ? css.messageReply : ''}`} open={isLatest}>
    <summary className={css.messageSummary}>
      <div className={css.messageHeader}><div className={css.messageKind}><span className={css.messageDot} />{folder === 'inbox' ? t('received') : t('sent')}<span className={css.messageIntent}>{intentLabel(message.intent, t)}{message.receiveOnly && ' · ' + t('contactReceive')}</span></div><time className={css.messageDate} dateTime={message.timestamp}>{formatTimestamp(message.timestamp)}</time></div>
      <div className={css.messageParticipants}><span>{message.from}</span><span className={css.messageArrow}>→</span><span>{message.to}</span></div>
      {!isLatest && <div className={css.messagePreview}>{messagePreview(text)}</div>}
    </summary>
    <div className={css.messageBody}>{text}</div>
    {message.attachments?.length ? <div className={css.attachments}><div className={css.attachmentsTitle}>{t('attachments')}</div>{message.attachments.map((attachment, index) => attachment.localPath ? <button className={css.attachment} type="button" key={`${attachment.filename}-${index}`} title={attachment.localPath} onClick={() => { void copyPath(attachment.localPath as string) }}>{copiedPath === attachment.localPath ? t('attachmentCopied') : attachment.filename}</button> : <span className={css.attachmentName} key={`${attachment.filename}-${index}`}>{attachment.filename}</span>)}</div> : null}
    {message.replySource !== undefined && <div className={css.messageSource}>{message.replySource === 'agent' ? t('agentAutoReply') : t('userReplied')}</div>}
  </details>
}

function ChannelDetail({ channel, folder, status, workspaces, t, onRefresh, onWorkspaceChange, onPending, openSession }: { channel: AampChannelView; folder: MailboxFolder; status: AampStatusView | undefined; workspaces: WorkspaceView[]; t: AampBodyProps['t']; onRefresh: () => Promise<void>; onWorkspaceChange: (taskId: string, path: string) => Promise<void>; onPending: (request: SendApprovalRequest) => void; openSession?: ((sessionId: string) => void) | undefined }): ReactNode {
  const messages = channel.tasks.flatMap(task => task.messages.map(message => ({ ...message, taskId: task.taskId } as ChannelMessage)))
    .filter(message => isTimelineMessage(message) && (folder === 'inbox' ? hasMessageText(message) : messageFolder(message) === 'outbox' && hasMessageText(message)))
    .sort((left, right) => compareTimestampDescending(left.timestamp, right.timestamp))
  const hasInbound = folder === 'inbox'
  const allMessages = channel.tasks.flatMap(task => task.messages).filter(isTimelineMessage)
  const latestInboundTask = [...channel.tasks]
    .filter(task => task.messages.some(message => messageFolder(message) === 'inbox'))
    .sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0]
  const latestTask = [...channel.tasks].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0]
  const localReply = allMessages.find(message => message.mailbox === 'outbox' && message.replySource !== undefined)
  const hasReceivedResult = allMessages.some(message => message.mailbox === 'inbox' && message.intent === 'task.result')
  const canReply = hasInbound && latestInboundTask?.messages.some(message => message.canReply) === true
  const receiveOnly = hasInbound && latestInboundTask?.messages.find(message => message.mailbox === 'inbox')?.receiveOnly
  const regularMail = latestTask?.messages.some(message => message.intent === 'mail.message')
  const replyState = receiveOnly ? t('contactReceive') : folder === 'outbox'
    ? t('sent')
    : localReply?.replySource === 'agent'
      ? t('agentAutoReply')
      : localReply?.replySource === 'user'
        ? t('userReplied')
        : hasReceivedResult ? t('resultReceived') : regularMail ? t('mailMessage') : t('waitingForReply')
  const reply = async (output: string, attachmentPaths: string[]): Promise<void> => {
    if (!latestInboundTask) throw new Error(t('noInboundTask'))
    const result = await api<SendResult>(`/api/ami/aamp/tasks/${encodeURIComponent(latestInboundTask.taskId)}/reply`, { method: 'POST', body: JSON.stringify({ output, attachmentPaths }) })
    if (result.status === 'pending-approval') onPending(result.request)
    else await onRefresh()
  }
  return <article className={css.detail}>
    <div className={css.detailHeader}>
      <div className={css.detailIdentity}><div className={css.avatarLarge}>{peerInitial(channel.peer)}</div><div><div className={css.detailTitle}>{channel.title}</div><div className={css.detailMeta}>{hasInbound ? `${t('from')} ${channel.peer}` : `${t('to')} ${channel.peer}`}</div></div></div>
      <Tag tone={statusTone(channel.status)}>{statusLabel(channel.status, t)}</Tag>
    </div>
    <div className={css.detailSummary}><span>{folder === 'inbox' ? t('inbox') : t('outbox')} · {channel.tasks.length} {t('tasksInChannel')}</span><span>{formatTimestamp(messages[0]?.timestamp ?? channel.lastMessageAt)}</span></div>
    {!receiveOnly && !regularMail && <WorkspaceSelect t={t} workspaces={workspaces} value={channel.workspacePath} onChange={path => { if (latestTask) void onWorkspaceChange(latestTask.taskId, path) }} />}
    <div className={css.replyState}><span className={css.replyStateDot} />{replyState}</div>
    {hasInbound && (canReply || !receiveOnly) && latestInboundTask && <ReplyComposer t={t} onSent={reply} />}
    <div className={css.timeline}>{messages.length === 0 ? <div className={css.empty}>{t('empty')}</div> : messages.map((message, index) => <MessageCard key={`${message.taskId}-${message.messageId}-${messageFolder(message)}`} message={message} isLatest={index === 0} t={t} />)}</div>
    {!hasInbound && !regularMail && <div className={css.detailHint}>{t('waitingForReply')}</div>}
    <details className={css.metaDisclosure}>
      <summary>{t('agentObservation')}</summary>
      <div className={css.observationGrid}>
        <div><span className={css.observationLabel}>{t('channelId')}</span><code>{channel.channelId}</code></div>
        <div><span className={css.observationLabel}>{t('participants')}</span><span>{status?.email ?? '—'} · {channel.peer}</span></div>
        <div><span className={css.observationLabel}>{t('sessionState')}</span><Tag tone={channel.sessionState === 'running' ? 'info' : channel.sessionState === 'missing' ? 'danger' : 'neutral'}>{sessionStateLabel(channel.sessionState, t)}</Tag></div>
        <div className={css.sessionCell}><span className={css.observationLabel}>{t('session')}</span>{channel.sessionId !== undefined && openSession !== undefined ? <Button size="sm" onClick={() => { openSession(channel.sessionId as string) }}>{t('openSession')}</Button> : <span>{t('noSession')}</span>}</div>
        <div><span className={css.observationLabel}>{t('taskId')}</span><span>{channel.tasks.map(task => task.taskId).join(', ')}</span></div>
      </div>
    </details>
  </article>
}

function SendApprovalDialog({ t, request, onApprove, onReject }: { t: AampBodyProps['t']; request: SendApprovalRequest; onApprove: () => Promise<void>; onReject: () => Promise<void> }): ReactNode {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const act = async (action: () => Promise<void>): Promise<void> => {
    if (busy) return
    setBusy(true); setError(undefined)
    try { await action() } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); setBusy(false) }
  }
  return <div className={css.approvalOverlay} role="presentation">
    <section className={css.approvalDialog} role="dialog" aria-modal="true" aria-labelledby="aamp-send-approval-title">
      <div className={css.approvalHeader}><div><div className={css.pageTitle} id="aamp-send-approval-title">{t('sendApprovalTitle')}</div><div className={css.subtle}>{t('sendApprovalExpires')} {formatTimestamp(request.expiresAt)}</div></div><Button size="sm" disabled={busy} onClick={() => { void act(onReject) }}>{t('close')}</Button></div>
      <div className={css.approvalDetails}>
        <div><span>{t('sendApprovalFrom')}</span><strong>{request.from}</strong></div>
        <div><span>{t('sendApprovalTo')}</span><strong>{request.recipients.join(', ')}</strong></div>
        <div><span>{t('sendApprovalSubject')}</span><strong>{request.title}</strong></div>
        <div><span>{t('sendApprovalReason')}</span><strong>{request.reason}</strong></div>
        <div className={css.approvalBody}><span>{t('sendApprovalBody')}</span><pre>{request.bodyText}</pre></div>
        {request.attachmentNames.length > 0 && <div><span>{t('sendApprovalAttachments')}</span><strong>{request.attachmentNames.join(', ')}</strong></div>}
      </div>
      {error !== undefined && <div className={css.errorNotice}>{error}</div>}
      <div className={css.approvalActions}><Button disabled={busy} onClick={() => { void act(onReject) }}>{t('sendApprovalReject')}</Button><Button variant="primary" disabled={busy} onClick={() => { void act(onApprove) }}>{t('sendApprovalApprove')}</Button></div>
    </section>
  </div>
}

function SetupDialog({ t, onClose }: { t: AampBodyProps['t']; onClose: () => void }): ReactNode {
  return <div className={css.setupOverlay} role="presentation">
    <section className={css.setupDialog} role="dialog" aria-modal="true" aria-labelledby="ami-aamp-setup-title">
      <div className={css.setupHeader}><div className={css.brandMark}><IconChecklistOutlineRegular size={20} /></div><div><div className={css.pageTitle} id="ami-aamp-setup-title">{t('setupTitle')}</div><div className={css.setupText}>{t('setupDescription')}</div></div></div>
      <div className={css.setupText}>{t('setupSteps')}</div>
      <div className={css.setupActions}><Button onClick={onClose}>{t('close')}</Button></div>
    </section>
  </div>
}

interface AampSettingsView {
  email: string
  mailProvider: 'auto' | 'gmail' | 'qq' | 'wecom' | 'generic'
  mailAuthMode: 'auto' | 'password' | 'oauth2'
  mailReceiveProtocol: 'auto' | 'jmap' | 'imap'
  baseUrl: string
  smtpHost: string
  smtpPort?: number
  imapHost: string
  imapPort: number
  imapSecure: boolean
  imapMailbox: string
  workspacePath: string
  sendApprovalMode: 'none' | 'all'
  agentInitiativeLevel: 1 | 2 | 3
  inboundPermissionMode: 'full' | 'workspace' | 'approval'
  defaultReply: string
  passwordConfigured: boolean
  passwordWritable: boolean
  oauthAuthorized: boolean
}

function SettingsPanel({ t, onClose, onSaved }: { t: AampBodyProps['t']; onClose: () => void; onSaved: () => Promise<void> }): ReactNode {
  const [settings, setSettings] = useState<AampSettingsView>()
  const [email, setEmail] = useState('')
  const [approvalMode, setApprovalMode] = useState<AampSettingsView['sendApprovalMode']>('none')
  const [initiativeLevel, setInitiativeLevel] = useState<AampSettingsView['agentInitiativeLevel']>(2)
  const [inboundPermissionMode, setInboundPermissionMode] = useState<AampSettingsView['inboundPermissionMode']>('workspace')
  const [defaultReply, setDefaultReply] = useState('')
  const [mailProvider, setMailProvider] = useState<AampSettingsView['mailProvider']>('auto')
  const [mailReceiveProtocol, setMailReceiveProtocol] = useState<AampSettingsView['mailReceiveProtocol']>('auto')
  const [password, setPassword] = useState('')
  const [workspacePath, setWorkspacePath] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState('')
  const [imapHost, setImapHost] = useState('')
  const [imapPort, setImapPort] = useState('993')
  const [imapSecure, setImapSecure] = useState(true)
  const [busy, setBusy] = useState(false)
  const [verification, setVerification] = useState<'idle' | 'running' | 'passed'>('idle')
  const [error, setError] = useState<string>()
  const approvalUpdate = useRef(Promise.resolve())
  const oauthAvailable = mailProvider === 'gmail' || (mailProvider === 'auto' && /@(gmail\.com|googlemail\.com)$/i.test(email.trim()))
  useEffect(() => {
    let active = true
    void api<AampSettingsView>('/api/ami/aamp/settings', { cache: 'no-store' }).then(next => {
      if (!active) return
      setSettings(next)
      setEmail(next.email)
      setApprovalMode(next.sendApprovalMode)
      setInitiativeLevel(next.agentInitiativeLevel)
      setInboundPermissionMode(next.inboundPermissionMode)
      setDefaultReply(next.defaultReply ?? '')
      setMailProvider(next.mailProvider)
      setMailReceiveProtocol(next.mailReceiveProtocol)
      setWorkspacePath(next.workspacePath)
      setBaseUrl(next.baseUrl)
      setSmtpHost(next.smtpHost)
      setSmtpPort(next.smtpPort === undefined ? '' : String(next.smtpPort))
      setImapHost(next.imapHost)
      setImapPort(String(next.imapPort))
      setImapSecure(next.imapSecure)
    }).catch(caught => { if (active) setError(caught instanceof Error ? caught.message : String(caught)) })
    return () => { active = false }
  }, [])
  const persist = async (validate: boolean, approvalModeOverride = approvalMode, inboundPermissionModeOverride = inboundPermissionMode, initiativeLevelOverride = initiativeLevel, defaultReplyOverride = defaultReply): Promise<AampSettingsView> => {
    const result = await api<AampSettingsView>('/api/ami/aamp/settings', {
      method: 'PUT',
      body: JSON.stringify({
        email,
        ...(password ? { password } : {}),
        mailProvider,
        mailAuthMode: settings?.mailAuthMode ?? 'auto',
        mailReceiveProtocol,
        baseUrl,
        smtpHost,
        smtpPort: smtpPort.trim() ? Number(smtpPort) : null,
        imapHost,
        imapPort: Number(imapPort),
        imapSecure,
        workspacePath,
        sendApprovalMode: approvalModeOverride,
        agentInitiativeLevel: initiativeLevelOverride,
        inboundPermissionMode: inboundPermissionModeOverride,
        defaultReply: defaultReplyOverride,
        ...(validate ? { validate: true } : {}),
      }),
    })
    setSettings(result)
    setPassword('')
    return result
  }
  const submit = async (): Promise<void> => {
    setBusy(true); setError(undefined)
    try {
      await persist(true)
      await onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  const verifyMailbox = async (): Promise<void> => {
    setBusy(true); setVerification('running'); setError(undefined)
    try {
      await persist(true)
      await api('/api/ami/aamp/account/validate-current', { method: 'POST' })
      await onSaved()
      setVerification('passed')
    } catch (caught) {
      setVerification('idle')
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  const changeApprovalMode = async (mode: 'none' | 'all'): Promise<void> => {
    const previousMode = approvalMode
    setApprovalMode(mode)
    const update = approvalUpdate.current.catch(() => {}).then(async () => {
      await persist(false, mode)
      await onSaved()
    })
    approvalUpdate.current = update
    try { await update } catch (caught) {
      setApprovalMode(previousMode)
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }
  const changeInboundPermissionMode = async (mode: AampSettingsView['inboundPermissionMode']): Promise<void> => {
    const previousMode = inboundPermissionMode
    setInboundPermissionMode(mode)
    try {
      await persist(false, approvalMode, mode)
      await onSaved()
    } catch (caught) {
      setInboundPermissionMode(previousMode)
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }
  const changeInitiativeLevel = async (level: AampSettingsView['agentInitiativeLevel']): Promise<void> => {
    const previousLevel = initiativeLevel
    setInitiativeLevel(level)
    try {
      await persist(false, approvalMode, inboundPermissionMode, level)
      await onSaved()
    } catch (caught) {
      setInitiativeLevel(previousLevel)
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }
  const authorizeOAuth = async (): Promise<void> => {
    setBusy(true); setError(undefined)
    try {
      await persist(false)
      const redirectUri = new URL('/api/ami/aamp/oauth/callback', window.location.origin).toString()
      const response = await api<{ url: string }>('/api/ami/aamp/oauth/start', { method: 'POST', body: JSON.stringify({ redirectUri }) })
      const oauthWindow = window.open(response.url, 'ami-aamp-oauth')
      if (oauthWindow === null) window.location.assign(response.url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  return <div className={css.settingsPanel}>
    <div className={css.settingsHeader}><div><div className={css.pageTitle}>{t('settings')}</div></div><Button size="sm" onClick={onClose}>{t('close')}</Button></div>
    <div className={css.settingsGrid}>
      <label className={css.label}>{t('inboundPermissionMode')}<select className={css.input} value={inboundPermissionMode} onChange={event => { void changeInboundPermissionMode(event.target.value as AampSettingsView['inboundPermissionMode']) }}><option value="full">{t('inboundPermissionFull')}</option><option value="workspace">{t('inboundPermissionWorkspace')}</option><option value="approval">{t('inboundPermissionApproval')}</option></select></label>
      <label className={css.label}>{t('sendApprovalMode')}<select className={css.input} value={approvalMode} onChange={event => { void changeApprovalMode(event.target.value as 'none' | 'all') }}><option value="none">{t('sendApprovalNone')}</option><option value="all">{t('sendApprovalAll')}</option></select></label>
      <label className={`${css.label} ${css.settingsFieldWide}`}>{t('agentInitiative')}<span className={css.rangeRow}><input className={css.input} type="range" min="1" max="3" step="1" value={initiativeLevel} onChange={event => { void changeInitiativeLevel(Number(event.target.value) as AampSettingsView['agentInitiativeLevel']) }} /><strong>{initiativeLevel}</strong></span></label>
      <label className={`${css.label} ${css.settingsFieldWide}`}>{t('defaultReply')}<textarea className={css.textarea} value={defaultReply} placeholder={t('defaultReplyPlaceholder')} onChange={event => { setDefaultReply(event.target.value) }} /></label>
      <label className={css.label}>{t('email')}<input className={css.input} value={email} onChange={event => { setEmail(event.target.value) }} /></label>
      <label className={css.label}>{t('mailProvider')}<select className={css.input} value={mailProvider} onChange={event => { setMailProvider(event.target.value as typeof mailProvider) }}><option value="auto">{t('mailProviderAuto')}</option><option value="gmail">{t('mailProviderGmail')}</option><option value="qq">{t('mailProviderQq')}</option><option value="wecom">{t('mailProviderWecom')}</option><option value="generic">{t('mailProviderGeneric')}</option></select></label>
      <label className={css.label}>{t('mailReceiveProtocol')}<select className={css.input} value={mailReceiveProtocol} onChange={event => { setMailReceiveProtocol(event.target.value as typeof mailReceiveProtocol) }}><option value="auto">{t('mailReceiveAuto')}</option><option value="jmap">{t('mailReceiveJmap')}</option><option value="imap">{t('mailReceiveImap')}</option></select></label>
      <label className={css.label}>{t('password')}<input className={css.input} type="password" value={password} onChange={event => { setPassword(event.target.value) }} /></label>
      <label className={css.label}>{t('workspacePath')}<input className={css.input} value={workspacePath} placeholder={t('workspacePlaceholder')} onChange={event => { setWorkspacePath(event.target.value) }} /></label>
    </div>
    <details className={css.settingsAdvanced}>
      <summary>{t('advanced')}</summary>
      <div className={css.settingsGrid}>
        <label className={css.label}>{t('baseUrl')}<input className={css.input} value={baseUrl} onChange={event => { setBaseUrl(event.target.value) }} /></label>
        <label className={css.label}>{t('smtpHost')}<input className={css.input} value={smtpHost} onChange={event => { setSmtpHost(event.target.value) }} /></label>
        <label className={css.label}>{t('smtpPort')}<input className={css.input} inputMode="numeric" placeholder={t('smtpPortAuto')} value={smtpPort} onChange={event => { setSmtpPort(event.target.value) }} /></label>
        <label className={css.label}>{t('imapHost')}<input className={css.input} value={imapHost} onChange={event => { setImapHost(event.target.value) }} /></label>
        <label className={css.label}>{t('imapPort')}<input className={css.input} inputMode="numeric" value={imapPort} onChange={event => { setImapPort(event.target.value) }} /></label>
        <label className={css.label}>{t('imapSecure')}<select className={css.input} value={imapSecure ? 'true' : 'false'} onChange={event => { setImapSecure(event.target.value === 'true') }}><option value="true">{t('enabled')}</option><option value="false">{t('disabled')}</option></select></label>
      </div>
    </details>
    {error !== undefined && <div className={css.errorNotice}>{error}</div>}
    {verification === 'passed' && <div className={css.notice}>{t('mailboxVerified')}</div>}
    <div className={css.settingsActions}>{oauthAvailable && <Button type="button" disabled={busy || !email.trim()} onClick={() => { void authorizeOAuth() }}>{settings?.oauthAuthorized ? t('oauthReauthorize') : t('oauthAuthorize')}</Button>}<Button variant="primary" disabled={busy || !email.trim() || (!password && !settings?.passwordConfigured && !settings?.oauthAuthorized)} onClick={() => { void submit() }}>{busy ? t('saving') : t('save')}</Button><Button type="button" disabled={busy || !email.trim()} onClick={() => { void verifyMailbox() }}>{verification === 'running' ? t('verifyingMailbox') : t('verifyMailbox')}</Button><Button disabled={busy} onClick={() => { void api('/api/ami/aamp/account/logout', { method: 'POST' }).then(onSaved).then(onClose).catch(caught => { setError(caught instanceof Error ? caught.message : String(caught)) }) }}>{t('logout')}</Button></div>
  </div>
}

function ScheduledTasksPanel({ t, tasks, openSession, onClose, onRefresh }: { t: AampBodyProps['t']; tasks: ScheduledTaskView[]; openSession?: ((sessionId: string) => void) | undefined; onClose: () => void; onRefresh: () => Promise<void> }): ReactNode {
  const [draft, setDraft] = useState<ScheduledTaskDraft>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const startNew = (): void => {
    setError(undefined)
    setDraft({ title: '', time: '18:00', intervalDays: '1', prompt: '', enabled: true })
  }
  const editTask = (task: ScheduledTaskView): void => {
    setError(undefined)
    setDraft({ taskId: task.taskId, title: task.title, time: task.time, intervalDays: String(task.intervalDays), prompt: task.prompt, enabled: task.enabled })
  }
  const save = async (): Promise<void> => {
    if (draft === undefined) {
      setError(t('scheduledTaskRequired'))
      return
    }
    const title = draft.title.trim()
    const prompt = draft.prompt.trim()
    const time = draft.time.trim()
    const intervalDays = Number(draft.intervalDays.trim())
    if (!prompt || !time || !Number.isSafeInteger(intervalDays) || intervalDays < 1) {
      setError(t('scheduledTaskRequired'))
      return
    }
    setBusy(true); setError(undefined)
    try {
      const path = draft.taskId === undefined
        ? '/api/ami/aamp/scheduled-tasks'
        : `/api/ami/aamp/scheduled-tasks/${encodeURIComponent(draft.taskId)}`
      const response = await api<{ task: ScheduledTaskView }>(path, {
        method: draft.taskId === undefined ? 'POST' : 'PUT',
        body: JSON.stringify({ title, prompt, time, intervalDays, enabled: draft.enabled }),
      })
      await onRefresh()
      setDraft(undefined)
      void response
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  const toggle = async (task: ScheduledTaskView): Promise<void> => {
    setBusy(true); setError(undefined)
    try {
      await api(`/api/ami/aamp/scheduled-tasks/${encodeURIComponent(task.taskId)}`, { method: 'PUT', body: JSON.stringify({ enabled: !task.enabled }) })
      await onRefresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  const remove = async (task: ScheduledTaskView): Promise<void> => {
    if (!globalThis.confirm(t('scheduledTaskDeleteConfirm'))) return
    setBusy(true); setError(undefined)
    try {
      await api(`/api/ami/aamp/scheduled-tasks/${encodeURIComponent(task.taskId)}`, { method: 'DELETE' })
      if (draft?.taskId === task.taskId) setDraft(undefined)
      await onRefresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally { setBusy(false) }
  }
  return <div className={css.schedulePanel}>
    <div className={css.settingsHeader}><div><div className={css.pageTitle}>{t('scheduledTasks')}</div></div><div className={css.scheduleHeaderActions}><Button size="sm" onClick={startNew}>{t('scheduledTaskNew')}</Button><Button size="sm" onClick={onClose}>{t('close')}</Button></div></div>
    {error !== undefined && <div className={css.errorNotice}>{error}</div>}
    <div className={css.scheduleList}>
      {tasks.length === 0 ? <div className={css.empty}>{t('scheduledTaskEmpty')}</div> : tasks.map(task => <article className={css.scheduleCard} key={task.taskId}>
        <div className={css.scheduleCardHeader}><div><div className={css.scheduleCardTitle}>{task.title}</div><div className={css.subtle}>{task.time} · {task.intervalDays} {t('scheduledTaskDays')}</div></div><Tag tone={task.enabled && task.scheduleStatus === 'active' ? 'success' : 'neutral'}>{task.enabled ? task.scheduleStatus === 'active' ? t('scheduledTaskEnabled') : t('scheduledTaskScheduleUnavailable') : t('scheduledTaskDisabled')}</Tag></div>
        <div className={css.scheduleCardMeta}>{task.lastRunAt ? `${t('scheduledTaskLastRun')} ${formatTimestamp(task.lastRunAt)}` : t('scheduledTaskNeverRun')}{task.nextRunAt ? ` · ${t('scheduledTaskNextRun')} ${formatTimestamp(task.nextRunAt)}` : ''}{task.lastStatus === 'failed' && task.lastError ? ` · ${task.lastError}` : ''}</div>
        <div className={css.scheduleCardActions}><Button size="sm" onClick={() => { editTask(task) }}>{t('edit')}</Button><Button size="sm" disabled={busy} onClick={() => { void toggle(task) }}>{task.enabled ? t('disable') : t('enable')}</Button>{task.sessionId !== undefined && openSession !== undefined && <Button size="sm" onClick={() => { openSession(task.sessionId as string) }}>{t('openSession')}</Button>}<Button size="sm" disabled={busy} onClick={() => { void remove(task) }}>{t('delete')}</Button></div>
      </article>)}
    </div>
    {draft !== undefined && <div className={css.scheduleEditor}>
      <div className={css.scheduleEditorTitle}>{draft.taskId === undefined ? t('scheduledTaskNew') : t('scheduledTaskEdit')}</div>
      <div className={css.settingsGrid}>
        <label className={css.label}>{t('scheduledTaskName')}<input className={css.input} value={draft.title} onChange={event => { setDraft(current => current === undefined ? current : { ...current, title: event.target.value }) }} /></label>
        <label className={css.label}>{t('scheduledTaskTime')}<input className={css.input} type="time" value={draft.time} onChange={event => { setDraft(current => current === undefined ? current : { ...current, time: event.target.value }) }} /></label>
        <label className={css.label}>{t('scheduledTaskInterval')}<input className={css.input} type="number" min="1" max="3650" value={draft.intervalDays} onChange={event => { setDraft(current => current === undefined ? current : { ...current, intervalDays: event.target.value }) }} /></label>
      </div>
      <label className={css.label}>{t('scheduledTaskPrompt')}<textarea className={css.textarea} value={draft.prompt} onChange={event => { setDraft(current => current === undefined ? current : { ...current, prompt: event.target.value }) }} /></label>
      <label className={css.scheduleEnabled}><input type="checkbox" checked={draft.enabled} onChange={event => { setDraft(current => current === undefined ? current : { ...current, enabled: event.target.checked }) }} />{t('scheduledTaskEnabled')}</label>
      <div className={css.formActions}><Button disabled={busy} onClick={() => { setDraft(undefined) }}>{t('cancel')}</Button><Button variant="primary" disabled={busy} onClick={() => { void save() }}>{busy ? t('saving') : t('scheduledTaskSave')}</Button></div>
    </div>}
  </div>
}

function matchesFilter(channel: AampChannelView, filter: TaskFilter): boolean {
  if (filter === 'open') return channel.status === 'pending' || channel.status === 'delivered' || channel.status === 'help_needed'
  if (filter === 'completed') return channel.status === 'completed'
  return true
}

function Workbench({ channels, tasks, t, onOpenChannel }: { channels: AampChannelView[]; tasks: AampTaskView[]; t: AampBodyProps['t']; onOpenChannel: (channel: AampChannelView) => void }): ReactNode {
  const openChannels = channels.filter(channel => matchesFilter(channel, 'open'))
  const completedChannels = channels.filter(channel => channel.status === 'completed')
  const latest = [...channels].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt)).slice(0, 6)
  const projectLines = [...channels].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))
  return <section className={css.workbench} aria-label={t('workbench')}>
    <div className={css.workbenchHeader}><div><div className={css.pageTitle}>{t('workbench')}</div><div className={css.subtle}>{t('workbenchDescription')}</div></div><div className={css.workbenchUpdated}>{t('workbenchTotal')} · {tasks.length}</div></div>
    <div className={css.metricGrid}>
      <div className={css.metricCard}><span className={css.metricLabel}>{t('workbenchOpen')}</span><strong>{openChannels.length}</strong><span className={css.metricHint}>{t('workbenchOpenHint')}</span></div>
      <div className={css.metricCard}><span className={css.metricLabel}>{t('workbenchProjects')}</span><strong>{channels.length}</strong><span className={css.metricHint}>{t('workbenchProjectsHint')}</span></div>
      <div className={css.metricCard}><span className={css.metricLabel}>{t('workbenchCompleted')}</span><strong>{completedChannels.length}</strong><span className={css.metricHint}>{t('workbenchCompletedHint')}</span></div>
    </div>
    <div className={css.workbenchGrid}>
      <div className={css.workbenchPanel}><div className={css.panelTitle}>{t('projectLines')}</div>{projectLines.length === 0 ? <div className={css.empty}>{t('empty')}</div> : <div className={css.projectList}>{projectLines.map(channel => <button className={css.projectLine} type="button" key={channel.channelId} onClick={() => { onOpenChannel(channel) }}><span className={`${css.projectStatus} ${css[`projectStatus_${channel.status}`]}`} /><span className={css.projectCopy}><strong>{channel.title}</strong><span>{channel.peer} · {channel.tasks.length} {t('tasksInChannel')}</span></span><Tag tone={statusTone(channel.status)}>{statusLabel(channel.status, t)}</Tag></button>)}</div>}</div>
      <div className={css.workbenchPanel}><div className={css.panelTitle}>{t('recentActivity')}</div>{latest.length === 0 ? <div className={css.empty}>{t('empty')}</div> : <div className={css.activityList}>{latest.map(channel => <button className={css.activityItem} type="button" key={channel.channelId} onClick={() => { onOpenChannel(channel) }}><span className={css.activityDate}>{formatTimestamp(channel.lastMessageAt)}</span><span className={css.activityTitle}>{channel.title}</span><span className={css.activityPeer}>{channel.peer}</span></button>)}</div>}</div>
    </div>
  </section>
}

function Navigation({ folder, filter, channels, t, onFolder, onFilter }: { folder: MailboxFolder; filter: TaskFilter; channels: AampChannelView[]; t: AampBodyProps['t']; onFolder: (next: MailboxFolder) => void; onFilter: (next: TaskFilter) => void }): ReactNode {
  const count = (target: MailboxFolder): number => channels.filter(channel => channel.folders.includes(target)).length
  const folderOptions: Array<[MailboxFolder, string]> = [['inbox', t('inbox')], ['outbox', t('outbox')]]
  const statusOptions: Array<[TaskFilter, string, ReactNode]> = [
    ['all', t('all'), <IconChecklistOutlineRegular size={16} key="all" />],
    ['open', t('open'), <IconClockOutlineRegular size={16} key="open" />],
    ['completed', t('completedTasks'), <IconCheckCircleOutlineRegular size={16} key="completed" />],
  ]
  return <nav className={css.navigation} aria-label={t('mailbox')} data-ami-region="mailbox-navigation">
    <div className={css.navigationGroup}><div className={css.navigationTitle}>{t('mailbox')}</div>{folderOptions.map(([value, label]) => <button className={`${css.folderItem} ${folder === value ? css.folderItemActive : ''}`} type="button" aria-pressed={folder === value} key={value} onClick={() => { onFolder(value) }}><span>{label}</span><span className={css.navCount}>{count(value)}</span></button>)}</div>
    <div className={css.navigationGroup}><div className={css.navigationTitle}>{t('statusFilter')}</div>{statusOptions.map(([value, label, icon]) => <button className={`${css.statusItem} ${filter === value ? css.statusItemActive : ''}`} type="button" aria-pressed={filter === value} key={value} onClick={() => { onFilter(value) }}><span>{icon}{label}</span></button>)}</div>
  </nav>
}

function ContactsPanel({ t, workspaces }: { t: AampBodyProps['t']; workspaces: WorkspaceView[] }): ReactNode {
  const [contacts, setContacts] = useState<ContactView[]>([])
  const [groups, setGroups] = useState<GroupView[]>([])
  const [invites, setInvites] = useState<GroupInviteView[]>([])
  const [profiles, setProfiles] = useState<Record<string, GroupProfileView>>({})
  const [profileDrafts, setProfileDrafts] = useState<Record<string, string>>({})
  const [profileLoading, setProfileLoading] = useState<Set<string>>(new Set())
  const [profileSaving, setProfileSaving] = useState<Set<string>>(new Set())
  const [workspaceDrafts, setWorkspaceDrafts] = useState<Record<string, string>>({})
  const [contactEmail, setContactEmail] = useState('')
  const [contactPermission, setContactPermission] = useState<ContactPermission>('receive')
  const [groupName, setGroupName] = useState('')
  const [inviteEmails, setInviteEmails] = useState<Record<string, string>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [accepting, setAccepting] = useState<string>()
  const inFlight = useRef<symbol | undefined>(undefined)
  const load = async (background = false): Promise<void> => {
    if (background && (inFlight.current || document.hidden)) return
    const request = Symbol()
    inFlight.current = request
    try {
      const [contactResult, groupResult] = await Promise.all([
        api<ContactsResponse>('/api/ami/aamp/contacts', { cache: 'no-store' }).catch(async () => {
          const legacy = await api<{ senders: string[] }>('/api/ami/aamp/allowlist', { cache: 'no-store' })
          return { contacts: legacy.senders.map(email => ({ email, permission: 'execute' as const, createdAt: '', updatedAt: '' })) }
        }),
        api<GroupsResponse>('/api/ami/aamp/groups', { cache: 'no-store' }),
      ])
      if (inFlight.current !== request) return
      setContacts(contactResult.contacts)
      setGroups(groupResult.groups)
      setInvites(groupResult.invites)
      if (!background) setError(undefined)
    } catch (caught) {
      if (!background) setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      if (inFlight.current === request) inFlight.current = undefined
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    if (busy) return
    const refresh = () => { void load(true) }
    const timer = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [busy])
  const mutate = async (action: () => Promise<unknown>): Promise<void> => {
    setBusy(true); setError(undefined)
    try { await action(); await load() } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) } finally { setBusy(false) }
  }
  const loadProfile = async (groupId: string): Promise<void> => {
    setProfileLoading(current => new Set(current).add(groupId))
    try {
      const result = await api<{ profile: GroupProfileView }>(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/profile`, { cache: 'no-store' })
      setProfiles(current => ({ ...current, [groupId]: result.profile }))
      setProfileDrafts(current => ({ ...current, [groupId]: result.profile.content }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setProfileLoading(current => {
        const next = new Set(current)
        next.delete(groupId)
        return next
      })
    }
  }
  const saveProfile = async (groupId: string): Promise<void> => {
    setProfileSaving(current => new Set(current).add(groupId))
    setError(undefined)
    try {
      const result = await api<{ profile: GroupProfileView }>(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/profile`, {
        method: 'PUT',
        body: JSON.stringify({ content: profileDrafts[groupId] ?? '' }),
      })
      setProfiles(current => ({ ...current, [groupId]: result.profile }))
      setProfileDrafts(current => ({ ...current, [groupId]: result.profile.content }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setProfileSaving(current => {
        const next = new Set(current)
        next.delete(groupId)
        return next
      })
    }
  }
  const saveGroupWorkspace = async (groupId: string, path: string): Promise<void> => {
    await mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/workspace`, {
      method: 'PUT',
      body: JSON.stringify({ path }),
    }))
  }
  const addContact = async (): Promise<void> => {
    if (!contactEmail.trim()) return
    await mutate(() => api('/api/ami/aamp/contacts', { method: 'POST', body: JSON.stringify({ email: contactEmail.trim(), permission: contactPermission }) }))
    setContactEmail('')
  }
  const createGroup = async (): Promise<void> => {
    if (!groupName.trim()) return
    await mutate(() => api('/api/ami/aamp/groups', { method: 'POST', body: JSON.stringify({ name: groupName.trim() }) }))
    setGroupName('')
  }
  const runGroupAction = async (path: string, init?: RequestInit): Promise<void> => { await mutate(() => api(path, { method: 'POST', ...init })) }
  const pending = invites.filter(invite => invite.status === 'pending')
  const accepted = groups.filter(group => group.state === 'pending')
  const visibleGroups = groups.filter(group => group.state === 'active')
  const toggleGroup = (groupId: string): void => {
    setExpanded(current => {
      const next = new Set(current)
      if (next.has(groupId)) next.delete(groupId)
      else {
        next.add(groupId)
        void loadProfile(groupId)
      }
      return next
    })
  }
  return <section className={css.contactsPage} aria-label={t('contacts')}>
    <div className={css.composeHeader}><div><div className={css.pageTitle}>{t('contacts')}</div></div><Button size="sm" onClick={() => { void load() }}>{t('refresh')}</Button></div>
    {error !== undefined && <div className={css.errorNotice}>{error}</div>}
    <section className={css.contactsSection} aria-label={t('groupInvites')}>
      <div className={css.panelTitle}>{t('groupInvites')}</div>
      {!pending.length && !accepted.length && <div className={css.groupMeta}>{t('groupInvitesEmpty')}</div>}
      {pending.map(invite => {
        const path = `/api/ami/aamp/group-invites/${encodeURIComponent(invite.invitationId)}`
        const sending = accepting === invite.invitationId
        return <article className={css.inviteCard} key={invite.invitationId}>
          <div className={css.groupCardHeader}><strong>{invite.name}</strong><Tag tone="warning">{sending ? t('groupAccepting') : t('groupInvitePending')}</Tag></div>
          <div className={css.groupMeta}>{t('groupOwner')}: {invite.groupOwnerEmail}</div>
          <div className={css.groupActions}>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => {
              setAccepting(invite.invitationId)
              void runGroupAction(`${path}/accept`).finally(() => setAccepting(undefined))
            }}>{t('groupAccept')}</Button>
            <Button size="sm" disabled={busy} onClick={() => { void runGroupAction(`${path}/decline`) }}>{t('groupDecline')}</Button>
          </div>
        </article>
      })}
      {accepted.map(group => <article className={css.inviteCard} key={group.groupId}>
        <div className={css.groupCardHeader}><strong>{group.name}</strong><Tag tone="neutral">{t('groupAccepted')}</Tag></div>
        <div className={css.groupMeta}>{t('groupOwner')}: {group.groupOwnerEmail}</div>
      </article>)}
    </section>
    <section className={css.contactsSection}>
      <div className={css.panelTitle}>{t('contactsList')}</div>
      <div className={css.contactAdd}><input className={css.input} value={contactEmail} placeholder={t('contactPlaceholder')} onChange={event => { setContactEmail(event.target.value) }} /><select className={css.input} value={contactPermission} onChange={event => { setContactPermission(event.target.value as ContactPermission) }}><option value="receive">{t('contactReceive')}</option><option value="execute">{t('contactExecute')}</option></select><Button size="sm" disabled={busy || !contactEmail.trim()} onClick={() => { void addContact() }}>{t('add')}</Button></div>
      {contacts.length === 0 ? <div className={css.empty}>{t('contactsEmpty')}</div> : <div className={css.contactList}>{contacts.map(contact => <div className={css.contactRow} key={contact.email}><span>{contact.email}</span><select className={css.permissionSelect} value={contact.permission} disabled={busy} onChange={event => { void mutate(() => api(`/api/ami/aamp/contacts/${encodeURIComponent(contact.email)}`, { method: 'PUT', body: JSON.stringify({ permission: event.target.value }) })) }}><option value="receive">{t('contactReceive')}</option><option value="execute">{t('contactExecute')}</option></select><Button size="sm" disabled={busy} onClick={() => { void mutate(() => api(`/api/ami/aamp/contacts/${encodeURIComponent(contact.email)}`, { method: 'DELETE' })) }}>{t('remove')}</Button></div>)}</div>}
    </section>
    <section className={css.contactsSection}>
      <div className={css.sectionHeader}><div className={css.panelTitle}>{t('groups')}</div><div className={css.contactAdd}><input className={css.input} value={groupName} placeholder={t('groupNamePlaceholder')} onChange={event => { setGroupName(event.target.value) }} /><Button size="sm" disabled={busy || !groupName.trim()} onClick={() => { void createGroup() }}>{t('createGroup')}</Button></div></div>
       {visibleGroups.length === 0 ? <div className={css.empty}>{t('groupsEmpty')}</div> : <div className={css.groupList}>{visibleGroups.map(group => { const open = expanded.has(group.groupId); const loadingProfile = profileLoading.has(group.groupId); const savingProfile = profileSaving.has(group.groupId); const workspaceValue = workspaceDrafts[group.groupId] ?? group.workspacePath ?? ''; return <article className={css.groupCard} key={group.groupId}><button className={css.groupToggle} type="button" onClick={() => { toggleGroup(group.groupId) }}><span><strong>{group.name}</strong><span className={css.groupMeta}>{t('groupOwner')}: {group.groupOwnerEmail}</span></span><Tag tone={group.state === 'active' ? 'success' : 'neutral'}>{group.localRole === 'owner' ? t('groupOwnerRole') : t('groupMemberRole')}</Tag></button>{open && <div className={css.groupExpanded}><div className={css.groupId}>{t('groupId')}: {group.groupId}</div><label className={css.label}><span>{t('groupWorkspace')}</span><select className={css.input} value={workspaceValue} disabled={busy} onChange={event => { setWorkspaceDrafts(current => ({ ...current, [group.groupId]: event.target.value })) }}><option value="">{t('groupWorkspaceDefault')}</option>{workspaces.map(workspace => <option value={workspace.path} key={workspace.id}>{workspace.title} · {workspace.path}</option>)}</select><input className={css.input} value={workspaceValue} placeholder={t('groupWorkspacePlaceholder')} disabled={busy} onChange={event => { setWorkspaceDrafts(current => ({ ...current, [group.groupId]: event.target.value })) }} /><div className={css.groupActions}><Button size="sm" variant="primary" disabled={busy} onClick={() => { void saveGroupWorkspace(group.groupId, workspaceValue) }}>{t('save')}</Button><Button size="sm" disabled={busy || !group.workspacePath} onClick={() => { setWorkspaceDrafts(current => ({ ...current, [group.groupId]: '' })); void saveGroupWorkspace(group.groupId, '') }}>{t('groupWorkspaceClear')}</Button></div></label><div className={css.memberList}>{group.members.filter(member => member.status === 'active').map(member => <div className={css.memberRow} key={member.email}><span>{member.email}</span><span>{member.role === 'owner' ? t('groupOwnerRole') : t('groupMemberRole')}</span><Tag tone={member.contactPermission === 'execute' ? 'success' : 'neutral'}>{member.contactPermission === 'execute' ? t('contactExecute') : t('contactReceive')}</Tag>{group.localRole === 'owner' && member.email !== group.groupOwnerEmail && <Button size="sm" disabled={busy} onClick={() => { void mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/members/${encodeURIComponent(member.email)}`, { method: 'DELETE' })) }}>{t('remove')}</Button>}</div>)}</div><div className={css.profileEditor}><label className={css.label}><span>{t('groupProfile')}</span><textarea className={css.textarea} value={profileDrafts[group.groupId] ?? ''} placeholder={loadingProfile ? t('groupProfileLoading') : t('groupProfilePlaceholder')} disabled={loadingProfile || savingProfile} onChange={event => { setProfileDrafts(current => ({ ...current, [group.groupId]: event.target.value })) }} /></label><div className={css.profileActions}><span className={css.groupMeta}>{profiles[group.groupId]?.updatedAt ? `${t('groupProfileUpdated')}: ${formatTimestamp(profiles[group.groupId].updatedAt)}` : ''}</span><Button size="sm" variant="primary" disabled={loadingProfile || savingProfile} onClick={() => { void saveProfile(group.groupId) }}>{savingProfile ? t('saving') : t('save')}</Button></div></div>{(group.localRole === 'owner' && group.state === 'active') && <div className={css.contactAdd}><input className={css.input} value={inviteEmails[group.groupId] ?? ''} placeholder={t('invitePlaceholder')} onChange={event => { setInviteEmails(current => ({ ...current, [group.groupId]: event.target.value })) }} /><Button size="sm" disabled={busy || !(inviteEmails[group.groupId] ?? '').trim()} onClick={() => { void mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/invites`, { method: 'POST', body: JSON.stringify({ email: inviteEmails[group.groupId] }) })).then(() => { setInviteEmails(current => ({ ...current, [group.groupId]: '' })) }) }}>{t('invite')}</Button><Button size="sm" disabled={busy} onClick={() => { void runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/sync`) }}>{t('groupSync')}</Button><Button size="sm" disabled={busy} onClick={() => { void runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/dissolve`) }}>{t('groupDissolve')}</Button></div>}{group.localRole === 'member' && <div className={css.groupActions}><Button size="sm" disabled={busy} onClick={() => { void runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/sync`) }}>{t('groupSync')}</Button>{group.state === 'active' && <Button size="sm" disabled={busy} onClick={() => { void runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/leave`) }}>{t('groupLeave')}</Button>}</div>}</div>}</article> })}</div>}
    </section>
  </section>
}

export function AampBody({ t, openSession }: AampBodyProps): ReactNode {
  const [status, setStatus] = useState<AampStatusView>()
  const [tasks, setTasks] = useState<AampTaskView[]>([])
  const [workspaces, setWorkspaces] = useState<WorkspaceView[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const [folder, setFolder] = useState<MailboxFolder>('inbox')
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [activePage, setActivePage] = useState<'workbench' | 'mailbox' | 'contacts'>('workbench')
  const [search, setSearch] = useState<Record<MailboxFolder, string>>({ inbox: '', outbox: '' })
  const [newTask, setNewTask] = useState<Partial<NewTaskState>>()
  const [showSettings, setShowSettings] = useState(false)
  const [showSetupPrompt, setShowSetupPrompt] = useState(false)
  const setupPromptShown = useRef(false)
  const [error, setError] = useState<string>()
  const [workspaceSwitching, setWorkspaceSwitching] = useState(false)
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTaskView[]>([])
  const [showScheduledTasks, setShowScheduledTasks] = useState(false)
  const [pendingApproval, setPendingApproval] = useState<SendApprovalRequest>()
  const loadPendingApprovals = async (): Promise<void> => {
    try {
      const response = await api<PendingSendResponse>('/api/ami/aamp/pending-sends', { cache: 'no-store' })
      setPendingApproval(current => current !== undefined && response.requests.some(request => request.requestId === current.requestId)
        ? current
        : response.requests[0])
    } catch {
      // The main panel already reports mailbox errors; approval polling is best effort.
    }
  }
  const load = async (): Promise<void> => {
    try {
      const updates = await Promise.allSettled([
        api<AampStatusView>('/api/ami/aamp/status').then(setStatus),
        api<TaskResponse>('/api/ami/aamp/tasks').then(result => setTasks(result.tasks)),
        api<WorkspaceResponse>('/api/ami/aamp/workspaces').then(result => setWorkspaces(result.workspaces)),
        api<ScheduledTaskResponse>('/api/ami/aamp/scheduled-tasks').then(result => setScheduledTasks(result.tasks)),
      ])
      const failure = updates.find(result => result.status === 'rejected')
      if (failure) throw failure.reason
      setError(undefined)
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
  }
  useEffect(() => {
    void load()
    void loadPendingApprovals()
    const timer = window.setInterval(() => { void loadPendingApprovals() }, 4000)
    return () => { window.clearInterval(timer) }
  }, [])
  useEffect(() => {
    if (setupPromptShown.current || status === undefined || status.email?.trim()) return
    setupPromptShown.current = true
    setShowSetupPrompt(true)
  }, [status])
  const channels = useMemo(() => buildChannels(tasks, folder), [folder, tasks])
  const visibleChannels = useMemo(() => channels.filter(channel => matchesFilter(channel, filter) && channelMatchesSearch(channel, folder, search[folder])), [channels, filter, folder, search])
  useEffect(() => {
    if (selectedId !== undefined && visibleChannels.some(channel => channel.channelId === selectedId)) return
    setSelectedId(visibleChannels[0]?.channelId)
  }, [selectedId, visibleChannels])
  const selected = useMemo(() => visibleChannels.find(channel => channel.channelId === selectedId), [selectedId, visibleChannels])
  const setDefaultWorkspace = async (path: string): Promise<void> => {
    const previousPath = status?.workspacePath
    const optimisticPath = path || undefined
    setWorkspaceSwitching(true)
    setStatus(current => {
      if (current === undefined) return current
      if (optimisticPath === undefined) {
        const next = { ...current }
        delete next.workspacePath
        return next
      }
      return { ...current, workspacePath: optimisticPath }
    })
    setWorkspaces(current => current.map(workspace => ({ ...workspace, current: workspace.path === optimisticPath })))
    try {
      const response = await api<WorkspaceResponse>('/api/ami/aamp/workspaces/default', { method: 'POST', body: JSON.stringify({ path }) })
      setWorkspaces(response.workspaces)
      const currentWorkspace = response.workspaces.find(workspace => workspace.current)
      setStatus(current => {
        if (current === undefined) return current
        const nextPath = currentWorkspace?.path ?? optimisticPath
        if (nextPath === undefined) {
          const next = { ...current }
          delete next.workspacePath
          return next
        }
        return { ...current, workspacePath: nextPath }
      })
      setError(undefined)
    } catch (caught) {
      setStatus(current => {
        if (current === undefined) return current
        if (previousPath === undefined) {
          const next = { ...current }
          delete next.workspacePath
          return next
        }
        return { ...current, workspacePath: previousPath }
      })
      setWorkspaces(current => current.map(workspace => ({ ...workspace, current: workspace.path === previousPath })))
      throw caught
    } finally {
      setWorkspaceSwitching(false)
    }
  }
  const setTaskWorkspace = async (taskId: string, path: string): Promise<void> => {
    const response = await api<WorkspaceResponse>(`/api/ami/aamp/tasks/${encodeURIComponent(taskId)}/workspace`, { method: 'POST', body: JSON.stringify({ path }) })
    setWorkspaces(response.workspaces)
    await load()
  }
  const startNewTask = (initial?: Partial<NewTaskState>): void => { setNewTask(initial ?? {}) }
  const approvePending = async (): Promise<void> => {
    if (pendingApproval === undefined) return
    await api(`/api/ami/aamp/pending-sends/${encodeURIComponent(pendingApproval.requestId)}/approve`, { method: 'POST' })
    setPendingApproval(undefined)
    await load()
  }
  const rejectPending = async (): Promise<void> => {
    if (pendingApproval === undefined) return
    await api(`/api/ami/aamp/pending-sends/${encodeURIComponent(pendingApproval.requestId)}/reject`, { method: 'POST' })
    setPendingApproval(undefined)
    await loadPendingApprovals()
  }
  return <div className={css.root}>
    <header className={css.topbar}>
      <div className={css.brand}><div className={css.brandMark}><IconChecklistOutlineRegular size={20} /></div><div className={css.brandCopy}><div className={css.brandTitleRow}><div className={css.brandName}>{t('type.label')}</div>{status !== undefined && <select className={css.workspaceHeaderSelect} aria-label={t('workspace')} disabled={workspaceSwitching} value={status.workspacePath ?? ''} onChange={event => { void setDefaultWorkspace(event.target.value).catch(caught => { setError(caught instanceof Error ? caught.message : String(caught)) }) }}><option value="">{t('workspaceDefault')}</option>{workspaces.map(workspace => <option value={workspace.path} key={workspace.id}>{workspace.title}</option>)}</select>}</div>{status !== undefined && <div className={css.brandAddress}>{status.email}</div>}{status?.mailCapabilities ? <div className={css.brandGroup}>{t('mailCapabilities')}：{t('mailAuthentication')} {capabilityLabel(status.mailCapabilities.authentication, t)} · {t('mailSending')} {capabilityLabel(status.mailCapabilities.sending, t)} · {t('mailReceiving')} {capabilityLabel(status.mailCapabilities.receiving, t)} · {t('mailAamp')} {capabilityLabel(status.mailCapabilities.aamp, t)}</div> : null}</div></div>
      <div className={css.topbarActions}>{status !== undefined && <span className={`${css.connection} ${css[`connection_${status.connectionState}`]}`}><span className={css.connectionDot} />{statusLabel(status.connectionState, t)}</span>}<button className={css.settingsButton} type="button" aria-label={t('settings')} title={t('settings')} onClick={() => { setShowSettings(true); setShowSetupPrompt(false); setShowScheduledTasks(false) }}>⚙</button><div className={css.taskActions}><Button variant="primary" onClick={() => { setShowScheduledTasks(true); setShowSettings(false); setNewTask(undefined) }}>{t('scheduledTasks')}</Button><Button variant="primary" icon={<IconPlusOutlineRegular size={16} />} onClick={() => { startNewTask(); setShowScheduledTasks(false) }}>{t('newTask')}</Button></div></div>
    </header>
    {error !== undefined && <div role="alert" className={css.notice}>{t('loadFailed')}: {error}</div>}
    {status?.lastError !== undefined && <div className={css.notice}>{status.lastError}</div>}
    {showSettings ? <SettingsPanel t={t} onClose={() => { setShowSettings(false) }} onSaved={load} /> : showScheduledTasks ? <ScheduledTasksPanel t={t} tasks={scheduledTasks} openSession={openSession} onClose={() => { setShowScheduledTasks(false) }} onRefresh={load} /> : newTask !== undefined ? <NewTask t={t} initial={newTask} workspaces={workspaces} onCancel={() => { setNewTask(undefined) }} onSent={() => { setNewTask(undefined); void load() }} onPending={request => { setNewTask(undefined); setPendingApproval(request) }} /> : (
      <div className={css.mailbox}>
        <div className={css.workbenchTabs}>
          <button className={`${css.workbenchTab} ${activePage === 'workbench' ? css.workbenchTabActive : ''}`} type="button" onClick={() => { setActivePage('workbench') }}>{t('workbench')}</button>
          <button className={`${css.workbenchTab} ${activePage === 'mailbox' ? css.workbenchTabActive : ''}`} type="button" onClick={() => { setActivePage('mailbox') }}>{t('mailbox')}</button>
          <button className={`${css.workbenchTab} ${activePage === 'contacts' ? css.workbenchTabActive : ''}`} type="button" onClick={() => { setActivePage('contacts') }}>{t('contacts')}</button>
        </div>
        {activePage === 'workbench' ? <Workbench channels={buildWorkbenchChannels(tasks)} tasks={tasks} t={t} onOpenChannel={channel => { setActivePage('mailbox'); setFolder(channel.folders.includes('inbox') ? 'inbox' : 'outbox'); setSelectedId(channel.channelId) }} /> : activePage === 'contacts' ? <ContactsPanel t={t} workspaces={workspaces} /> : <>
          <Navigation folder={folder} filter={filter} channels={channels} t={t} onFolder={next => { setActivePage('mailbox'); setFolder(next) }} onFilter={setFilter} />
      <main className={css.mailboxMain}>
        <div className={css.mailboxToolbar}><div><div className={css.pageTitle}>{folder === 'inbox' ? t('inbox') : t('outbox')}</div><div className={css.subtle}>{visibleChannels.length} · {filter === 'open' ? t('open') : filter === 'completed' ? t('completedTasks') : t('all')}</div></div><div className={css.toolbarActions}><input className={css.searchInput} value={search[folder]} placeholder={t('searchPlaceholder')} aria-label={t('searchPlaceholder')} onChange={event => { setSearch(current => ({ ...current, [folder]: event.target.value })) }} /><Button size="sm" icon={<IconRefreshOutlineRegular size={16} />} aria-label={t('refresh')} onClick={() => { void load() }}>{t('refresh')}</Button></div></div>
        <div className={css.content} data-ami-region="mailbox-content">
          <div className={css.list} data-ami-region="task-list">{visibleChannels.length === 0 ? <div className={css.empty}>{t('empty')}</div> : visibleChannels.map(channel => { const folderMessages = channel.tasks.flatMap(task => folder === 'inbox' ? task.messages : taskMessages(task, 'outbox')).filter(hasMessageText); const latest = [...folderMessages].sort((left, right) => compareTimestampDescending(left.timestamp, right.timestamp))[0]; return <button className={`${css.task} ${channel.channelId === selectedId ? css.taskSelected : ''}`} type="button" key={channel.channelId} onClick={() => { setSelectedId(channel.channelId) }}><div className={css.taskHeader}><div className={css.taskIdentity}><span className={css.avatar}>{peerInitial(channel.peer)}</span><span className={css.taskPeer}>{channel.peer}</span></div><span className={css.taskDate}>{formatTimestamp(latest?.timestamp ?? channel.lastMessageAt)}</span></div><div className={css.taskSubject}><span>{channel.title}</span><Tag tone={statusTone(channel.status)}>{statusLabel(channel.status, t)}</Tag></div><span className={css.taskPreview}>{folder === 'inbox' ? t('from') : t('to')} · {messagePreview(latest ? messageText(latest) : '')}</span></button> })}</div>
          {selected === undefined ? <div className={css.emptyDetail} data-ami-region="task-detail">{t('selectTask')}</div> : <div data-ami-region="task-detail"><ChannelDetail channel={selected} folder={folder} status={status} workspaces={workspaces} t={t} onRefresh={load} onWorkspaceChange={setTaskWorkspace} onPending={request => { setPendingApproval(request) }} openSession={openSession} /></div>}
        </div>
          </main>
        </>}
      </div>
    )}
    {pendingApproval !== undefined && <SendApprovalDialog t={t} request={pendingApproval} onApprove={approvePending} onReject={rejectPending} />}
    {showSetupPrompt && <SetupDialog t={t} onClose={() => { setShowSetupPrompt(false) }} />}
  </div>
}
