import { describe, expect, it } from 'vitest'
import { dshGeneration } from '../scripts/dsh-host-compat.mjs'
import { connectionRequestRejection, resolveHostRoot } from '../packages/dsh-aamp-adapter/src/service.ts'

describe('DSH host compatibility', () => {
  it('maps package versions to the product generation', () => {
    expect(dshGeneration('0.2.2')).toBe('2')
    expect(dshGeneration('0.3.0-rc.2')).toBe('3')
    expect(dshGeneration('3.0.0')).toBe('3')
    expect(dshGeneration('unknown')).toBe('unknown')
  })

  it('uses the authenticated DSH 3 peer without re-admitting the raw request', () => {
    const connection = {
      admit: () => ({ rejection: 400 }),
    }
    expect(connectionRequestRejection(connection, {} as never, { principal: { kind: 'owner' } })).toBeUndefined()
  })

  it('keeps the DSH 2 request rejection path', () => {
    const request = {} as never
    expect(connectionRequestRejection({ requestRejection: () => 403 }, request)).toBe(403)
  })

  it('resolves the DSH 2 root loader without reading the DSH 3 root symbol', () => {
    const loader = { await: async () => {} }
    expect(resolveHostRoot({ root: { loader } } as never).loader).toBe(loader)
  })
})
