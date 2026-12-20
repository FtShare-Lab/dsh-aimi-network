import { describe, expect, it } from 'vitest'
import {
  createGroupEnvelope,
  generateGroupKeyPair,
  groupEnvelopePayload,
  groupMailHeaders,
  groupMailText,
  parseGroupMail,
  verifyGroupEnvelope,
} from '../packages/dsh-aamp-adapter/src/group-protocol.ts'
import { allowedSenderSchema } from '../packages/dsh-aamp-adapter/src/storage.ts'

describe('decentralized group protocol', () => {
  it('signs and verifies an application-layer group envelope', () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'invite',
      groupId: '550e8400-e29b-41d4-a716-446655440000',
      groupName: '研发团队',
      groupOwnerEmail: 'owner@example.test',
      ownerPublicKey: keys.publicKey,
      groupVersion: 1,
      members: [
        { email: 'member@example.test', role: 'member', status: 'invited' },
        { email: 'owner@example.test', role: 'owner', status: 'active' },
      ],
      invitationId: 'invite-1',
      targetEmail: 'member@example.test',
      signingPrivateKey: keys.privateKey,
    })
    expect(verifyGroupEnvelope(envelope)).toBe(true)
    expect(parseGroupMail({ bodyText: groupMailText(envelope), headers: groupMailHeaders(envelope) })).toMatchObject({
      operation: 'invite',
      groupId: envelope.groupId,
      groupVersion: 1,
    })
    expect(groupMailText(envelope)).toContain('在“群组邀请”中找到这封邀请')
    expect(groupMailText(envelope)).toContain('点击“接受”（同意加入）或“拒绝”（不加入）')
    expect(groupMailText(envelope)).toContain('直接回复这封邮件不会接受或拒绝邀请')
    expect(groupMailText(envelope)).toContain('当前成员：')
    expect(groupMailText(envelope)).not.toContain('艾米网络协议数据')
    expect(groupMailText(envelope)).not.toContain('"protocol"')
  })

  it('parses the hidden mail header payload while keeping the body human-readable', () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'invite', groupId: 'group-header', groupName: 'Header group', groupOwnerEmail: 'owner@example.test', ownerPublicKey: keys.publicKey, groupVersion: 1,
      members: [{ email: 'owner@example.test', role: 'owner', status: 'active' }], invitationId: 'invite-header', targetEmail: 'member@example.test', signingPrivateKey: keys.privateKey,
    })
    const body = groupMailText(envelope)
    const headers = groupMailHeaders(envelope)
    expect(headers['X-Ami-Group-Payload']).toBeTruthy()
    expect(parseGroupMail({ bodyText: body, headers })).toMatchObject({ messageId: envelope.messageId, invitationId: 'invite-header' })
    expect(parseGroupMail({ bodyText: body, headers: { 'x-ami-protocol': 'group.v1' } })).toBeUndefined()
  })

  it('keeps parsing the legacy JSON-only group body', () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'sync', groupId: 'group-legacy', groupName: 'Legacy', groupOwnerEmail: 'owner@example.test', ownerPublicKey: keys.publicKey, groupVersion: 1,
      members: [{ email: 'owner@example.test', role: 'owner', status: 'active' }], signingPrivateKey: keys.privateKey,
    })
    expect(parseGroupMail({ bodyText: JSON.stringify(envelope), headers: { 'X-Ami-Protocol': 'group.v1' } })).toMatchObject({ groupId: 'group-legacy', operation: 'sync' })
  })

  it('rejects a changed member list and ignores non-group mail', () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'sync',
      groupId: 'group-1',
      groupName: 'Team',
      groupOwnerEmail: 'owner@example.test',
      ownerPublicKey: keys.publicKey,
      groupVersion: 2,
      members: [{ email: 'owner@example.test', role: 'owner', status: 'active' }],
      signingPrivateKey: keys.privateKey,
    })
    envelope.members.push({ email: 'mallory@example.test', role: 'member', status: 'active' })
    expect(verifyGroupEnvelope(envelope)).toBe(false)
    expect(parseGroupMail({ bodyText: groupMailText(envelope), headers: { 'x-aamp-intent': 'task.dispatch' } })).toBeUndefined()
  })

  it('reads old allowlist records as executable contacts', () => {
    expect(allowedSenderSchema.parse({
      ownerEmail: 'owner@example.test',
      senderEmail: 'member@example.test',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }).permission).toBe('execute')
  })

  it('keeps the signed payload stable for member ordering', () => {
    const keys = generateGroupKeyPair()
    const first = createGroupEnvelope({
      operation: 'sync', groupId: 'group-1', groupName: 'Team', groupOwnerEmail: 'owner@example.test', ownerPublicKey: keys.publicKey, groupVersion: 1,
      members: [{ email: 'z@example.test', role: 'member', status: 'active' }, { email: 'a@example.test', role: 'member', status: 'active' }], signingPrivateKey: keys.privateKey,
    })
    const second = { ...first, members: [...first.members].reverse() }
    expect(groupEnvelopePayload(first)).toEqual(groupEnvelopePayload(second))
  })
})
