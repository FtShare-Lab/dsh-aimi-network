import { describe, expect, it } from 'vitest'
import { decideAgentInitiative, initiativePolicyContext, normalizeAgentInitiativeLevel } from '../src/outbound-policy.ts'

describe('agent initiative policy', () => {
  it('normalizes levels and exposes the current policy to the agent', () => {
    expect(normalizeAgentInitiativeLevel('3')).toBe(3)
    expect(normalizeAgentInitiativeLevel(9)).toBe(2)
    expect(initiativePolicyContext(1)).toContain('不要主动')
  })

  it('allows required and user initiated mail at every level', () => {
    for (const level of [1, 2, 3] as const) {
      expect(decideAgentInitiative({ level, origin: 'required' }).allowed).toBe(true)
      expect(decideAgentInitiative({ level, origin: 'user' }).allowed).toBe(true)
      expect(decideAgentInitiative({ level, origin: 'scheduled' }).allowed).toBe(true)
    }
  })

  it('uses the level only to decide whether proactive agent mail is allowed', () => {
    expect(decideAgentInitiative({ level: 1, origin: 'agent' }).allowed).toBe(false)
    expect(decideAgentInitiative({ level: 2, origin: 'agent' }).allowed).toBe(true)
    expect(decideAgentInitiative({ level: 3, origin: 'agent' }).allowed).toBe(true)
    for (const level of [1, 2, 3] as const) {
      expect(decideAgentInitiative({ level, origin: 'required' }).allowed).toBe(true)
      expect(decideAgentInitiative({ level, origin: 'user' }).allowed).toBe(true)
      expect(decideAgentInitiative({ level, origin: 'scheduled' }).allowed).toBe(true)
    }
    expect(initiativePolicyContext(3)).not.toMatch(/上限|冷却|重复/)
  })
})
