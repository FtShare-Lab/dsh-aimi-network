import { afterEach, describe, expect, it, vi } from 'vitest'
import { JmapGroupClient } from '../packages/dsh-aamp-adapter/src/jmap-group-client.ts'
import { createGroupEnvelope, generateGroupKeyPair, groupMailHeaders, groupMailText, groupMailSubject } from '../packages/dsh-aamp-adapter/src/group-protocol.ts'

afterEach(() => { vi.unstubAllGlobals() })

describe('JMAP group-control scanner', () => {
  it('reads ordinary group mail without changing AAMP task handling', async () => {
    const keys = generateGroupKeyPair()
    const envelope = createGroupEnvelope({
      operation: 'invite', groupId: 'group-jmap', groupName: 'Team', groupOwnerEmail: 'alice@example.test', ownerPublicKey: keys.publicKey, groupVersion: 1,
      members: [{ email: 'alice@example.test', role: 'owner', status: 'active' }], invitationId: 'invite-jmap', targetEmail: 'bob@example.test', signingPrivateKey: keys.privateKey,
    })
    const responses = [
      { ok: true, json: async () => ({ primaryAccounts: { 'urn:ietf:params:jmap:mail': 'account-1' }, accounts: {} }) },
      { ok: true, json: async () => ({ methodResponses: [['Mailbox/get', { list: [] }, 'folders']] }) },
      { ok: true, json: async () => ({ methodResponses: [['Email/query', { ids: ['mail-1'] }, 'groupQuery']] }) },
      { ok: true, json: async () => ({ methodResponses: [['Email/get', { list: [{ id: 'mail-1', messageId: ['<jmap-group@example.test>'], subject: groupMailSubject(envelope), from: [{ email: 'alice@example.test' }], to: [{ email: 'bob@example.test' }], headers: Object.entries(groupMailHeaders(envelope)).map(([name, value]) => ({ name, value })), receivedAt: '2026-12-14T00:00:00.000Z', textBody: [{ partId: 'body' }], bodyValues: { body: { value: groupMailText(envelope) } } }] }, 'groupGet']] }) },
    ]
    vi.stubGlobal('fetch', vi.fn(async () => responses.shift()))
    const client = new JmapGroupClient({ baseUrl: 'http://mail.test', email: 'bob@example.test', auth: async () => ({ mode: 'password', value: 'secret' }), pollInterval: 60_000 })
    const messages: string[] = []
    client.onGroupMessage(message => { messages.push(message.messageId) })
    await client.start()
    client.stop()
    expect(messages).toEqual(['<jmap-group@example.test>'])
  })

  it('delivers regular JMAP mail to the mailbox listener', async () => {
    const responses = [
      { ok: true, json: async () => ({ primaryAccounts: { 'urn:ietf:params:jmap:mail': 'account-1' }, accounts: {} }) },
      { ok: true, json: async () => ({ methodResponses: [['Mailbox/get', { list: [] }, 'folders']] }) },
      { ok: true, json: async () => ({ methodResponses: [['Email/query', { ids: ['mail-ordinary'] }, 'groupQuery']] }) },
      { ok: true, json: async () => ({ methodResponses: [['Email/get', { list: [{ id: 'mail-ordinary', messageId: ['<ordinary@example.test>'], subject: '普通邮件', from: [{ email: 'alice@example.test' }], to: [{ email: 'bob@example.test' }], headers: [], receivedAt: '2026-12-14T00:00:00.000Z', textBody: [{ partId: 'body' }], bodyValues: { body: { value: '普通邮件正文' } } }] }, 'groupGet']] }) },
    ]
    vi.stubGlobal('fetch', vi.fn(async () => responses.shift()))
    const client = new JmapGroupClient({ baseUrl: 'http://mail.test', email: 'bob@example.test', auth: async () => ({ mode: 'password', value: 'secret' }), pollInterval: 60_000 })
    const messages: string[] = []
    client.onMailMessage(message => { messages.push(`${message.messageId}:${message.bodyText}`) })
    await client.start()
    client.stop()
    expect(messages).toEqual(['<ordinary@example.test>:普通邮件正文'])
  })
})
it('imports every page once, excluding sent mail and keeping malformed control and task mail out of execution', async () => {
  const ids = Array.from({length: 57}, (_,i) => String(57-i))
  const get = vi.fn((args: any) => ({list: args.ids.map((id: string) => ({
    id, receivedAt: new Date(Number(id)*1000).toISOString(),
    mailboxIds: id === '7' ? {sent:true} : {custom:true},
    headers: id === '8' ? [{name:'X-AAMP-Intent',value:'task.dispatch'}] :
      id === '9' ? [{name:'X-Ami-Protocol',value:'group.v1'},{name:'X-AAMP-Intent',value:'task.dispatch'},{name:'X-AAMP-TaskId',value:'bad'}] : [],
  }))}))
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    if(!init.body) return {ok:true,json:async()=>({accounts:{a:{}}})}
    const [name,args,tag]=JSON.parse(init.body).methodCalls[0]
    if(name==='Email/query') expect(args.filter).toEqual({inMailboxOtherThan:['sent']})
    const response = name === 'Mailbox/get' ? {list:[{id:'sent',role:'sent'},{id:'custom'}]} :
      name === 'Email/query' ? {ids:ids.slice(args.position,args.position+args.limit)} : get(args)
    return {ok:true,json:async()=>({methodResponses:[[name,response,tag]]})}
  }))
  const received:string[]=[]
  const client = new JmapGroupClient({baseUrl:'http://mail.test',email:'bob@example.test',auth:async()=>({mode:'password',value:'mock'}),pollInterval:60000})
  client.onMailMessage(m=>{received.push(m.messageId)})
  client.onGroupMessage(m=>{received.push('control:'+m.messageId)})
  try {await client.start();await client.refresh()} finally {client.stop()}
  expect(received).toEqual([...ids].reverse().filter(id=>id!=='7').map(id=>id==='9'?'control:9':id))
  expect(get).toHaveBeenCalledTimes(2)
})
