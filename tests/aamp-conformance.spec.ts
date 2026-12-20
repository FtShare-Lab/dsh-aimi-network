import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseAampHeaders } from 'aamp-sdk'

interface ParserFixture {
  name: string
  input: Parameters<typeof parseAampHeaders>[0]
  expected: Record<string, unknown>
}

interface ParserFixtureSuite {
  schemaVersion: string
  cases: ParserFixture[]
}

const fixturePath = new URL('../vendor/aamp/conformance/fixtures/parser.json', import.meta.url)
const fixtures = JSON.parse(readFileSync(fixturePath, 'utf8')) as ParserFixtureSuite

function projectExpected(parsed: unknown, expected: Record<string, unknown>): Record<string, unknown> {
  const record = parsed as Record<string, unknown>
  return Object.fromEntries(Object.keys(expected).map(key => [key, record[key]]))
}

describe(`AAMP parser conformance v${fixtures.schemaVersion}`, () => {
  for (const fixture of fixtures.cases) {
    it(fixture.name, () => {
      const parsed = parseAampHeaders(fixture.input)
      expect(parsed).not.toBeNull()
      expect(projectExpected(parsed, fixture.expected)).toEqual(fixture.expected)
    })
  }
})
