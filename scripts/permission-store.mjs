import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { dirname, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const COOKIE_NAME = 'ami_permissions_token'

function hashPassword(password, salt) {
  return createHash('sha256').update(`${salt}:${password}`).digest('hex')
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && timingSafeEqual(a, b)
}

function tokenFor(secret, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${signature}`
}

function readCookie(request, name) {
  const cookies = String(request.headers?.cookie || '').split(';')
  const item = cookies.find(value => value.trim().startsWith(`${name}=`))
  return item ? decodeURIComponent(item.trim().slice(name.length + 1)) : ''
}

export function permissionCookieName() {
  return COOKIE_NAME
}

export function createPermissionStore(options = {}) {
  const path = options.path || process.env.AMI_PERMISSION_STORE || join(process.env.MAIL_RUNTIME_DIR || process.cwd(), 'permissions.json')
  const configuredTokenSecret = options.tokenSecret || process.env.AMI_PERMISSION_TOKEN_SECRET || ''
  let state
  let loaded

  async function load() {
    if (loaded) return loaded
    loaded = (async () => {
      try {
        state = JSON.parse(await readFile(path, 'utf8'))
      } catch {
        const salt = randomBytes(16).toString('hex')
        state = { passwordSalt: salt, passwordHash: hashPassword(options.initialPassword || process.env.AMI_PERMISSION_ADMIN_PASSWORD || 'aimi', salt), tokenSecret: configuredTokenSecret || randomBytes(32).toString('hex'), grants: [] }
        await save()
      }
      if (!state || typeof state !== 'object') throw new Error('权限配置文件无效。')
      if (!Array.isArray(state.grants)) state.grants = []
      if (typeof state.tokenSecret !== 'string' || state.tokenSecret.length < 16) {
        state.tokenSecret = configuredTokenSecret || randomBytes(32).toString('hex')
        await save()
      }
      return state
    })()
    return loaded
  }

  async function save() {
    await mkdir(dirname(path), { recursive: true })
    const temporary = `${path}.${process.pid}.tmp`
    await writeFile(temporary, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 })
    const { rename } = await import('node:fs/promises')
    await rename(temporary, path)
  }

  async function authenticate(password) {
    const current = await load()
    return typeof password === 'string' && constantTimeEqual(hashPassword(password, current.passwordSalt), current.passwordHash)
  }

  async function resetPassword(password = 'aimi') {
    const current = await load()
    current.passwordHash = hashPassword(password, current.passwordSalt)
    await save()
  }

  async function issueToken() {
    const current = await load()
    return tokenFor(current.tokenSecret, { role: 'admin', exp: Date.now() + 12 * 60 * 60 * 1000 })
  }

  async function isAdminRequest(request) {
    const current = await load()
    const token = readCookie(request, COOKIE_NAME) || String(request.headers?.authorization || '').replace(/^Bearer\s+/i, '')
    if (!token) return false
    const [body, signature] = token.split('.')
    if (!body || !signature || !constantTimeEqual(createHmac('sha256', current.tokenSecret).update(body).digest('base64url'), signature)) return false
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
      return payload.role === 'admin' && Number(payload.exp) > Date.now()
    } catch {
      return false
    }
  }

  async function list() {
    const current = await load()
    return current.grants.map(item => ({ ...item }))
  }

  async function upsert(input) {
    const current = await load()
    const subjectEmail = String(input.subjectEmail || '').trim().toLowerCase()
    const targetGroupId = String(input.targetGroupId || '').trim()
    if (!subjectEmail || !subjectEmail.includes('@') || !targetGroupId) throw new Error('用户邮箱和目标分组不能为空。')
    const existing = current.grants.find(item => item.subjectEmail === subjectEmail && item.targetGroupId === targetGroupId)
    const now = new Date().toISOString()
    const value = {
      ...(existing || { createdAt: now }),
      subjectEmail,
      targetGroupId,
      conversation: Boolean(input.conversation),
      memory: Boolean(input.memory),
      enabled: input.enabled !== false,
      updatedAt: now,
    }
    if (existing) Object.assign(existing, value)
    else current.grants.push(value)
    await save()
    return { ...value }
  }

  async function remove(subjectEmail, targetGroupId) {
    const current = await load()
    const before = current.grants.length
    current.grants = current.grants.filter(item => !(item.subjectEmail === String(subjectEmail).trim().toLowerCase() && item.targetGroupId === String(targetGroupId).trim()))
    if (current.grants.length !== before) await save()
    return before !== current.grants.length
  }

  async function allows(subjectEmail, targetGroupId, kind) {
    const current = await load()
    const item = current.grants.find(value => value.enabled !== false && value.subjectEmail === String(subjectEmail).trim().toLowerCase() && value.targetGroupId === String(targetGroupId).trim())
    return Boolean(item && (kind === 'conversation' ? item.conversation : kind === 'memory' ? item.memory : false))
  }

  return { path, load, save, authenticate, resetPassword, issueToken, isAdminRequest, list, upsert, remove, allows }
}
