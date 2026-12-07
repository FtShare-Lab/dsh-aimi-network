import { chmodSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { addUtcDays, peakHour, topPairs } from './aamp-stats-lib.mjs'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  email TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS account_days (
  day TEXT NOT NULL,
  email TEXT NOT NULL,
  received INTEGER NOT NULL,
  sent INTEGER NOT NULL,
  PRIMARY KEY (day, email)
);
CREATE TABLE IF NOT EXISTS pairs (
  day TEXT NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  kind TEXT NOT NULL,
  messages INTEGER NOT NULL,
  PRIMARY KEY (day, a, b)
);
CREATE TABLE IF NOT EXISTS hours (
  day TEXT NOT NULL,
  hour INTEGER NOT NULL,
  messages INTEGER NOT NULL,
  PRIMARY KEY (day, hour)
);
CREATE TABLE IF NOT EXISTS snapshots (
  day TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL,
  PRIMARY KEY (day, email)
);
`

export function openStatsDb(file) {
  const db = new DatabaseSync(file)
  db.exec(SCHEMA)
  chmodSync(file, 0o600)
  return db
}

function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

export function replaceAggregate(db, stats, { collectedAt, snapshotDay, version }) {
  const cutoff = addUtcDays(snapshotDay, -90)
  const deleteAccountDay = db.prepare('DELETE FROM account_days WHERE day = ?')
  const deletePairs = db.prepare('DELETE FROM pairs WHERE day = ?')
  const deleteHours = db.prepare('DELETE FROM hours WHERE day = ?')
  const insertAccountDay = db.prepare('INSERT INTO account_days (day, email, received, sent) VALUES (?, ?, ?, ?)')
  const insertPair = db.prepare('INSERT INTO pairs (day, a, b, kind, messages) VALUES (?, ?, ?, ?, ?)')
  const insertHour = db.prepare('INSERT INTO hours (day, hour, messages) VALUES (?, ?, ?)')
  const insertAccount = db.prepare('INSERT INTO accounts (email, kind, created_at) VALUES (?, ?, ?)')
  const insertSnapshot = db.prepare('INSERT INTO snapshots (day, email, kind) VALUES (?, ?, ?)')
  db.exec('BEGIN')
  try {
    for (const day of stats.days) {
      deleteAccountDay.run(day.day)
      deletePairs.run(day.day)
      deleteHours.run(day.day)
      const rows = new Map()
      for (const item of day.received) rows.set(item.email, { received: item.count, sent: 0 })
      for (const item of day.sent) {
        const row = rows.get(item.email) || { received: 0, sent: 0 }
        row.sent = item.count
        rows.set(item.email, row)
      }
      for (const [email, row] of rows) insertAccountDay.run(day.day, email, row.received, row.sent)
      for (const pair of day.pairs) insertPair.run(day.day, pair.a, pair.b, pair.kind, pair.messages)
      for (const hour of day.hours) insertHour.run(day.day, hour.hour, hour.messages)
    }
    for (const table of ['account_days', 'pairs', 'hours', 'snapshots']) {
      db.prepare(`DELETE FROM ${table} WHERE day < ?`).run(cutoff)
    }
    db.exec('DELETE FROM accounts')
    for (const account of stats.accounts) insertAccount.run(account.email, account.kind, account.createdAt)
    db.prepare('DELETE FROM snapshots WHERE day = ?').run(snapshotDay)
    for (const account of stats.accounts) insertSnapshot.run(snapshotDay, account.email, account.kind)
    setMeta(db, 'collected_at', collectedAt)
    setMeta(db, 'version', version)
    setMeta(db, 'messages', String(stats.messages))
    setMeta(db, 'dropped', String(stats.dropped))
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function metaValue(db, key) {
  return db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? null
}

export function buildReport(db, day, limit) {
  const accounts = db.prepare('SELECT email, kind, created_at AS createdAt FROM accounts ORDER BY email').all()
  const registry = new Set(accounts.map(account => account.email))
  const dayRows = db.prepare('SELECT email, received, sent FROM account_days WHERE day = ?').all(day)
  const byEmail = new Map(dayRows.map(row => [row.email, row]))
  const totals = db.prepare('SELECT COALESCE(SUM(received), 0) AS received FROM account_days WHERE day = ?').get(day)
  const messageTotals = db.prepare('SELECT COALESCE(SUM(messages), 0) AS messages FROM hours WHERE day = ?').get(day)
  const pairs = db.prepare('SELECT a, b, kind, messages FROM pairs WHERE day = ?').all(day)
  const hours = db.prepare('SELECT hour, messages FROM hours WHERE day = ? ORDER BY hour').all(day)
  const receivedAccounts = [...registry].filter(email => (byEmail.get(email)?.received || 0) > 0)
  const sentAccounts = [...registry].filter(email => (byEmail.get(email)?.sent || 0) > 0)
  const paired = new Set()
  for (const pair of pairs) {
    if (registry.has(pair.a)) paired.add(pair.a)
    if (registry.has(pair.b)) paired.add(pair.b)
  }
  const activeRegistry = [...new Set([...receivedAccounts, ...sentAccounts, ...paired])]
  const traffic = new Set(db.prepare(`
    SELECT email FROM account_days WHERE received > 0 OR sent > 0
    UNION SELECT a AS email FROM pairs
    UNION SELECT b AS email FROM pairs
  `).all().map(row => row.email))
  const silent = accounts.filter(account => !traffic.has(account.email))
  const range = db.prepare('SELECT MIN(day) AS storedFrom, MAX(day) AS storedTo FROM account_days').get()
  const snapshotDays = db.prepare('SELECT DISTINCT day FROM snapshots ORDER BY day DESC LIMIT 2').all().map(row => row.day)
  const currentSnapshot = new Set(db.prepare('SELECT email FROM snapshots WHERE day = ?').all(snapshotDays[0] || '').map(row => row.email))
  const previousSnapshot = new Set(snapshotDays[1] ? db.prepare('SELECT email FROM snapshots WHERE day = ?').all(snapshotDays[1]).map(row => row.email) : [])
  const seen = new Set(dayRows.map(row => row.email))
  for (const pair of pairs) {
    seen.add(pair.a)
    seen.add(pair.b)
  }
  const snapshotNote = snapshotDays.length < 2
    ? '缺：尚无前一日快照。账号对象没有停用字段，消失名单要等下次日更才能比较。'
    : `比较 ${snapshotDays[1]} 与 ${snapshotDays[0]} 的注册表快照。这不是停用标志，只表示账号从列表里出现或消失。`
  return {
    version: metaValue(db, 'version'),
    day,
    limit,
    collectedAt: metaValue(db, 'collected_at'),
    storedFrom: range.storedFrom,
    storedTo: range.storedTo,
    question: {
      receivedAccounts: receivedAccounts.length,
      sentAccounts: sentAccounts.length,
      activeAccounts: activeRegistry.length,
      receivedCopies: totals.received,
      messages: messageTotals.messages,
    },
    accounts: activeRegistry
      .map(email => ({
        email,
        kind: accounts.find(account => account.email === email)?.kind || 'user',
        received: byEmail.get(email)?.received || 0,
        sent: byEmail.get(email)?.sent || 0,
      }))
      .sort((left, right) => (right.received + right.sent) - (left.received + left.sent) || left.email.localeCompare(right.email)),
    pairs: {
      person: topPairs(pairs, 'person', limit),
      group: topPairs(pairs, 'group', limit),
    },
    silent,
    peakHour: peakHour(hours),
    hours,
    registry: {
      user: accounts.filter(account => account.kind === 'user').length,
      group: accounts.filter(account => account.kind === 'group').length,
      list: accounts.filter(account => account.kind === 'list').length,
      createdOnDay: accounts.filter(account => account.createdAt?.slice(0, 10) === day).length,
    },
    diff: {
      registeredNotActive: [...registry].filter(email => !activeRegistry.includes(email)).sort(),
      activeNotRegistered: [...seen].filter(email => !registry.has(email)).sort(),
      snapshotAdded: snapshotDays[1] ? [...currentSnapshot].filter(email => !previousSnapshot.has(email)).sort() : [],
      snapshotRemoved: snapshotDays[1] ? [...previousSnapshot].filter(email => !currentSnapshot.has(email)).sort() : [],
      snapshotNote,
    },
  }
}
