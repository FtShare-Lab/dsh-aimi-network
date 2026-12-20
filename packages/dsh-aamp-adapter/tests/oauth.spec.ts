import { describe, expect, it, vi } from 'vitest'
import {
  createOAuthAuthorizationRequest,
  exchangeOAuthCode,
  fetchOAuthEmail,
  gmailOAuthDefaults,
  refreshOAuthToken,
  revokeOAuthToken,
} from '../src/oauth.ts'

describe('邮箱 OAuth 授权', () => {
  it('使用 PKCE 并要求离线刷新令牌', () => {
    const request = createOAuthAuthorizationRequest({
      clientId: 'client-id',
      ...gmailOAuthDefaults(),
      redirectUri: 'http://localhost/callback',
    }, 'member@example.test')
    const url = new URL(request.url)
    expect(url.searchParams.get('client_id')).toBe('client-id')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toBeTruthy()
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('login_hint')).toBe('member@example.test')
    expect(url.searchParams.get('code_verifier')).toBeNull()
    expect(request.state).not.toBe(request.codeVerifier)
  })

  it('交换和刷新令牌时不把令牌写入 URL', async () => {
    const calls: Array<{ url: string; body: string }> = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body ?? '') })
      return new Response(JSON.stringify({ access_token: 'access-token', refresh_token: 'refresh-token', expires_in: 3600 }), { status: 200 })
    })
    const config = { clientId: 'client-id', ...gmailOAuthDefaults(), redirectUri: 'http://localhost/callback' }
    const exchanged = await exchangeOAuthCode(config, 'authorization-code', 'verifier', fetchImpl)
    const refreshed = await refreshOAuthToken(config, 'old-refresh-token', fetchImpl)
    expect(exchanged.access_token).toBe('access-token')
    expect(refreshed.refresh_token).toBe('refresh-token')
    expect(calls.every(call => !call.url.includes('access-token') && !call.url.includes('refresh-token'))).toBe(true)
    expect(calls[0]?.body).toContain('code=authorization-code')
    expect(calls[1]?.body).toContain('grant_type=refresh_token')
  })

  it('只接受已验证且与配置地址一致的身份', async () => {
    const config = { clientId: 'client-id', ...gmailOAuthDefaults(), redirectUri: 'http://localhost/callback' }
    const email = await fetchOAuthEmail(config, 'access-token', async () => new Response(JSON.stringify({ email: 'member@example.test', email_verified: true }), { status: 200 }))
    expect(email).toBe('member@example.test')
    await expect(fetchOAuthEmail(config, 'access-token', async () => new Response(JSON.stringify({ email: 'member@example.test', email_verified: false }), { status: 200 }))).rejects.toThrow('not verified')
    await expect(fetchOAuthEmail(config, 'access-token', async () => new Response(JSON.stringify({}), { status: 200 }))).rejects.toThrow('does not contain an email')
  })

  it('允许服务商用 HTTP 400 表示令牌已经撤销', async () => {
    await expect(revokeOAuthToken('access-token', 'https://provider.example.test/revoke', async () => new Response('', { status: 400 }))).resolves.toBeUndefined()
    await expect(revokeOAuthToken('access-token', 'https://provider.example.test/revoke', async () => new Response('', { status: 500 }))).rejects.toThrow('HTTP 500')
  })
})
