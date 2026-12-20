import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('开源版隐藏共享记忆入口', () => {
  it('不在用户面板展示共享记忆页面或配置项', async () => {
    const source = await readFile(new URL('../packages/dsh-aamp-ui/src/client/AampBody.tsx', import.meta.url), 'utf8')
    const index = await readFile(new URL('../packages/dsh-aamp-ui/src/client/index.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('SharedMemoryPanel')
    expect(source).not.toContain('shared-memory')
    expect(index).not.toContain('configForms')
    expect(index).not.toContain('settings.section')
    expect(index).not.toContain('AampSettingsCard')
  })

  it('通过艾米网络面板管理邮箱连接和本地配置', async () => {
    const source = await readFile(new URL('../packages/dsh-aamp-ui/src/client/AampBody.tsx', import.meta.url), 'utf8')
    const index = await readFile(new URL('../packages/dsh-aamp-ui/src/client/index.ts', import.meta.url), 'utf8')
    expect(source).toContain("'/api/ami/aamp/settings'")
    expect(source).toContain("'/api/ami/aamp/account/validate-current'")
    expect(source).toContain("'/api/ami/aamp/allowlist'")
    expect(source).toContain("'/api/ami/aamp/workspaces/default'")
    expect(index).not.toContain('remote.credentials')
    expect(index).not.toContain('configForms')
  })

  it('发布包不包含共享记忆 Dashboard 或用户文档', async () => {
    const manifest = await readFile(new URL('../packages/dsh-ami-bundle/package.json', import.meta.url), 'utf8')
    const build = await readFile(new URL('../scripts/build-release.mjs', import.meta.url), 'utf8')
    expect(manifest).not.toContain('mem0-dashboard')
    expect(build).not.toContain('aimi2-shared-memory-guide.md')
    expect(build).not.toContain('patch-mem0-dashboard.mjs')
  })
})
