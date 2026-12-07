export interface JmapIdentity {
  username: string
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

/**
 * Verify the mailbox identity reported by a password authenticated JMAP
 * session. SMTP authentication alone does not prove that an entered address
 * is the account that owns the credentials because providers may allow aliases.
 */
export async function verifyJmapMailboxIdentity(
  baseUrl: string,
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<JmapIdentity> {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/.well-known/jmap`
  const response = await fetchImpl(endpoint, {
    headers: {
      authorization: `Basic ${Buffer.from(`${email}:${password}`).toString('base64')}`,
      accept: 'application/json',
    },
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new Error(`JMAP identity verification failed: HTTP ${response.status}`)
  const username = typeof payload.username === 'string' ? payload.username.trim() : ''
  if (!username) throw new Error('JMAP session did not return the authenticated mailbox identity')
  if (normalizeEmail(username) !== normalizeEmail(email)) {
    throw new Error(`Mailbox address does not match the authenticated JMAP identity (${username})`)
  }
  return { username }
}
