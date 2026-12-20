import { describe, expect, it, vi } from 'vitest'
import DshAampAdapter from '../packages/dsh-aamp-adapter/src/service.ts'
import { createGroupEnvelope, groupMailHeaders, type GroupMailMessage } from '../packages/dsh-aamp-adapter/src/group-protocol.ts'
import { ImapAampClient } from '../packages/dsh-aamp-adapter/src/imap-client.ts'

const alice = 'alice@example.test'
const bob = 'bob@example.test'

function peer(email: string) {
  const tables = new Map<string, Map<string, unknown>>()
  const outgoing: GroupMailMessage[] = []
  const adapter = Object.create(DshAampAdapter.prototype)
  const refreshGroups = vi.fn().mockResolvedValue(undefined)
  Object.assign(adapter, {
    config: { email },
    activeDispatches: new Map(),
    ctx: { logger: { warn: vi.fn() } },
    createSessionForPeer: vi.fn(),
    resolveAgent: vi.fn(),
    sendValidatedDispatchAck: vi.fn(),
    client: Object.assign(Object.create(ImapAampClient.prototype), { refreshGroups }),
    domain: { table(name: string) {
      if (!tables.has(name)) tables.set(name, new Map())
      const rows = tables.get(name)!
      return { get: rows.get.bind(rows), entries: rows.entries.bind(rows), put: rows.set.bind(rows), delete: rows.delete.bind(rows) }
    } },
    sendGroupEnvelope: async (to: string, input: Parameters<typeof createGroupEnvelope>[0]) => {
      const value = createGroupEnvelope(input)
      outgoing.push({ from: email, to, messageId: value.messageId, bodyText: '', subject: '', receivedAt: value.issuedAt, headers: groupMailHeaders(value) })
    },
  })
  return { adapter, outgoing, refreshGroups, receive: (mail: GroupMailMessage) => adapter.handleGroupMessage(mail) }
}

async function setup() {
  const owner = peer(alice)
  const member = peer(bob)
  const { groupId } = await owner.adapter.createGroup('Team')
  const join = async () => {
    await owner.adapter.inviteGroupMember(groupId, bob)
    await member.receive(owner.outgoing.shift()!)
    const invite = (await member.adapter.listGroups()).invites.find((item: any) => item.status === 'pending')
    await member.adapter.acceptGroupInvite(invite.invitationId)
    const accept = member.outgoing.shift()!
    await owner.receive(accept)
    await owner.receive({ ...accept, messageId: 'duplicate' })
    expect(owner.outgoing).toHaveLength(1)
    return owner.outgoing.shift()!
  }
  return { owner, member, groupId, join }
}

describe('group roster synchronization', () => {
  it('checks the mailbox without sending sync requests or broadcasting an unchanged roster', async () => {
    const { owner, member, groupId, join } = await setup()
    await member.receive(await join())
    for (const side of [owner, member]) {
      await side.adapter.syncGroup(groupId)
      await side.adapter.syncGroup(groupId)
      expect(side.refreshGroups).toHaveBeenCalled()
      expect(side.outgoing).toHaveLength(0)
    }
  })

  it('keeps a local departure final even if the join roster arrives after leave; allows a fresh invitation', async () => {
    const { owner, member, groupId, join } = await setup()
    const delayed = await join()
    await member.adapter.leaveGroup(groupId)
    await owner.receive(member.outgoing.shift()!)
    await member.receive(delayed)
    expect((await member.adapter.listGroups()).groups[0].state).toBe('left')
    const fresh = await join()
    expect((await member.adapter.listGroups()).groups[0].state).toBe('pending')
    await member.receive(fresh)
    expect((await member.adapter.listGroups()).groups[0].state).toBe('active')
  })

  it('applies a removal before a delayed confirmation, without reactivating a removed group', async () => {
    const { owner, member, groupId, join } = await setup()
    const delayed = await join()
    await owner.adapter.removeGroupMember(groupId, bob)
    await Promise.all([member.receive(owner.outgoing.shift()!), member.receive(delayed)])
    expect((await member.adapter.listGroups()).groups[0]).toMatchObject({ state: 'removed', version: 3 })
    expect(member.outgoing).toHaveLength(0)
  })
})

it('synchronizes every directed pair; receiving never enters a session, including after reauthorization', async () => {
  const addresses = [alice, bob, 'carol@example.test', 'dan@example.test']
  const nodes = new Map(addresses.map(email => [email, peer(email)]))
  const owner = nodes.get(alice)!
  const { groupId } = await owner.adapter.createGroup('Four')
  for (const email of addresses.slice(1)) {
    const node = nodes.get(email)!
    await owner.adapter.inviteGroupMember(groupId, email)
    await node.receive(owner.outgoing.shift()!)
    const [invite] = (await node.adapter.listGroups()).invites
    await node.adapter.acceptGroupInvite(invite.invitationId)
    await owner.receive(node.outgoing.shift()!)
    for (const mail of owner.outgoing.splice(0)) {
      await nodes.get(mail.to)!.receive(mail)
      await nodes.get(mail.to)!.receive(mail)
    }
  }
  for (const [to, { adapter }] of nodes) {
    expect((await adapter.listContacts()).map((c: any) => c.email)).toEqual(addresses.filter(email => email !== to))
    expect(await adapter.listAllowedSenders()).toEqual([])
    for (const from of addresses.filter(email => email !== to)) {
      expect(adapter.contactPermission(from)).toBe('receive')
      const task = { from, to, taskId: from, messageId: from, intent: 'task.dispatch', title: 'Mail', bodyText: 'visible' }
      await adapter.handleDispatch(task)
      await adapter.setContactPermission(from, 'execute')
      await adapter.handleDispatch({ ...task, messageId: from + '-replay' })
      await expect(adapter.redispatchTask(task.taskId)).rejects.toThrow()
      await adapter.setContactPermission(from, 'receive')
    }
    const tasks = await adapter.listTasks()
    expect(tasks).toHaveLength(3)
    for (const task of tasks) {
      expect(task.sessionId).toBeUndefined()
      expect(task.messages).toMatchObject([{ receiveOnly: true, bodyText: 'visible' }])
    }
    expect(adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
    expect(adapter.createSessionForPeer).not.toHaveBeenCalled()
    expect(adapter.resolveAgent).not.toHaveBeenCalled()
  }
})

it('keeps manual grants through roster changes, archives older mail and gates related events', async () => {
  const { owner, member, groupId, join } = await setup()
  await member.adapter.setContactPermission(alice, 'execute')
  await member.receive(await join())
  const a = member.adapter
  expect(a.senderIsAllowed(alice)).toBe(true)
  const base = { from: alice, to: bob, taskId: 'prior', messageId: 'prior', intent: 'task.dispatch', title: 'Old', bodyText: 'old' }
  await a.handleDispatch({ ...base, receivedAt: '2020-01-01T00:00:00Z' })
  expect(a.sendValidatedDispatchAck).not.toHaveBeenCalled()
  await a.leaveGroup(groupId)
  await owner.receive(member.outgoing.shift()!)
  expect(a.senderIsAllowed(alice)).toBe(true)
  await a.setContactPermission(alice, 'receive')
  await a.threads().put('prior', { peer: alice, ownerEmail: bob, sessionId: 's', taskId: 'prior' })
  await a.handleResult({ ...base, intent: 'task.result', messageId: 'result', output: 'visible', status: 'completed' })
  await a.handleHelp({ ...base, intent: 'task.help', messageId: 'help', question: 'question' })
  await a.handleAck({ ...base, intent: 'task.ack', messageId: 'ack' })
  expect(a.deliveries().get('result')).toMatchObject({ output: 'visible', mailbox: 'inbox' })
  expect(a.deliveries().get('help')).toMatchObject({ question: 'question', mailbox: 'inbox' })
  expect(a.resolveAgent).not.toHaveBeenCalled()
  expect(a.deliveries().get('ack')).toBeUndefined()
  a.domain = undefined
  expect(a.senderIsAllowed(alice)).toBe(false)
})

it('delivers past a failed recipient and retries only that recipient on refresh', async () => {
  const { owner, member, groupId, join } = await setup()
  await member.receive(await join())
  const carol = peer('carol@example.test')
  await owner.adapter.inviteGroupMember(groupId, 'carol@example.test')
  await carol.receive(owner.outgoing.shift()!)
  await carol.adapter.acceptGroupInvite((await carol.adapter.listGroups()).invites[0].invitationId)
  const send = owner.adapter.sendGroupEnvelope
  owner.adapter.sendGroupEnvelope = vi.fn(send).mockRejectedValueOnce(new Error('offline'))
  const accept = carol.outgoing.shift()!
  await expect(owner.receive(accept)).rejects.toThrow(bob)
  await owner.receive(accept)
  expect(await owner.adapter.listTasks()).toHaveLength(0)
  await carol.receive(owner.outgoing.shift()!)
  expect(carol.adapter.contactPermission(bob)).toBe('receive')
  await owner.adapter.syncGroup(groupId)
  await owner.adapter.syncGroup(groupId)
  expect(owner.outgoing.map(mail => mail.to)).toEqual([bob])
  expect(groupMailText(parseGroupMail(owner.outgoing[0])!)).toContain('carol@example.test 加入了群组')
  await member.receive(owner.outgoing.shift()!)
  expect(member.adapter.contactPermission('carol@example.test')).toBe('receive')
})

import { parseGroupMail, groupMailText, groupMailSubject, verifyGroupEnvelope } from '../packages/dsh-aamp-adapter/src/group-protocol.ts'

it('sends private invitations and broadcasts only confirmed changes to the right recipients', async () => {
  const { owner, member, groupId, join } = await setup()
  await member.receive(await join())
  const carol = 'carol@example.test'
  const dan = 'dan@example.test'
  const c = peer(carol)
  const d = peer(dan)
  await owner.adapter.inviteGroupMember(groupId, dan)
  await owner.adapter.inviteGroupMember(groupId, carol)
  expect(owner.outgoing.map(mail => mail.to)).toEqual([dan, carol])
  const inviteD = owner.outgoing.shift()!
  const inviteC = owner.outgoing.shift()!
  const payload = parseGroupMail(inviteC)!
  expect(payload.members.map(m => m.email)).toEqual([alice, bob])
  expect(groupMailText(payload)).not.toMatch(/待接受|已加入|dan@/)
  expect((await owner.adapter.listGroups()).groups[0].members).toEqual(payload.members.map(m => expect.objectContaining(m)))
  expect(await owner.adapter.groupProfileContext(groupId)).not.toMatch(/carol@|dan@|待接受|已加入/)
  await c.receive(inviteC)
  expect(await c.adapter.listContacts()).toEqual([])
  await c.adapter.acceptGroupInvite(payload.invitationId)
  expect((await c.adapter.listContacts()).map((r: any) => [r.email, r.permission])).toEqual([[alice, 'receive'], [bob, 'receive']])
  await owner.receive(c.outgoing.shift()!)
  expect(owner.outgoing.map(m => m.to)).toEqual([bob, carol])
  for (const mail of owner.outgoing.splice(0)) {
    const roster = parseGroupMail(mail)!
    expect(verifyGroupEnvelope(roster)).toBe(true)
    expect(verifyGroupEnvelope({ ...roster, targetEmail: dan })).toBe(false)
    expect(roster.members.map(m => m.email)).toEqual([alice, bob, carol])
    expect(groupMailSubject(roster)).toContain(carol + ' 加入了群组')
    expect(groupMailText(roster)).not.toMatch(/待接受|已加入|dan@/)
    expect(groupMailText(roster)).toContain(carol + ' 加入了群组')
    await (mail.to === bob ? member : c).receive(mail)
  }
  await d.receive(inviteD)
  await d.adapter.declineGroupInvite(parseGroupMail(inviteD)!.invitationId)
  await owner.receive(d.outgoing.shift()!)
  expect(owner.outgoing).toHaveLength(0)
  await c.adapter.leaveGroup(groupId)
  await owner.receive(c.outgoing.shift()!)
  expect(owner.outgoing.map(m => m.to)).toEqual([bob])
  const left = owner.outgoing.shift()!
  expect(groupMailText(parseGroupMail(left)!)).toContain(carol + ' 退出了群组')
  expect(groupMailText(parseGroupMail(left)!).split('当前成员：')[1]).not.toContain(carol)
  await member.receive(left)
  expect(member.adapter.contactPermission(carol)).toBe('receive')
  await owner.adapter.removeGroupMember(groupId, bob)
  const removed = owner.outgoing.shift()!
  expect(groupMailText(parseGroupMail(removed)!)).toContain(bob + ' 被移出群组')
  await member.receive(removed)
  expect(member.adapter.localActiveGroups()).toEqual([])
  expect(member.adapter.contactPermission(alice)).toBe('receive')
  for (const node of [owner, member, c, d]) {
    expect(await node.adapter.listTasks()).toEqual([])
    expect(node.adapter.resolveAgent).not.toHaveBeenCalled()
    expect(node.adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
  }
})

it('does not announce a departure before confirmation or accept an unrelated response', async () => {
  const { owner, member, groupId, join } = await setup()
  await member.receive(await join())
  const c = peer('carol@example.test')
  await owner.adapter.inviteGroupMember(groupId, 'carol@example.test')
  await c.receive(owner.outgoing.shift()!)
  await c.adapter.acceptGroupInvite((await c.adapter.listGroups()).invites[0].invitationId)
  const accept = c.outgoing.shift()!
  const invalid = { ...parseGroupMail(accept)!, invitationId: 'other' }
  await owner.receive({ ...accept, messageId: 'invalid', headers: groupMailHeaders(invalid) })
  expect(owner.adapter.deliveries().get('invalid')).toMatchObject({ intent: 'mail.message' })
  await c.adapter.leaveGroup(groupId)
  await owner.receive(c.outgoing.shift()!)
  await owner.receive(accept)
  expect(owner.outgoing).toEqual([])
  expect(owner.adapter.groupRecord(groupId).version).toBe(2)
  await owner.adapter.dissolveGroup(groupId)
  await member.receive(owner.outgoing.shift()!)
  expect(member.adapter.localActiveGroups()).toEqual([])
  expect(member.adapter.contactPermission(alice)).toBe('receive')
})

it('archives an unknown group, mismatched sender or invalid signature, but never executes it', async () => {
  const { member, join } = await setup()
  const mail = await join()
  const roster = parseGroupMail(mail)!
  const foreign = peer(bob)
  await foreign.receive(mail)
  expect((await foreign.adapter.listGroups()).groups).toEqual([])
  expect(await foreign.adapter.listTasks()).toHaveLength(1)
  await member.receive({ ...mail, from: 'stranger@example.test', messageId: 'wrong' })
  await member.receive({ ...mail, headers: groupMailHeaders({ ...roster, groupVersion: 42 }), messageId: 'changed' })
  expect(await member.adapter.listTasks()).toHaveLength(2)
  expect(member.adapter.localActiveGroups()).toEqual([])
  await member.receive(mail)
  expect(member.adapter.localActiveGroups()).toHaveLength(1)
  expect(member.adapter.resolveAgent).not.toHaveBeenCalled()
  expect(member.adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
})
it('executes only new tasks during an explicit grant and stops at revocation', async () => {
  const { adapter } = peer(bob)
  const followup = vi.fn()
  adapter.ctx.sessions = { flush: vi.fn().mockResolvedValue(true) }
  adapter.ctx.permissionPresets = { set: vi.fn() }
  adapter.defaultWorkspacePath = vi.fn().mockResolvedValue('/workspace')
  adapter.createSessionForPeer.mockResolvedValue('s')
  adapter.resolveAgent.mockResolvedValue({ agent: { session: {}, followup } })
  const send = (id: string, receivedAt?: string) => adapter.handleDispatch({
    messageId: id, taskId: id, title: 'Dispatch', intent: 'task.dispatch', from: alice, to: bob, bodyText: id, receivedAt,
  })
  await send('unknown')
  await adapter.setContactPermission(alice, 'execute')
  await send('unknown')
  await send('delayed', '2020-01-01T00:00:00Z')
  expect(adapter.createSessionForPeer).not.toHaveBeenCalled()
  expect(adapter.sendValidatedDispatchAck).not.toHaveBeenCalled()
  await send('authorized')
  expect(adapter.deliveries().get('authorized')).toMatchObject({ sessionId: 's', status: 'delivered' })
  await adapter.setContactPermission(alice, 'receive')
  await send('revoked')
  expect(adapter.deliveries().get('revoked')).toMatchObject({ status: 'delivered', blockedReason: expect.any(String) })
  expect(adapter.sendValidatedDispatchAck).toHaveBeenCalledTimes(1)
  expect(followup).toHaveBeenCalledTimes(1)
  expect(adapter.resolveAgent).toHaveBeenCalledTimes(1)
})
