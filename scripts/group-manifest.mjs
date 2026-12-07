import { generateKeyPairSync, sign } from 'node:crypto'
import { chmod, readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const [command, ...args] = process.argv.slice(2)

if (command === 'keygen') {
  const outputDir = resolve(args[0] || '.')
  await mkdir(outputDir, { recursive: true })
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const privatePath = resolve(outputDir, 'group-manifest-private.pem')
  const publicPath = resolve(outputDir, 'group-manifest-public.pem')
  await writeFile(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  await chmod(privatePath, 0o600)
  await writeFile(publicPath, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 })
  console.log(JSON.stringify({ privateKey: privatePath, publicKey: publicPath }, null, 2))
} else if (command === 'sign') {
  const inputPath = required(args[0], 'unsigned manifest path')
  const privateKeyPath = required(args[1], 'private key path')
  const outputPath = resolve(args[2] || inputPath.replace(/\.json$/i, '') + '.signed.json')
  const input = JSON.parse(await readFile(inputPath, 'utf8'))
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('manifest must be a JSON object')
  const { signature: _oldSignature, ...unsigned } = input
  if (!Number.isInteger(unsigned.version) || unsigned.version < 1) throw new Error('manifest version must be a positive integer')
  if (typeof unsigned.issuedAt !== 'string' || typeof unsigned.expiresAt !== 'string') throw new Error('manifest issuedAt and expiresAt are required')
  if (!Array.isArray(unsigned.groups) || unsigned.groups.length === 0) throw new Error('manifest groups are required')
  const canonical = canonicalPayload(unsigned)
  const signature = sign(null, canonical, await readFile(privateKeyPath)).toString('base64')
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, JSON.stringify({ ...unsigned, signature }, null, 2) + '\n', { mode: 0o644 })
  console.log(JSON.stringify({ manifest: outputPath, version: unsigned.version }, null, 2))
} else {
  throw new Error('usage: node scripts/group-manifest.mjs keygen <directory> | sign <unsigned.json> <private.pem> [output.json]')
}

function required(value, name) {
  if (!value) throw new Error(`${name} is required`)
  return value
}

function canonicalPayload(value) {
  const groups = value.groups.map(group => ({
    id: String(group.id).trim(),
    name: String(group.name).trim(),
    ...(group.emailAddress ? { emailAddress: String(group.emailAddress).trim() } : {}),
    members: [...group.members].map(item => String(item).trim().toLowerCase()).sort(),
  })).sort((left, right) => left.id.localeCompare(right.id))
  const grants = [...(value.grants || [])].map(grant => ({
    subjectEmail: String(grant.subjectEmail).trim().toLowerCase(),
    targetGroupId: String(grant.targetGroupId).trim(),
    ...(grant.conversation === true ? { conversation: true } : {}),
    ...(grant.memory === true ? { memory: true } : {}),
  })).sort((left, right) => `${left.subjectEmail}:${left.targetGroupId}`.localeCompare(`${right.subjectEmail}:${right.targetGroupId}`))
  return Buffer.from(JSON.stringify({ version: value.version, issuedAt: value.issuedAt, expiresAt: value.expiresAt, groups, grants }), 'utf8')
}
