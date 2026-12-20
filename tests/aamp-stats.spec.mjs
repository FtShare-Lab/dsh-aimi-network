import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStatsServer } from '../scripts/aamp-stats.mjs'
import {
  aggregateStats,
  copyFromEmail,
  isStatsRequestPath,
  renderStatsPage,
  utcYesterday,
} from '../scripts/aamp-stats-lib.mjs'
import { buildReport, openStatsDb, replaceAggregate } from '../scripts/aamp-stats-store.mjs'

const accounts = [
  { email: 'alice@example.com', kind: 'user', createdAt: '2026-10-18T00:00:00Z' },
  { email: 'bob@example.com', kind: 'user', createdAt: '2026-10-18T00:00:00Z' },
  { email: 'carol@example.com', kind: 'user', createdAt: '2026-10-18T00:00:00Z' },
  { email: 'dave@example.com', kind: 'user', createdAt: '2026-10-25T00:00:00Z' },
  { email: 'list-alpha@example.com', kind: 'list', createdAt: '2026-10-19T00:00:00Z' },
  { email: 'team-alpha@example.com', kind: 'group', createdAt: '2026-10-19T00:00:00Z' },
]

function fanout() {
  return ['bob@example.com', 'carol@example.com'].map(accountEmail => ({
    accountEmail,
    receivedAt: '2026-10-25T01:00:00Z',
    messageId: '<list-1>',
    from: [{ name: '机密标题', email: 'Alice@Example.com' }],
    to: [{ email: 'list-alpha@example.com' }],
    subject: '不应出现',
    textBody: '正文',
  }))
}

describe('AAMP stats aggregate', () => {
  it('keeps a list delivery as one group pair and still counts each inbox copy', () => {
    const stats = aggregateStats(accounts, [
      ...fanout(),
      {
        accountEmail: 'alice@example.com',
        receivedAt: '2026-10-25T15:30:00Z',
        messageId: '<direct-1>',
        from: ['bob@example.com'],
        to: ['alice@example.com'],
      },
      {
        accountEmail: 'bob@example.com',
        receivedAt: '2026-10-24T23:30:00Z',
        messageId: '<previous>',
        from: ['alice@example.com'],
        to: ['bob@example.com'],
      },
    ])
    const day = stats.days.find(item => item.day === '2026-10-25')
    expect(day.pairs).toEqual([
      { a: 'alice@example.com', b: 'list-alpha@example.com', kind: 'group', messages: 1 },
      { a: 'alice@example.com', b: 'bob@example.com', kind: 'person', messages: 1 },
    ])
    expect(day.received).toEqual(expect.arrayContaining([
      { email: 'bob@example.com', count: 1 },
      { email: 'carol@example.com', count: 1 },
      { email: 'alice@example.com', count: 1 },
    ]))
    expect(day.sent).toEqual(expect.arrayContaining([
      { email: 'alice@example.com', count: 1 },
      { email: 'bob@example.com', count: 1 },
    ]))
    expect(day.hours).toEqual(expect.arrayContaining([{ hour: 1, messages: 1 }, { hour: 15, messages: 1 }]))
    expect(JSON.stringify(stats)).not.toContain('机密标题')
    expect(JSON.stringify(stats)).not.toContain('正文')
    expect(JSON.stringify(stats)).not.toContain('不应出现')
  })

  it('does not merge copies that have no message id', () => {
    const stats = aggregateStats(accounts, [
      { accountEmail: 'bob@example.com', receivedAt: '2026-10-25T02:00:00Z', from: ['alice@example.com'], to: ['bob@example.com'] },
      { accountEmail: 'carol@example.com', receivedAt: '2026-10-25T03:00:00Z', from: ['alice@example.com'], to: ['carol@example.com'] },
    ])
    expect(stats.messages).toBe(2)
    expect(stats.days[0].sent).toEqual([{ email: 'alice@example.com', count: 2 }])
  })

  it('rejects an email object that carries content fields', () => {
    expect(() => copyFromEmail({ id: '1', subject: '标题', receivedAt: '2026-10-25T00:00:00Z' }, 'bob@example.com')).toThrow(/subject/)
  })

  it('uses the previous UTC date', () => {
    expect(utcYesterday(new Date('2026-10-26T00:30:00Z'))).toBe('2026-10-25')
    expect(utcYesterday(new Date('2026-10-26T16:30:00Z'))).toBe('2026-10-25')
  })
})

describe('AAMP stats store and page', { timeout: 15000 }, () => {
  const directories = []
  afterEach(() => {
    directories.splice(0)
  })

  function database() {
    const directory = mkdtempSync(path.join(tmpdir(), 'aamp-stats-'))
    directories.push(directory)
    return openStatsDb(path.join(directory, 'stats.sqlite'))
  }

  it('answers the three checks and renders no message content', () => {
    const db = database()
    const stats = aggregateStats(accounts, fanout())
    replaceAggregate(db, stats, { collectedAt: '2026-10-26T00:20:00Z', snapshotDay: '2026-10-26', version: '0.1.0' })
    const report = buildReport(db, '2026-10-25', 10)
    expect(report.question.receivedAccounts).toBe(2)
    expect(report.question.sentAccounts).toBe(1)
    expect(report.pairs.group[0]).toEqual({ a: 'alice@example.com', b: 'list-alpha@example.com', kind: 'group', messages: 1 })
    expect(report.pairs.person).toEqual([])
    expect(report.silent.map(account => account.email)).toEqual([
      'dave@example.com',
      'team-alpha@example.com',
    ])
    expect(report.question.activeAccounts).toBe(4)
    expect(report.registry.createdOnDay).toBe(1)
    expect(report.peakHour).toEqual({ hour: 1, messages: 1 })
    expect(report.diff.snapshotNote).toContain('尚无前一日快照')
    const page = renderStatsPage({ ...report, version: '0.1.0', limit: 10 })
    expect(page).toContain('UTC 日')
    expect(page).toContain('CST = UTC+8')
    expect(page).not.toContain('机密标题')
    expect(page).not.toContain('subject')
    expect(page).not.toContain('textBody')
    expect(page).not.toContain('attachments')
  })

  it('keeps an older stored day that is absent from a later scan', () => {
    const db = database()
    const first = aggregateStats(accounts, [
      { accountEmail: 'bob@example.com', receivedAt: '2026-10-20T01:00:00Z', messageId: '<old>', from: ['alice@example.com'], to: ['bob@example.com'] },
    ])
    replaceAggregate(db, first, { collectedAt: '2026-10-21T00:00:00Z', snapshotDay: '2026-10-21', version: '0.1.0' })
    const second = aggregateStats(accounts, fanout())
    replaceAggregate(db, second, { collectedAt: '2026-10-26T00:00:00Z', snapshotDay: '2026-10-26', version: '0.1.0' })
    expect(buildReport(db, '2026-10-20', 10).question.messages).toBe(1)
    expect(buildReport(db, '2026-10-26', 10).diff.snapshotRemoved).toEqual([])
    expect(buildReport(db, '2026-10-26', 10).diff.snapshotNote).toContain('2026-10-21')
  })
})

describe('AAMP stats page', { timeout: 15000 }, () => {
  it('recognizes only the stats path mounted on the mail proxy', () => {
    expect(isStatsRequestPath('/stats')).toBe(true)
    expect(isStatsRequestPath('/stats/')).toBe(true)
    expect(isStatsRequestPath('/stats?day=2026-10-25')).toBe(true)
    expect(isStatsRequestPath('/register/api/directory')).toBe(false)
    expect(isStatsRequestPath('/statistics')).toBe(false)
  })

  it('serves anonymous requests and only counts', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'aamp-http-'))
    const db = openStatsDb(path.join(directory, 'stats.sqlite'))
    replaceAggregate(db, aggregateStats(accounts, fanout()), {
      collectedAt: '2026-10-26T00:20:00Z',
      snapshotDay: '2026-10-26',
      version: '0.1.0',
    })
    const server = createStatsServer({ db })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const anonymous = await fetch(`http://127.0.0.1:${port}/`)
      expect(anonymous.status).toBe(200)
      const response = await fetch(`http://127.0.0.1:${port}/api/report?day=2026-10-25`)
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.pairs.group[0].b).toBe('list-alpha@example.com')
      expect(JSON.stringify(body)).not.toMatch(/subject|textBody|htmlBody|attachments|preview/)
      const missing = await fetch(`http://127.0.0.1:${port}/register/api/directory`)
      expect(missing.status).toBe(404)
    } finally {
      server.close()
      await once(server, 'close')
    }
  })
})
