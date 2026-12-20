import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRegistrationHandler, directoryEntriesFromRecords, validateRegistrationInput } from '../scripts/register-server.mjs'

function responseRecorder() {
  return {
    statusCode: undefined,
    headers: undefined,
    body: '',
    writeHead(statusCode, headers) {
      this.statusCode = statusCode
      this.headers = headers
    },
    end(value = '') {
      this.body += value
    },
  }
}

function request(body, url = '/register/api/register') {
  const request = new EventEmitter()
  request.method = 'POST'
  request.url = url
  queueMicrotask(() => {
    request.emit('data', Buffer.from(JSON.stringify(body)))
    request.emit('end')
  })
  return request
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('A2A mailbox registration', () => {
  it('uses the stable registration API path for both slash forms', async () => {
    const handler = createRegistrationHandler({ adminUser: 'aimi', adminPassword: 'aimi' })
    const response = responseRecorder()
    const getRequest = new EventEmitter()
    getRequest.method = 'GET'
    getRequest.url = '/register'
    await handler(getRequest, response)

    expect(response.statusCode).toBe(200)
    expect(response.body).toContain("fetch('/register/api/register'")
  })

  it('requires matching passwords and produces the fixed mailbox domain', () => {
    expect(() => validateRegistrationInput({ prefix: 'Alice', password: 'one', confirmPassword: 'two' })).toThrow('不一致')
    expect(validateRegistrationInput({ prefix: 'Alice', password: 'one', confirmPassword: 'one' })).toMatchObject({
      prefix: 'alice',
      email: 'alice@example.test',
    })
  })

  it('creates a user through Stalwart and applies the team defaults', async () => {
    const calls = []
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (url.endsWith('/jmap/session')) {
        return new Response(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:principals': 'admin-account' } }), { status: 200 })
      }
      const payload = JSON.parse(init.body)
      const [method, args] = payload.methodCalls[0]
      calls.push({ method, args })
      if (method === 'x:Domain/get') return new Response(JSON.stringify({ methodResponses: [[method, { list: [{ id: 'domain-1', name: 'example.test' }] }, '0']] }))
      if (method === 'x:Account/get') return new Response(JSON.stringify({ methodResponses: [[method, { list: [{ id: 'group-1', '@type': 'Group', name: 'team-alpha' }] }, '0']] }))
      if (method === 'x:Account/set' && args.create) {
        const key = Object.keys(args.create)[0]
        return new Response(JSON.stringify({ methodResponses: [[method, { created: { [key]: { id: 'user-1' } } }, '0']] }))
      }
      throw new Error(`unexpected JMAP call: ${method}`)
    }))

    const handler = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi' })
    const response = responseRecorder()
    await handler(request({ prefix: 'alice', password: 'secret', confirmPassword: 'secret', groupName: 'team-alpha' }), response)

    expect(response.statusCode).toBe(201)
    expect(JSON.parse(response.body)).toEqual({ email: 'alice@example.test' })
    const createCall = calls.find(call => call.method === 'x:Account/set' && call.args.create)
    expect(Object.values(createCall.args.create)[0]).toMatchObject({ name: 'alice', domainId: 'domain-1', memberGroupIds: { 'group-1': true }, credentials: { '0': { '@type': 'Password', secret: 'secret' } }, locale: 'zh-CN', timeZone: 'Asia/Shanghai' })
  })

  it('resets an existing account password through the admin endpoint', async () => {
    const calls = []
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (url.endsWith('/jmap/session')) return new Response(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:principals': 'admin-account' } }), { status: 200 })
      const payload = JSON.parse(init.body)
      const [method, args] = payload.methodCalls[0]
      calls.push({ method, args })
      if (method === 'x:Account/get') return new Response(JSON.stringify({ methodResponses: [[method, { list: [{ id: 'user-1', emailAddress: 'alice@example.test' }] }, '0']] }))
      if (method === 'x:Account/set') return new Response(JSON.stringify({ methodResponses: [[method, { updated: { 'user-1': null } }, '0']] }))
      throw new Error(`unexpected JMAP call: ${method}`)
    }))

    const handler = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi' })
    const response = responseRecorder()
    await handler(request({ email: 'alice@example.test', password: 'secret', confirmPassword: 'secret' }, '/admin/api/password-reset'), response)

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body)).toEqual({ email: 'alice@example.test' })
    expect(calls).toContainEqual(expect.objectContaining({ method: 'x:Account/set', args: { accountId: 'admin-account', update: { 'user-1': { credentials: { '0': { '@type': 'Password', secret: 'secret' } } } } } }))
  })

  it('omits group accounts and keeps mailing-list addresses', () => {
    const users = Array.from({ length: 8 }, (_, index) => ({ '@type': 'User', emailAddress: `user-${index}@example.test` }))
    const entries = directoryEntriesFromRecords([
      ...users,
      { '@type': 'Group', name: 'team-alpha', emailAddress: 'team-alpha@example.test' },
      { type: 'group', name: 'team-alpha', email: 'team-alpha@example.test' },
      { name: 'list-alpha', emailAddress: 'list-alpha@example.test', description: 'ZK team mailing list' },
    ])
    expect(entries.map(entry => entry.email)).not.toContain('team-alpha@example.test')
    expect(entries.map(entry => entry.email)).toContain('list-alpha@example.test')
    expect(entries).toHaveLength(9)
  })

  it('returns JMAP principals from the directory route, including team-alpha', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/jmap/session')) {
        return new Response(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:principals': 'admin-account' } }), { status: 200 })
      }
      const payload = JSON.parse(init.body)
      const [method] = payload.methodCalls[0]
      if (method === 'Principal/query') {
        return new Response(JSON.stringify({ methodResponses: [[method, { ids: ['user-1', 'group-1'] }, '0']] }))
      }
      if (method === 'Principal/get') {
        return new Response(JSON.stringify({ methodResponses: [[method, { list: [
          { id: 'user-1', type: 'individual', email: 'alice@example.test' },
          { id: 'group-1', type: 'group', name: 'team-alpha', email: 'team-alpha@example.test' },
        ] }, '0']] }))
      }
      if (method === 'x:Account/get') {
        return new Response(JSON.stringify({ methodResponses: [[method, { list: [
          { id: 'user-1', '@type': 'User', emailAddress: 'alice@example.test' },
        ] }, '0']] }))
      }
      if (method === 'x:MailingList/get') {
        return new Response(JSON.stringify({ methodResponses: [[method, { list: [
          { id: 'list-1', name: 'list-alpha', emailAddress: 'list-alpha@example.test', description: 'ZK team mailing list' },
        ] }, '0']] }))
      }
      throw new Error(`unexpected JMAP call: ${method}`)
    }))

    const handler = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi' })
    const response = responseRecorder()
    const directoryRequest = new EventEmitter()
    directoryRequest.method = 'GET'
    directoryRequest.url = '/register/api/directory'
    await handler(directoryRequest, response)

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body).agents.map(entry => entry.email)).toEqual([
      'alice@example.test',
      'list-alpha@example.test',
    ])
  })

  it('lists registration groups from Stalwart and includes current members', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/jmap/session')) {
        return new Response(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:principals': 'admin-account' } }), { status: 200 })
      }
      const payload = JSON.parse(init.body)
      const [method] = payload.methodCalls[0]
      if (method === 'x:Account/get') {
        return new Response(JSON.stringify({ methodResponses: [[method, { list: [
          { id: 'group-test', '@type': 'Group', name: 'test', emailAddress: 'test@example.test' },
          { id: 'user-1', '@type': 'User', name: 'member', emailAddress: 'member@example.test', memberGroupIds: { 'group-test': true } },
        ] }, '0']] }))
      }
      throw new Error(`unexpected JMAP call: ${method}`)
    }))

    const handler = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi' })
    const response = responseRecorder()
    const groupsRequest = new EventEmitter()
    groupsRequest.method = 'GET'
    groupsRequest.url = '/register/api/groups'
    await handler(groupsRequest, response)

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body)).toEqual({ groups: [{
      id: 'group-test',
      name: 'test',
      emailAddress: 'test@example.test',
      label: 'test',
      members: ['member@example.test'],
    }] })
  })
})
