import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  GroupAccessDeniedError,
  GroupDirectoryUnavailableError,
  GroupResolver,
  signedGroupManifestPayload,
  type GroupDirectoryEntry,
  type GroupManifestGrant,
} from '../packages/dsh-aamp-adapter/src/group-context.ts'

const groups: GroupDirectoryEntry[] = [
  { id: 'team-a', name: 'Team A', members: ['alice@example.test', 'bob@example.test'] },
  { id: 'team-b', name: 'Team B', members: ['carol@example.test'] },
]
const grants: GroupManifestGrant[] = [
  { subjectEmail: 'carol@example.test', targetGroupId: 'team-a', conversation: true },
]
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()

function signedManifest(expiresAt = new Date(Date.now() + 60_000).toISOString()) {
  const unsigned = { version: 3, issuedAt: new Date(Date.now() - 1_000).toISOString(), expiresAt, groups, grants }
  return { ...unsigned, signature: sign(null, signedGroupManifestPayload(unsigned), privateKey).toString('base64') }
}

let temporaryDirectories: string[] = []
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function resolverFor(manifest: unknown, key = publicKeyPem) {
  const directory = await mkdtemp(join(tmpdir(), 'ami2-group-manifest-'))
  temporaryDirectories.push(directory)
  const path = join(directory, 'groups.json')
  await writeFile(path, JSON.stringify(manifest), 'utf8')
  return new GroupResolver(() => '', () => 'alice@example.test', { manifestPath: () => path, manifestPublicKey: () => key })
}

describe('signed distributed group manifest', () => {
  it('verifies membership and explicit conversation grants without a directory service', async () => {
    const resolver = await resolverFor(signedManifest())
    await expect(resolver.resolve('alice@example.test')).resolves.toMatchObject({ groupIds: ['team-a'] })
    await expect(resolver.exchangeContext('alice@example.test', 'bob@example.test')).resolves.toMatchObject({ groupIds: ['team-a'] })
    await expect(resolver.exchangeContext('alice@example.test', 'carol@example.test')).rejects.toBeInstanceOf(GroupAccessDeniedError)
    await expect(resolver.authorizeMemory('carol@example.test', 'team-a')).rejects.toBeInstanceOf(GroupAccessDeniedError)
    await expect(resolver.exchangeContext('carol@example.test', 'alice@example.test')).resolves.toMatchObject({ targetGroupId: 'team-a' })
    expect(resolver.manifestInfo()).toMatchObject({ source: 'signed-manifest', version: 3 })
  })

  it('rejects tampering, expired manifests, and missing public keys', async () => {
    const tampered = signedManifest()
    tampered.groups[0].members.push('mallory@example.test')
    await expect((await resolverFor(tampered)).groups()).rejects.toBeInstanceOf(GroupDirectoryUnavailableError)
    await expect((await resolverFor(signedManifest(new Date(Date.now() - 1).toISOString()))).groups()).rejects.toBeInstanceOf(GroupDirectoryUnavailableError)
    await expect((await resolverFor(signedManifest(), '')).groups()).rejects.toBeInstanceOf(GroupDirectoryUnavailableError)
  })
})
