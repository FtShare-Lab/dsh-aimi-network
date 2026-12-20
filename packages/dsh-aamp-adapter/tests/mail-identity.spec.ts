import { describe, expect, it } from 'vitest'
import { verifyJmapMailboxIdentity } from '../src/mail-identity.ts'

describe('JMAP 邮箱身份核验', () => {
  it('accepts the identity returned by the authenticated session', async () => {
    await expect(verifyJmapMailboxIdentity(
      'https://mail.example.test',
      'member@example.test',
      'password',
      async (_input, init) => {
        expect(new Headers(init?.headers).get('authorization')).toBe(`Basic ${Buffer.from('member@example.test:password').toString('base64')}`)
        return new Response(JSON.stringify({ username: 'MEMBER@example.test' }), { status: 200 })
      },
    )).resolves.toEqual({ username: 'MEMBER@example.test' })
  })

  it('rejects an address that does not match the authenticated identity', async () => {
    await expect(verifyJmapMailboxIdentity(
      'https://mail.example.test',
      'entered@example.test',
      'password',
      async () => new Response(JSON.stringify({ username: 'actual@example.test' }), { status: 200 }),
    )).rejects.toThrow('does not match')
  })

  it('rejects a session without an identity', async () => {
    await expect(verifyJmapMailboxIdentity(
      'https://mail.example.test',
      'member@example.test',
      'password',
      async () => new Response(JSON.stringify({ accounts: {} }), { status: 200 }),
    )).rejects.toThrow('did not return')
  })
})
