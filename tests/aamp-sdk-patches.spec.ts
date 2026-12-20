import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const aampDir = resolve(root, 'vendor/aamp')

function source(path: string): string {
  return readFileSync(resolve(aampDir, path), 'utf8')
}

describe('AAMP SDK build patches', () => {
  it('still has to patch the ack gate back in after the handshake timer landed upstream', () => {
    const build = readFileSync(resolve(root, 'scripts/build-release.mjs'), 'utf8')
    const client = source('packages/sdks/nodejs/src/client.ts')
    const jmap = source('packages/sdks/nodejs/src/jmap-push.ts')

    if (!jmap.includes('armHandshakeTimer')) {
      expect(() => execFileSync('git', ['apply', '--check', '--whitespace=nowarn', resolve(root, 'patches/aamp-0.3.22.patch')], {
        cwd: aampDir,
        stdio: 'pipe',
      })).not.toThrow()
    }
    expect(build).toContain("if (!jmapSource.includes('armHandshakeTimer'))")
    expect(build).toContain("if (!clientSource.includes('recordSentAck'))")
    expect(build).toContain('patches/aamp-ack-gate.patch')
    expect(build).toContain('patches/aamp-ack-gate-after-0322.patch')
    const patch = readFileSync(resolve(root, 'patches/aamp-ack-gate.patch'), 'utf8')
    const partialPatch = readFileSync(resolve(root, 'patches/aamp-ack-gate-after-0322.patch'), 'utf8')
    expect(patch).toContain('shouldSendAck({ to, taskId, messageId })')
    expect(patch).toContain('recordSentAck')
    expect(patch).toContain('releaseAckClaim')
    expect(partialPatch).toContain('recordSentAck')
    if (client.includes('recordSentAck')) {
      expect(client).toContain('recordSentAck')
    } else {
      const applicablePatch = client.includes('shouldSendAck') ? 'aamp-ack-gate-after-0322.patch' : 'aamp-ack-gate.patch'
      expect(() => execFileSync('git', ['apply', '--check', '--whitespace=nowarn', resolve(root, 'patches', applicablePatch)], {
        cwd: aampDir,
        stdio: 'pipe',
      })).not.toThrow()
    }
  })

  it('patches one SMTP retry for Unexpected socket close', () => {
    const build = readFileSync(resolve(root, 'scripts/build-release.mjs'), 'utf8')
    const smtp = source('packages/sdks/nodejs/src/smtp-sender.ts')

    expect(build).toContain("if (!smtpSource.includes('sendWithSocketRetry'))")
    expect(build).toContain('patches/aamp-smtp-socket-retry.patch')
    if (smtp.includes('sendWithSocketRetry')) {
      expect(smtp).toContain('Unexpected socket close')
    } else {
      expect(() => execFileSync('git', ['apply', '--check', '--whitespace=nowarn', resolve(root, 'patches/aamp-smtp-socket-retry.patch')], {
        cwd: aampDir,
        stdio: 'pipe',
      })).not.toThrow()
    }
  })

  it('keeps Delivered-To mailbox routing applicable when the other 0.3.22 hunks are already present', () => {
    const build = readFileSync(resolve(root, 'scripts/build-release.mjs'), 'utf8')
    const patch = readFileSync(resolve(root, 'patches/aamp-delivered-to.patch'), 'utf8')

    expect(build).toContain('patches/aamp-delivered-to.patch')
    expect(build).toContain("headerMap['delivered-to']")
    expect(patch).toContain("headerMap['delivered-to']")
    expect(patch).toContain('email.to?.[0]?.email')
  })

  it('does not apply a mail encryption patch', () => {
    const build = readFileSync(resolve(root, 'scripts/build-release.mjs'), 'utf8')
    expect(build).not.toMatch(/openpgp|cryptoProvider|aampOpenPgpPatch/i)
  })
})
