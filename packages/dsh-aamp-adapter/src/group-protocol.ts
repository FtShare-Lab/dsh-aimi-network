import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { randomUUID } from 'node:crypto'
import type { GroupMemberRecord } from './storage.ts'

export const GROUP_PROTOCOL = 'group.v1'
export const GROUP_HEADER = 'x-ami-protocol'
const GROUP_PAYLOAD_BEGIN = '--- 艾米网络协议数据（请勿修改） ---'
const GROUP_PAYLOAD_END = '--- 协议数据结束 ---'
const GROUP_PAYLOAD_HEADER = 'x-ami-group-payload'

export type GroupOperation = 'invite' | 'accept' | 'decline' | 'sync' | 'leave' | 'remove' | 'dissolve'

export interface GroupEnvelope {
  protocol: typeof GROUP_PROTOCOL
  operation: GroupOperation
  messageId: string
  groupId: string
  groupName: string
  groupOwnerEmail: string
  ownerPublicKey: string
  groupVersion: number
  members: GroupMemberRecord[]
  invitationId?: string
  targetEmail?: string
  issuedAt: string
  signature?: string
}

export interface GroupMailMessage {
  messageId: string
  from: string
  to: string
  subject: string
  bodyText: string
  headers: Record<string, string>
  receivedAt: string
}

export interface GroupKeyPair {
  privateKey: string
  publicKey: string
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

function normalizeMembers(members: readonly GroupMemberRecord[]): GroupMemberRecord[] {
  return [...members]
    .map(member => ({ email: normalizeEmail(member.email), role: member.role, status: member.status }))
    .sort((left, right) => left.email.localeCompare(right.email))
}

function unsignedEnvelope(value: GroupEnvelope): Record<string, unknown> {
  return {
    protocol: GROUP_PROTOCOL,
    operation: value.operation,
    messageId: value.messageId,
    groupId: value.groupId,
    groupName: value.groupName,
    groupOwnerEmail: normalizeEmail(value.groupOwnerEmail),
    ownerPublicKey: value.ownerPublicKey,
    groupVersion: value.groupVersion,
    members: normalizeMembers(value.members),
    ...(value.invitationId ? { invitationId: value.invitationId } : {}),
    ...(value.targetEmail ? { targetEmail: normalizeEmail(value.targetEmail) } : {}),
    issuedAt: value.issuedAt,
  }
}

export function groupEnvelopePayload(value: GroupEnvelope): Buffer {
  return Buffer.from(JSON.stringify(unsignedEnvelope(value)), 'utf8')
}

export function generateGroupKeyPair(): GroupKeyPair {
  const pair = generateKeyPairSync('ed25519')
  return {
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  }
}

export function createGroupEnvelope(input: Omit<GroupEnvelope, 'protocol' | 'messageId' | 'issuedAt' | 'signature'> & { signingPrivateKey?: string }): GroupEnvelope {
  const value: GroupEnvelope = {
    protocol: GROUP_PROTOCOL,
    operation: input.operation,
    messageId: randomUUID(),
    groupId: input.groupId,
    groupName: input.groupName,
    groupOwnerEmail: normalizeEmail(input.groupOwnerEmail),
    ownerPublicKey: input.ownerPublicKey,
    groupVersion: input.groupVersion,
    members: normalizeMembers(input.members),
    ...(input.invitationId ? { invitationId: input.invitationId } : {}),
    ...(input.targetEmail ? { targetEmail: normalizeEmail(input.targetEmail) } : {}),
    issuedAt: new Date().toISOString(),
  }
  if (input.signingPrivateKey) {
    value.signature = sign(null, groupEnvelopePayload(value), createPrivateKey(input.signingPrivateKey)).toString('base64')
  }
  return value
}

export function verifyGroupEnvelope(value: GroupEnvelope): boolean {
  if (value.protocol !== GROUP_PROTOCOL || !value.signature) return false
  try {
    return verify(null, groupEnvelopePayload(value), createPublicKey(value.ownerPublicKey), Buffer.from(value.signature, 'base64'))
  } catch {
    return false
  }
}

export function groupMailHeaders(value: GroupEnvelope): Record<string, string> {
  return {
    'X-Ami-Protocol': GROUP_PROTOCOL,
    'X-Ami-Group-Operation': value.operation,
    'X-Ami-Group-Id': value.groupId,
    'X-Ami-Group-Message-Id': value.messageId,
    // Keep the machine envelope out of the visible message body. SMTP clients
    // fold long headers as needed, and old clients can still use the legacy
    // JSON body fallback in parseGroupMail.
    'X-Ami-Group-Payload': Buffer.from(JSON.stringify(value), 'utf8').toString('base64url'),
  }
}

export function activeMembers(members: readonly GroupMemberRecord[]): GroupMemberRecord[] {
  return members.filter(member => member.status === 'active')
}

// group.v1 already signs targetEmail and the roster. Older clients can still
// verify these notices and apply the full roster without knowing the summary.
function groupAction(value: GroupEnvelope): string {
  const target = value.targetEmail
  if (target) {
    if (value.operation === 'accept') return target + ' 接受了邀请'
    if (value.operation === 'decline') return target + ' 拒绝了邀请'
    if (value.operation === 'leave') return target + ' 退出了群组'
    if (value.operation === 'sync' || value.operation === 'remove') {
      const status = value.members.find(member => member.email === target)?.status
      if (status === 'active') return target + ' 加入了群组'
      if (status === 'left') return target + ' 退出了群组'
      return target + ' 被移出群组'
    }
  }
  return {
    invite: '邀请加入群组',
    accept: '接受群组邀请',
    decline: '拒绝群组邀请',
    sync: '群组成员名单更新',
    leave: '成员退出群组',
    remove: '成员已移除',
    dissolve: '群主已解散群组',
  }[value.operation]
}

export function groupMailSubject(value: GroupEnvelope): string {
  return `[艾米网络群组] ${groupAction(value)}：${value.groupName}`
}

export function groupMailText(value: GroupEnvelope): string {
  const members = activeMembers(value.members)
    .map(member => `- ${member.email}｜${member.role === 'owner' ? '群主' : '成员'}`)
  const invite = value.operation === 'invite'
  return [
    invite ? '艾米网络群组邀请' : groupAction(value),
    '',
    `群组名称：${value.groupName}`,
    `群主：${value.groupOwnerEmail}`,
    `群组 ID：${value.groupId}`,
    ...(invite || value.operation === 'sync' || value.operation === 'remove'
      ? ['', '当前成员：', ...members] : []),
    ...(invite ? [
      '',
      '1. 打开艾米网络插件首页，进入“联系人”页面。',
      '2. 在“群组邀请”中找到这封邀请。',
      '3. 点击“接受”（同意加入）或“拒绝”（不加入）。',
      '',
      '新联系人默认仅收件，已有权限保持不变。直接回复这封邮件不会接受或拒绝邀请。',
    ] : []),
  ].join('\n')
}

export function parseGroupMail(input: Pick<GroupMailMessage, 'bodyText' | 'headers'>): GroupEnvelope | undefined {
  const protocol = Object.entries(input.headers).find(([name]) => name.toLowerCase() === GROUP_HEADER)?.[1]
  if (protocol?.trim().toLowerCase() !== GROUP_PROTOCOL) return undefined
  try {
    const body = input.bodyText.trim()
    const payloadHeader = Object.entries(input.headers).find(([name]) => name.toLowerCase() === GROUP_PAYLOAD_HEADER)?.[1]
    const begin = body.indexOf(GROUP_PAYLOAD_BEGIN)
    const end = begin < 0 ? -1 : body.indexOf(GROUP_PAYLOAD_END, begin + GROUP_PAYLOAD_BEGIN.length)
    let parsed: Partial<GroupEnvelope>
    if (payloadHeader?.trim()) {
      try {
        parsed = JSON.parse(Buffer.from(payloadHeader.trim(), 'base64url').toString('utf8')) as Partial<GroupEnvelope>
      } catch {
        parsed = JSON.parse(body) as Partial<GroupEnvelope>
      }
    } else {
      const parsedText = begin < 0
        ? body
        : body.slice(begin + GROUP_PAYLOAD_BEGIN.length, end < 0 ? undefined : end).trim()
      parsed = JSON.parse(parsedText) as Partial<GroupEnvelope>
    }
    if (
      parsed.protocol !== GROUP_PROTOCOL
      || typeof parsed.operation !== 'string'
      || typeof parsed.messageId !== 'string'
      || typeof parsed.groupId !== 'string'
      || typeof parsed.groupName !== 'string'
      || typeof parsed.groupOwnerEmail !== 'string'
      || typeof parsed.ownerPublicKey !== 'string'
      || typeof parsed.groupVersion !== 'number'
      || !Array.isArray(parsed.members)
      || typeof parsed.issuedAt !== 'string'
    ) return undefined
    const operations: GroupOperation[] = ['invite', 'accept', 'decline', 'sync', 'leave', 'remove', 'dissolve']
    if (!operations.includes(parsed.operation as GroupOperation)) return undefined
    const members = parsed.members.filter((member): member is GroupMemberRecord => {
      if (!member || typeof member !== 'object') return false
      const value = member as Partial<GroupMemberRecord>
      return typeof value.email === 'string'
        && (value.role === 'owner' || value.role === 'member')
        && (value.status === 'invited' || value.status === 'active' || value.status === 'left' || value.status === 'removed')
    })
    if (members.length !== parsed.members.length || !Number.isInteger(parsed.groupVersion) || parsed.groupVersion < 1) return undefined
    return {
      protocol: GROUP_PROTOCOL,
      operation: parsed.operation as GroupOperation,
      messageId: parsed.messageId,
      groupId: parsed.groupId,
      groupName: parsed.groupName,
      groupOwnerEmail: normalizeEmail(parsed.groupOwnerEmail),
      ownerPublicKey: parsed.ownerPublicKey,
      groupVersion: parsed.groupVersion,
      members: normalizeMembers(members),
      ...(typeof parsed.invitationId === 'string' ? { invitationId: parsed.invitationId } : {}),
      ...(typeof parsed.targetEmail === 'string' ? { targetEmail: normalizeEmail(parsed.targetEmail) } : {}),
      issuedAt: parsed.issuedAt,
      ...(typeof parsed.signature === 'string' ? { signature: parsed.signature } : {}),
    }
  } catch {
    return undefined
  }
}
