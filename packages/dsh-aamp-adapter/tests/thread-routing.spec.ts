import { describe, expect, it } from 'vitest'
import type { ThreadRecord } from '../src/storage.ts'
import { resolveThreadForTask } from '../src/service.ts'

const original: ThreadRecord = {
  ownerEmail: 'sender@example.test',
  groupId: 'team-alpha',
  taskId: '015542c9-05c5-4a23-a7b5-5c53dabe9c86',
  channelId: 'channel-original',
  channelKey: 'group:team-alpha:peer:zk@example.test:subject:原始主题',
  sessionId: 'session-original',
  peer: 'zk@example.test',
  title: '原始主题',
  lastMessageAt: '2026-11-29T10:00:00.000Z',
}

describe('AAMP task line resolution', () => {
  it('reuses the original channel when a new dispatch changes the title and quotes the task ID', () => {
    const resolved = resolveThreadForTask([original], {
      taskId: '6cce1f7c-4297-4918-832f-ed8e3e1a1531',
      from: 'zk@example.test',
      title: '新的回复主题',
      bodyText: `回复原任务 ID：${original.taskId}\n这是同一任务线的后续内容。`,
    }, 'team-alpha')

    expect(resolved?.taskId).toBe(original.taskId)
    expect(resolved?.channelId).toBe(original.channelId)
    expect(resolved?.sessionId).toBe(original.sessionId)
  })

  it('prefers the protocol parentTaskId even when the body does not quote it', () => {
    const resolved = resolveThreadForTask([original], {
      taskId: 'new-task',
      parentTaskId: original.taskId,
      from: 'zk@example.test',
      title: '完全不同的主题',
      bodyText: '继续处理上一条任务。',
    }, 'team-alpha')

    expect(resolved?.taskId).toBe(original.taskId)
  })

  it('does not merge a changed-title task without an explicit or unambiguous reference', () => {
    const resolved = resolveThreadForTask([original], {
      taskId: 'unrelated-task',
      from: 'zk@example.test',
      title: '另一个任务',
      bodyText: '请处理一个新的事项。',
    }, 'team-alpha')

    expect(resolved).toBeUndefined()
  })

  it('does not use a referenced task from another peer or group', () => {
    const resolved = resolveThreadForTask([original], {
      taskId: 'cross-scope-task',
      from: 'other@example.test',
      title: '转发内容',
      bodyText: `引用 ${original.taskId}`,
    }, 'team-alpha')

    expect(resolved).toBeUndefined()
  })
})
