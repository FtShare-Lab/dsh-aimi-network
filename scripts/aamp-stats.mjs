import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  ENVELOPE_PROPERTIES,
  STATS_VERSION,
  addUtcDays,
  aggregateStats,
  copyFromEmail,
  renderStatsPage,
  utcDay,
  utcYesterday,
} from './aamp-stats-lib.mjs'
import { buildReport, openStatsDb, replaceAggregate } from './aamp-stats-store.mjs'

function send(response, status, body, contentType) {
  response.writeHead(status, {
    'content-type': contentType,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
    'referrer-policy': 'no-referrer',
  })
  response.end(body)
}

export function createStatsServer({ db }) {
  const server = createServer((request, response) => {
    const remote = request.socket?.remoteAddress || '-'
    if (request.method !== 'GET') {
      console.log(`${remote} ${request.method} 405`)
      send(response, 405, '只允许 GET。', 'text/plain; charset=utf-8')
      return
    }
    const url = new URL(request.url || '/', 'http://stats.local')
    const page = url.pathname === '/' || url.pathname === '/stats' || url.pathname === '/stats/'
    const reportPath = url.pathname === '/api/report' || url.pathname === '/stats/api/report'
    if (!page && !reportPath) {
      console.log(`${remote} GET 404`)
      send(response, 404, '没有这个页面。', 'text/plain; charset=utf-8')
      return
    }
    try {
      const requested = url.searchParams.get('day')
      const day = /^\d{4}-\d{2}-\d{2}$/.test(requested || '') ? requested : utcYesterday()
      const limit = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get('limit') || '10', 10) || 10))
      const report = buildReport(db, day, limit)
      console.log(`${remote} GET 200`)
      if (reportPath) send(response, 200, JSON.stringify(report), 'application/json; charset=utf-8')
      else send(response, 200, renderStatsPage(report), 'text/html; charset=utf-8')
    } catch {
      console.log(`${remote} GET 500`)
      send(response, 500, '统计暂时不可用。', 'text/plain; charset=utf-8')
    }
  })
  server.on('connection', socket => socket.setNoDelay(true))
  return server
}

async function jmapCall(baseUrl, authorization, method, args) {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/jmap/`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify({
      using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
      methodCalls: [[method, args, '0']],
    }),
  })
  if (!response.ok) throw new Error(`JMAP HTTP ${response.status}`)
  const body = await response.json()
  const row = body?.methodResponses?.[0]
  if (!Array.isArray(row) || row[0] === 'error' || row[1]?.type) throw new Error(`JMAP ${method} 失败`)
  return row[1]
}

function accountKind(account) {
  if (account?.['@type'] === 'Group' || account?.type === 'group') return 'group'
  return 'user'
}

export async function collectEnvelope(baseUrl, authorization) {
  const sessionResponse = await fetch(`${baseUrl.replace(/\/$/, '')}/jmap/session`, {
    headers: { authorization },
  })
  if (!sessionResponse.ok) throw new Error(`JMAP 会话 HTTP ${sessionResponse.status}`)
  const session = await sessionResponse.json()
  const adminId = session.primaryAccounts?.['urn:ietf:params:jmap:mail']
  if (typeof adminId !== 'string') throw new Error('无法确定管理账号。')
  const listed = await jmapCall(baseUrl, authorization, 'x:Account/get', { accountId: adminId, ids: null })
  const lists = await jmapCall(baseUrl, authorization, 'x:MailingList/get', { accountId: adminId, ids: null })
  const accounts = []
  const targets = []
  for (const account of listed.list || []) {
    if (typeof account.emailAddress !== 'string' || typeof account.id !== 'string') continue
    accounts.push({ email: account.emailAddress, kind: accountKind(account), createdAt: account.createdAt || null })
    targets.push({ id: account.id, email: account.emailAddress })
  }
  for (const list of lists.list || []) {
    if (typeof list.emailAddress !== 'string') continue
    accounts.push({ email: list.emailAddress, kind: 'list', createdAt: list.createdAt || null })
    if (typeof list.id === 'string') targets.push({ id: list.id, email: list.emailAddress })
  }
  const copies = []
  for (const target of targets) {
    let position = 0
    for (;;) {
      const queried = await jmapCall(baseUrl, authorization, 'Email/query', {
        accountId: target.id,
        position,
        limit: 200,
        sort: [{ property: 'receivedAt', isAscending: true }],
      })
      const ids = Array.isArray(queried.ids) ? queried.ids : []
      for (let index = 0; index < ids.length; index += 50) {
        const got = await jmapCall(baseUrl, authorization, 'Email/get', {
          accountId: target.id,
          ids: ids.slice(index, index + 50),
          properties: ENVELOPE_PROPERTIES,
        })
        for (const email of got.list || []) copies.push(copyFromEmail(email, target.email))
      }
      if (ids.length < 200) break
      position += ids.length
    }
  }
  return aggregateStats(accounts, copies)
}

export async function collectOnce(options) {
  const authorization = `Basic ${Buffer.from(`${options.adminUser}:${options.adminPassword}`).toString('base64')}`
  const stats = await collectEnvelope(options.baseUrl, authorization)
  const collectedAt = new Date().toISOString()
  replaceAggregate(options.db, stats, {
    collectedAt,
    snapshotDay: utcDay(collectedAt),
    version: STATS_VERSION,
  })
  return { collectedAt, messages: stats.messages, dropped: stats.dropped, days: stats.days.length }
}

function msUntilUtc(hour, minute, now = new Date()) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0))
  if (next <= now) return next.getTime() + 24 * 60 * 60 * 1000 - now.getTime()
  return next.getTime() - now.getTime()
}

export function statsConfig(env = process.env) {
  const root = env.AAMP_STATS_ROOT || path.join(homedir(), 'ami2/scratch/aamp-stats')
  return {
    root,
    dbFile: path.join(root, 'stats.sqlite'),
    host: env.AAMP_STATS_HOST || '0.0.0.0',
    port: Number.parseInt(env.AAMP_STATS_PORT || '8115', 10),
    baseUrl: env.AMI_STALWART_BASE_URL || 'http://127.0.0.1:8100',
    adminUser: env.AMI_STALWART_ADMIN_USER,
    adminPassword: env.AMI_STALWART_ADMIN_PASSWORD,
  }
}

async function serve(config) {
  if (!config.adminUser || !config.adminPassword) throw new Error('缺少 Stalwart 管理凭据。')
  mkdirSync(config.root, { recursive: true, mode: 0o700 })
  const db = openStatsDb(config.dbFile)
  let collecting = false
  const run = async () => {
    if (collecting) return
    collecting = true
    try {
      const result = await collectOnce({ ...config, db })
      console.log(`collected messages=${result.messages} days=${result.days} dropped=${result.dropped}`)
    } catch (error) {
      console.error(`collect failed: ${error instanceof Error ? error.message : 'unknown'}`)
    } finally {
      collecting = false
    }
  }
  await run()
  const server = createStatsServer({ db })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.port, config.host, resolve)
  })
  console.log(`listening http://${config.host}:${config.port}/`)
  const schedule = () => {
    const delay = msUntilUtc(0, 15)
    setTimeout(async () => {
      await run()
      schedule()
    }, delay).unref?.()
  }
  schedule()
  await new Promise(() => {})
}

const command = process.argv[2]
if (command === 'collect' || command === 'serve') {
  const config = statsConfig()
  const action = command === 'collect'
    ? (async () => {
      if (!config.adminUser || !config.adminPassword) throw new Error('缺少 Stalwart 管理凭据。')
      mkdirSync(config.root, { recursive: true, mode: 0o700 })
      const db = openStatsDb(config.dbFile)
      const result = await collectOnce({ ...config, db })
      console.log(`collected messages=${result.messages} days=${result.days} dropped=${result.dropped}`)
    })()
    : serve(config)
  action.catch(error => {
    console.error(error instanceof Error ? error.message : '统计服务启动失败。')
    process.exitCode = 1
  })
}

export { addUtcDays }
