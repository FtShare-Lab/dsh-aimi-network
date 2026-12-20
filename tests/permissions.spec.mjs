import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRegistrationHandler } from '../scripts/register-server.mjs'

function responseRecorder() {
  return { statusCode: undefined, headers: undefined, body: '', writeHead(status, headers) { this.statusCode = status; this.headers = headers }, end(value = '') { this.body += value } }
}

function request(body, url, method = 'POST', headers = {}) {
  const value = new EventEmitter()
  value.method = method
  value.url = url
  value.headers = headers
  setTimeout(() => { if (body !== undefined) value.emit('data', Buffer.from(JSON.stringify(body))); value.emit('end') }, 20)
  return value
}

describe('cross-group permission service', () => {
  let directory
  afterEach(async () => { vi.restoreAllMocks(); if (directory) await rm(directory, { recursive: true, force: true }); directory = undefined })

  it('persists separate conversation and memory grants behind an admin token', async () => {
    directory = await mkdtemp(join(tmpdir(), 'ami2-permissions-'))
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/jmap/session')) return new Response(JSON.stringify({ primaryAccounts: { 'urn:ietf:params:jmap:principals': 'admin' } }))
      const [method] = JSON.parse(init.body).methodCalls[0]
      if (method === 'x:Account/get') return new Response(JSON.stringify({ methodResponses: [[method, { list: [
        { id: 'zk', '@type': 'Group', name: 'team-alpha' },
        { id: 'test', '@type': 'Group', name: 'test' },
        { id: 'user', '@type': 'User', emailAddress: 'member@example.test', memberGroupIds: { zk: true } },
      ] }, '0']] }))
      throw new Error('unexpected JMAP request')
    }))
    const handler = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi', permissionStorePath: join(directory, 'permissions.json') })
    let result = responseRecorder()
    await handler(request({ password: 'aimi' }, '/admin/permissions/api/login'), result)
    expect(result.statusCode).toBe(200)
    const cookie = result.headers['set-cookie']
    result = responseRecorder()
    await handler(request({ subjectEmail: 'member@example.test', targetGroupId: 'test', conversation: true, memory: false }, '/admin/permissions/api/grants', 'PUT', { cookie }), result)
    expect(result.statusCode).toBe(200)
    result = responseRecorder()
    await handler(request({ subjectEmail: 'member@example.test', targetGroupId: 'test', kind: 'conversation' }, '/register/api/permissions/check'), result)
    expect(JSON.parse(result.body)).toMatchObject({ allowed: true })
    result = responseRecorder()
    await handler(request({ subjectEmail: 'member@example.test', targetGroupId: 'test', kind: 'memory' }, '/register/api/permissions/check'), result)
    expect(JSON.parse(result.body)).toMatchObject({ allowed: false })
    const restarted = createRegistrationHandler({ stalwartBaseUrl: 'http://stalwart.test', adminUser: 'aimi', adminPassword: 'aimi', permissionStorePath: join(directory, 'permissions.json') })
    result = responseRecorder()
    await restarted(request(undefined, '/admin/permissions/api/state', 'GET', { cookie }), result)
    expect(JSON.parse(result.body).grants).toHaveLength(1)
  })
})
