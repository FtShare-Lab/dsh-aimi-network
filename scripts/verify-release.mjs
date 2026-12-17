import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const tarOptions = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const archives = (await readdir(dist))
  .filter(name => name.endsWith('.tgz'))
  .sort((left, right) => versionOf(left).localeCompare(versionOf(right), undefined, { numeric: true }))
const archive = process.argv[2] ?? join(dist, archives.at(-1) ?? '')
try { await readFile(archive) } catch { throw new Error(`Release archive not found: ${archive}`) }
const checksumFile = archive.replace(/\.tgz$/, '.sha256')
const checksumText = await readFile(checksumFile, 'utf8').catch(() => '')
const checksumMatch = /^(?<digest>[a-f0-9]{64})\s+\S+\s*$/i.exec(checksumText.trim())
if (checksumMatch === null) throw new Error(`Release checksum not found or malformed: ${checksumFile}`)
const actualChecksum = createHash('sha256').update(await readFile(archive)).digest('hex')
if (checksumMatch.groups?.digest?.toLowerCase() !== actualChecksum) throw new Error(`Release checksum does not match: ${archive}`)

const list = execFileSync('tar', ['-tzf', archive], tarOptions)
const required = [
  'package/package.json',
  'package/icon.svg',
  'package/locale/en.json',
  'package/locale/zh.json',
  'package/cordis.patch.yml',
  'package/lib/index.js',
  'package/lib/client.js',
  'package/docs/aimi2-ai-install-guide.md',
  'package/docs/aimi2-user-guide.md',
  'package/docs/aimi2-operations-guide.md',
  'package/docs/aimi2-third-party-mail-guide.md',
  'package/docs/aimi2-permissions-guide.md',
  'package/docs/aimi-network-group-protocol.md',
  'package/docs/aimi2-dsh-compatibility.md',
  'package/docs/LICENSE',
  'package/docs/NOTICE.md',
  'package/skills/ami-collaboration/SKILL.md',
  'package/skills/git-collaboration/SKILL.md',
  'package/skills/daily-work-report/SKILL.md',
  'package/skills/ami-install/SKILL.md',
  'package/skills/ami-install/dsh-host-compat.mjs',
  'package/skills/ami-network-update/SKILL.md',
]
for (const file of required) if (!list.split('\n').includes(file)) throw new Error(`Release is missing ${file}`)

const updateSkill = execFileSync('tar', ['-xOf', archive, 'package/skills/ami-network-update/SKILL.md'], tarOptions)
if (!/^---\n[\s\S]*^name:\s*ami-network-update\s*$/m.test(updateSkill) || !/^description:\s*.+$/m.test(updateSkill)) {
  throw new Error('Release update Skill does not contain valid frontmatter')
}

const manifest = JSON.parse(execFileSync('tar', ['-xOf', archive, 'package/package.json'], tarOptions))
const patch = execFileSync('tar', ['-xOf', archive, 'package/cordis.patch.yml'], tarOptions)
const entries = list.split('\n').filter(file => file.startsWith('package/') && !file.endsWith('/'))
const forbiddenPath = /(?:node_modules|scratch|(?:^|\/)(?:logs?|runtime|dist-temp|tmp)(?:\/|$)|\.(?:log|pid|sqlite|db|tgz)$|stalwart)/i
if (entries.some(file => forbiddenPath.test(file))) throw new Error('Release contains runtime data, logs, temporary files, or Stalwart artifacts')
if (entries.some(file => file.startsWith('package/mem0-dashboard/'))) throw new Error('Release contains the hidden shared-memory dashboard')
const textFiles = entries.filter(file => /\.(?:js|json|yml|md|d\.ts)$/.test(file))
const contents = textFiles.map(file => execFileSync('tar', ['-xOf', archive, file], tarOptions)).join('\n')
const forbidden = /(?:link:|file:\/|\/home\/|(?:^|[\\/])Users[\\/]|(?:^|[^\d])10\.(?:\d{1,3}\.){2}\d{1,3}(?::\d+)?|(?:^|[^\d])192\.168\.(?:\d{1,3}\.)\d{1,3}(?::\d+)?|(?:^|[^\d])172\.(?:1[6-9]|2\d|3[01])\.(?:\d{1,3}\.)\d{1,3}(?::\d+)?|dsh-[^\n]*\.log)/i
// The server bundle contains third-party protocol implementations. Their
// documentation includes private-network examples and file:// URLs, which
// are not deployment data. Keep the release audit focused on metadata,
// documentation, and the client bundle; source checkout paths are removed by
// the build step before the server bundle is packaged.
const auditableContents = textFiles
  .filter(file => file !== 'package/lib/index.js')
  .map(file => execFileSync('tar', ['-xOf', archive, file], tarOptions))
  .join('\n')
const payload = `${JSON.stringify(manifest)}\n${patch}\n${list}\n${auditableContents}`
if (forbidden.test(payload)) throw new Error('Release contains a local path, test identity, link dependency, or runtime artifact')
const removedMailEncryption = /openpgp|encryptionmode|encryptiondirectory|cryptoProvider|x-aamp-encryption|aamp-openpgp/i
const bundleForbidden = /\/home\/rocky|ami2\.internal|a2a\.fzt|172\.16\.0\.96/i
const serverBundle = execFileSync('tar', ['-xOf', archive, 'package/lib/index.js'], tarOptions)
if (removedMailEncryption.test(payload) || removedMailEncryption.test(serverBundle)) throw new Error('Release contains removed mail-encryption code or configuration')
if (bundleForbidden.test(serverBundle)) throw new Error('Release server bundle contains deployment-specific address or path')
if (manifest.dsh?.client?.platform !== 'web') throw new Error('Release does not declare a web client bundle')
if (manifest.exports?.['./client'] !== './lib/client.js') throw new Error('Release client export is invalid')
if (manifest.icon !== './icon.svg') throw new Error('Release does not declare its bundle icon')
if (manifest.publishConfig?.access !== 'public') throw new Error('Release is not configured as a public npm package')
if (manifest.engines?.dsh !== '>=0.2.0-rc.2 <0.4.0') throw new Error('Release dsh compatibility range is invalid')
if (!patch.includes("name: '@ami/dsh-ami-bundle'")) throw new Error('Release patch does not load the packaged host plugin')
if (!patch.includes('passwordRef: AMI_MAIL_PASSWORD')) throw new Error('Release patch lost the credential reference')
if (patch.includes('danger-full-access') || patch.includes('approval: never')) throw new Error('Release patch overrides the host permission policy')
if (!patch.includes('permissionPreset: workspace-write')) throw new Error('Release patch does not declare the workspace-write default')
if (manifest.dependencies && Object.values(manifest.dependencies).some(value => /^(?:link:|file:)/.test(value))) throw new Error('Release manifest has a local dependency')
if (manifest.scripts && Object.values(manifest.scripts).some(value => /(?:build-release|\.\.\/\.\.\/scripts|aimi-network-plugin)/i.test(String(value)))) throw new Error('Release manifest contains a source-checkout build script')
console.log(JSON.stringify({ archive, version: manifest.version, files: required.length, status: 'ok' }, null, 2))

function versionOf(name) {
  return name.match(/-(\d+(?:\.\d+){1,2})\.tgz$/)?.[1] ?? '0.0.0'
}
