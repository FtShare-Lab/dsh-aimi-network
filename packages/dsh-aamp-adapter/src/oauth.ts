import { createHash, randomBytes } from 'node:crypto'

export interface OAuthToken {
  access_token: string
  refresh_token?: string
  token_type?: string
  scope?: string
  expires_at?: number
}

export interface OAuthProviderConfig {
  clientId: string
  authorizationUrl: string
  tokenUrl: string
  revokeUrl?: string
  scopes: string
  redirectUri: string
  userInfoUrl: string
  clientSecret?: string
}

export interface OAuthAuthorizationRequest {
  url: string
  state: string
  codeVerifier: string
}

function base64Url(value: Buffer): string {
  return value.toString('base64url')
}

export function createOAuthAuthorizationRequest(config: OAuthProviderConfig, email?: string): OAuthAuthorizationRequest {
  const state = base64Url(randomBytes(32))
  const codeVerifier = base64Url(randomBytes(48))
  const challenge = base64Url(createHash('sha256').update(codeVerifier).digest())
  const url = new URL(config.authorizationUrl)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('scope', config.scopes.trim())
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  if (email?.trim()) url.searchParams.set('login_hint', email.trim())
  return { url: url.toString(), state, codeVerifier }
}

function tokenFromPayload(payload: unknown): OAuthToken {
  if (typeof payload !== 'object' || payload === null) throw new Error('OAuth token response is not an object')
  const value = payload as Record<string, unknown>
  if (typeof value.access_token !== 'string' || !value.access_token.trim()) {
    const description = typeof value.error_description === 'string' ? value.error_description : 'access_token is missing'
    throw new Error(`OAuth token exchange failed: ${description}`)
  }
  const expiresIn = typeof value.expires_in === 'number' ? value.expires_in : undefined
  return {
    access_token: value.access_token,
    ...(typeof value.refresh_token === 'string' && value.refresh_token ? { refresh_token: value.refresh_token } : {}),
    ...(typeof value.token_type === 'string' ? { token_type: value.token_type } : {}),
    ...(typeof value.scope === 'string' ? { scope: value.scope } : {}),
    ...(expiresIn !== undefined ? { expires_at: Date.now() + Math.max(0, expiresIn - 60) * 1000 } : {}),
  }
}

async function postToken(config: OAuthProviderConfig, body: URLSearchParams, fetchImpl: typeof fetch): Promise<OAuthToken> {
  const response = await fetchImpl(config.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const value = payload as Record<string, unknown>
    throw new Error(`OAuth token request failed: HTTP ${response.status} ${String(value.error_description ?? value.error ?? response.statusText)}`)
  }
  return tokenFromPayload(payload)
}

export async function exchangeOAuthCode(
  config: OAuthProviderConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthToken> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
  })
  if (config.clientSecret) body.set('client_secret', config.clientSecret)
  return postToken(config, body, fetchImpl)
}

export async function refreshOAuthToken(
  config: OAuthProviderConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthToken> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
  })
  if (config.clientSecret) body.set('client_secret', config.clientSecret)
  const next = await postToken(config, body, fetchImpl)
  return { ...next, refresh_token: next.refresh_token ?? refreshToken }
}

export async function revokeOAuthToken(token: string, revokeUrl: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!revokeUrl.trim()) return
  const response = await fetchImpl(revokeUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  })
  if (!response.ok && response.status !== 400) throw new Error(`OAuth token revoke failed: HTTP ${response.status}`)
}

export async function fetchOAuthEmail(config: OAuthProviderConfig, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(config.userInfoUrl, {
    headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new Error(`OAuth identity request failed: HTTP ${response.status}`)
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  if (!email) throw new Error('OAuth identity response does not contain an email address')
  if (payload.email_verified !== undefined && payload.email_verified !== true) throw new Error('OAuth email address is not verified')
  return email
}

export function parseOAuthToken(value: string | undefined): OAuthToken | undefined {
  if (!value?.trim()) return undefined
  try {
    const parsed = JSON.parse(value) as OAuthToken
    if (typeof parsed.access_token !== 'string' || !parsed.access_token.trim()) return undefined
    return parsed
  } catch {
    return undefined
  }
}

export function oauthTokenNeedsRefresh(token: OAuthToken): boolean {
  return token.expires_at !== undefined && token.expires_at <= Date.now()
}

export function gmailOAuthDefaults(): Pick<OAuthProviderConfig, 'authorizationUrl' | 'tokenUrl' | 'revokeUrl' | 'scopes' | 'userInfoUrl'> {
  return {
    authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    revokeUrl: 'https://oauth2.googleapis.com/revoke',
    scopes: 'openid email https://mail.google.com/',
    userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
  }
}
