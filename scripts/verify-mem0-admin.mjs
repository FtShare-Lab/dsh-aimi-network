#!/usr/bin/env node

/**
 * Verify the native Mem0 administrator API without printing credentials or
 * session tokens. The password is supplied only through the environment.
 */

const baseUrl = (process.env.MEM0_URL || 'http://127.0.0.1:8104').replace(/\/$/, '')
const email = process.env.MEM0_ADMIN_EMAIL || 'admin@example.com'
const password = process.env.MEM0_ADMIN_PASSWORD
if (!password) throw new Error('MEM0_ADMIN_PASSWORD is required')

async function request(path, options = {}) {
  const response = await fetch(baseUrl + path, options)
  let body = null
  try { body = await response.json() } catch {}
  return { status: response.status, body }
}

const unauthenticated = await request('/entities')
if (unauthenticated.status !== 401) throw new Error(`Unauthenticated admin API returned HTTP ${unauthenticated.status}`)

const login = await request('/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
})
if (login.status !== 200 || typeof login.body?.access_token !== 'string') throw new Error(`Admin login failed with HTTP ${login.status}`)
const token = login.body.access_token
const headers = { authorization: `Bearer ${token}`, accept: 'application/json' }

const checks = {}
for (const [name, path, expected] of [
  ['me', '/auth/me', 'object'],
  ['memories', '/memories?top_k=1', 'object'],
  ['entities', '/entities', 'array'],
  ['requests', '/requests?limit=5', 'array'],
  ['apiKeys', '/api-keys', 'array'],
]) {
  const result = await request(path, { headers })
  const shape = Array.isArray(result.body) ? 'array' : result.body !== null && typeof result.body === 'object' ? 'object' : typeof result.body
  if (result.status !== 200 || shape !== expected) throw new Error(`${name} returned HTTP ${result.status} with ${shape}`)
  checks[name] = { status: result.status, shape }
}

const invalid = await request('/entities', { headers: { authorization: 'Bearer invalid', accept: 'application/json' } })
if (invalid.status !== 401) throw new Error(`Invalid admin token returned HTTP ${invalid.status}`)
checks.invalidToken = { status: invalid.status }

console.log(JSON.stringify({ baseUrl, checks, status: 'ok' }, null, 2))
