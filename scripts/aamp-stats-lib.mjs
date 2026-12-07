export const STATS_VERSION = '0.1.0'

export const ENVELOPE_PROPERTIES = ['id', 'receivedAt', 'messageId', 'from', 'to', 'header:X-AAMP-Intent']

const ENVELOPE_KEYS = new Set(ENVELOPE_PROPERTIES)

export function utcDay(iso) {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  return new Date(time).toISOString().slice(0, 10)
}

export function utcHour(iso) {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  return new Date(time).getUTCHours()
}

export function isStatsRequestPath(url = '/') {
  const path = String(url).split('?')[0]
  return path === '/stats' || path.startsWith('/stats/')
}

export function utcYesterday(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10)
}

export function addUtcDays(day, delta) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) throw new Error('日期必须是 UTC 的 YYYY-MM-DD。')
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + delta)).toISOString().slice(0, 10)
}

export function normalizeAddress(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return null
  return email
}

export function assertEnvelopeShape(email) {
  if (email === null || typeof email !== 'object') throw new Error('信封记录无效。')
  for (const key of Object.keys(email)) {
    if (!ENVELOPE_KEYS.has(key)) throw new Error(`信封以外的字段被返回：${key}`)
  }
}

export function copyFromEmail(email, accountEmail) {
  assertEnvelopeShape(email)
  return {
    accountEmail,
    receivedAt: email.receivedAt,
    messageId: email.messageId,
    from: email.from,
    to: email.to,
  }
}

function addressList(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const email = normalizeAddress(typeof item === 'string' ? item : item?.email || item?.address)
    if (email && !out.includes(email)) out.push(email)
  }
  return out
}

function messageKey(copy, index) {
  const raw = Array.isArray(copy.messageId) ? copy.messageId[0] : copy.messageId
  if (typeof raw === 'string' && raw.trim()) return `id:${raw.trim()}`
  return `missing-id:${index}`
}

function dayBucket(days, day) {
  let bucket = days.get(day)
  if (!bucket) {
    bucket = { received: new Map(), sent: new Map(), pairs: new Map(), hours: new Map() }
    days.set(day, bucket)
  }
  return bucket
}

function addPair(bucket, left, right, kind) {
  if (!left || !right || left === right) return
  const [a, b] = left < right ? [left, right] : [right, left]
  const key = `${a}\n${b}`
  const existing = bucket.pairs.get(key)
  if (existing) {
    existing.messages += 1
    if (kind === 'group') existing.kind = 'group'
    return
  }
  bucket.pairs.set(key, { a, b, kind, messages: 1 })
}

export function aggregateStats(accounts, copies) {
  const registry = new Map()
  for (const account of accounts || []) {
    const email = normalizeAddress(account.email)
    if (!email) continue
    const kind = account.kind === 'group' || account.kind === 'list' ? account.kind : 'user'
    registry.set(email, {
      email,
      kind,
      createdAt: typeof account.createdAt === 'string' ? account.createdAt : null,
    })
  }
  const special = new Set([...registry.values()].filter(account => account.kind !== 'user').map(account => account.email))
  const messages = new Map()
  let dropped = 0
  for (let index = 0; index < (copies || []).length; index += 1) {
    const copy = copies[index]
    const day = utcDay(copy?.receivedAt)
    const hour = utcHour(copy?.receivedAt)
    if (day === null || hour === null) {
      dropped += 1
      continue
    }
    const key = messageKey(copy, index)
    let message = messages.get(key)
    const receivedAt = Date.parse(copy.receivedAt)
    if (!message) {
      message = { day, hour, receivedAt, from: new Set(), to: new Set(), mailboxes: [] }
      messages.set(key, message)
    } else if (receivedAt < message.receivedAt) {
      message.receivedAt = receivedAt
      message.day = day
      message.hour = hour
    }
    for (const email of addressList(copy.from)) message.from.add(email)
    for (const email of addressList(copy.to)) message.to.add(email)
    const owner = normalizeAddress(copy.accountEmail)
    if (owner) message.mailboxes.push(owner)
  }

  const days = new Map()
  for (const message of messages.values()) {
    const bucket = dayBucket(days, message.day)
    bucket.hours.set(message.hour, (bucket.hours.get(message.hour) || 0) + 1)
    for (const owner of message.mailboxes) bucket.received.set(owner, (bucket.received.get(owner) || 0) + 1)
    for (const sender of message.from) bucket.sent.set(sender, (bucket.sent.get(sender) || 0) + 1)
    const endpoints = [...new Set([...message.from, ...message.to])]
    const groups = endpoints.filter(email => special.has(email))
    if (groups.length > 0) {
      const others = endpoints.filter(email => !special.has(email))
      if (others.length === 0) {
        for (let i = 0; i < groups.length; i += 1) {
          for (let j = i + 1; j < groups.length; j += 1) addPair(bucket, groups[i], groups[j], 'group')
        }
      } else {
        for (const group of groups) {
          for (const other of others) addPair(bucket, other, group, 'group')
        }
      }
    } else {
      for (const sender of message.from) {
        for (const recipient of message.to) addPair(bucket, sender, recipient, 'person')
      }
    }
  }

  return {
    accounts: [...registry.values()],
    days: [...days.entries()].map(([day, bucket]) => ({
      day,
      received: [...bucket.received].map(([email, count]) => ({ email, count })),
      sent: [...bucket.sent].map(([email, count]) => ({ email, count })),
      pairs: [...bucket.pairs.values()],
      hours: [...bucket.hours].map(([hour, count]) => ({ hour, messages: count })),
    })),
    messages: messages.size,
    dropped,
  }
}

export function topPairs(pairs, kind, limit) {
  return pairs
    .filter(pair => pair.kind === kind)
    .sort((left, right) => right.messages - left.messages || left.a.localeCompare(right.a) || left.b.localeCompare(right.b))
    .slice(0, limit)
}

export function peakHour(hours) {
  let best = null
  for (const item of hours) {
    if (item.messages <= 0) continue
    if (!best || item.messages > best.messages || (item.messages === best.messages && item.hour < best.hour)) best = item
  }
  return best
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function listItems(items, empty) {
  if (items.length === 0) return `<p>${escapeHtml(empty)}</p>`
  return `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>`
}

export function renderStatsPage(report) {
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const found = report.hours.find(item => item.hour === hour)
    return `<tr><td>${String(hour).padStart(2, '0')}</td><td>${found ? found.messages : 0}</td></tr>`
  }).join('')
  const accountRows = report.accounts.length === 0
    ? '<tr><td colspan="4">这一天没有收发。</td></tr>'
    : report.accounts.map(account => `<tr><td>${escapeHtml(account.email)}</td><td>${escapeHtml(account.kind)}</td><td>${account.received}</td><td>${account.sent}</td></tr>`).join('')
  const pairItems = pairs => pairs.map(pair => `${escapeHtml(pair.a)} ↔ ${escapeHtml(pair.b)}：${pair.messages}`)
  const silentItems = report.silent.map(account => `${escapeHtml(account.email)}（${escapeHtml(account.kind)}）`)
  const diffItems = items => items.map(item => escapeHtml(item))
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AAMP 统计</title>
<style>
body { font-family: sans-serif; margin: 2rem; line-height: 1.45; color: #17202a; }
table { border-collapse: collapse; margin: 0.5rem 0 1.5rem; }
td, th { border: 1px solid #c5ced6; padding: 0.3rem 0.6rem; text-align: left; }
.note { background: #f4f7f8; padding: 0.8rem 1rem; }
</style>
</head>
<body>
<h1>AAMP 统计</h1>
<p class="note">本页只显示计数和地址，没有邮件正文、标题或附件。日切是 <strong>UTC 日</strong>。CST = UTC+8；UTC 16:00 之后的邮件会计入下一个 CST 日。CST 视图本周不做。数据不来自 /register/api/directory。</p>
<form method="get">
<label>UTC 日 <input name="day" value="${escapeHtml(report.day)}"></label>
<label>Top <input name="limit" value="${report.limit}" size="3"></label>
<button type="submit">查看</button>
</form>
<p>采集时间 ${escapeHtml(report.collectedAt || '尚未采集')}。版本 ${escapeHtml(report.version)}。库内日期 ${escapeHtml(report.storedFrom || '—')} 至 ${escapeHtml(report.storedTo || '—')}。</p>
<h2>1. 这一天有多少账号收过 / 发过</h2>
<ul>
<li>收过消息的注册账号：${report.question.receivedAccounts}</li>
<li>发过消息的注册账号：${report.question.sentAccounts}</li>
<li>日活（收或发）：${report.question.activeAccounts}</li>
<li>收件副本：${report.question.receivedCopies}</li>
<li>去重消息：${report.question.messages}</li>
</ul>
<table>
<thead><tr><th>地址</th><th>类型</th><th>收（副本）</th><th>发（去重消息）</th></tr></thead>
<tbody>${accountRows}</tbody>
</table>
<h2>2. Top 交流 pair</h2>
<h3>个人</h3>
${listItems(pairItems(report.pairs.person), '没有个人 pair。')}
<h3>组地址（不按成员拆开）</h3>
${listItems(pairItems(report.pairs.group), '没有组地址 pair。')}
<h2>3. 注册了但零流量</h2>
${listItems(silentItems, '没有零流量账号。')}
<h2>派生</h2>
<p>注册账号：个人 ${report.registry.user}，组 ${report.registry.group}，列表 ${report.registry.list}。其中 createdAt 落在这个 UTC 日的有 ${report.registry.createdOnDay} 个。</p>
<p>收发峰值小时（UTC，按去重消息）：${report.peakHour ? `${String(report.peakHour.hour).padStart(2, '0')}:00 ，${report.peakHour.messages} 封` : '这一天没有消息。'}</p>
<table>
<thead><tr><th>UTC 小时</th><th>去重消息</th></tr></thead>
<tbody>${hours}</tbody>
</table>
<h3>注册表与当日活跃的差集</h3>
<p>注册了但当天没活跃：</p>
${listItems(diffItems(report.diff.registeredNotActive), '没有。')}
<p>当天出现在信封里、但不在注册表：</p>
${listItems(diffItems(report.diff.activeNotRegistered), '没有。')}
<h3>注册表快照差集</h3>
<p>${escapeHtml(report.diff.snapshotNote)}</p>
<p>相对上一份快照新增：</p>
${listItems(diffItems(report.diff.snapshotAdded), '没有。')}
<p>相对上一份快照消失：</p>
${listItems(diffItems(report.diff.snapshotRemoved), '没有。')}
<p>取数字段：receivedAt、messageId、from、to、header:X-AAMP-Intent。id 只用于分页，不入库。停用账号没有字段；上面的消失名单只表示注册表快照差集。</p>
</body>
</html>`
}
