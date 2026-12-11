import type { AgentInitiativeLevel, OutboundOrigin } from './types.ts'

export interface InitiativeDecision {
  allowed: boolean
  reason?: string
}

export function normalizeAgentInitiativeLevel(value: unknown, fallback: AgentInitiativeLevel = 2): AgentInitiativeLevel {
  const level = typeof value === 'number' && Number.isInteger(value) ? value : Number(value)
  return level === 1 || level === 2 || level === 3 ? level : fallback
}

export function initiativePolicyContext(level: AgentInitiativeLevel): string {
  if (level === 1) return '艾米网络邮件主动性：1（保守）。只发送用户明确要求的邮件、当前任务的必要回复、ACK、任务结果和阻塞求助。不要主动发起新任务、提醒或状态播报。'
  if (level === 2) return '艾米网络邮件主动性：2（适中）。任务出现实质进展、阻塞或需要用户决策时，主动发送更新。'
  return '艾米网络邮件主动性：3（积极）。可以主动发送任务跟进、提醒和阶段性汇报。'
}

export function decideAgentInitiative(input: {
  level: AgentInitiativeLevel
  origin: OutboundOrigin
}): InitiativeDecision {
  if (input.origin !== 'agent') return { allowed: true }
  if (input.level === 1) return { allowed: false, reason: '当前主动性档位为 1，只发送用户明确要求或任务必要的邮件。' }
  return { allowed: true }
}
