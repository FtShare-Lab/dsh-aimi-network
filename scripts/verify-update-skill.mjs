import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const sources = [
  join(root, 'packages/dsh-ami-preset/skills/ami-network-update/SKILL.md'),
  join(root, 'packages/dsh-ami-bundle/skills/ami-network-update/SKILL.md'),
]
const required = [
  'name: ami-network-update',
  'description:',
  'DSH_HOME',
  'DSH_PROFILE',
  'npm 注册表',
  'dsh plugin --profile "$DSH_PROFILE" update @ami/dsh-ami-bundle',
  'peerDependencies',
  'SHA-256',
  'dsh plugin --profile',
  '更新过程必须保留',
  '回滚',
]
const contents = await Promise.all(sources.map(path => readFile(path, 'utf8')))
assert.equal(contents[0], contents[1], 'bundle and preset update Skills differ')
for (const phrase of required) assert.ok(contents[0].includes(phrase), `update Skill is missing: ${phrase}`)
assert.match(contents[0], /^---\n[\s\S]*^name:\s*ami-network-update\s*$/m)
assert.match(contents[0], /^description:\s*.+$/m)
assert.doesNotMatch(contents[0], /-----BEGIN (?:OPENSSH|RSA) PRIVATE KEY-----/)
assert.doesNotMatch(contents[0], /code\.non-convex|GitLab API|ssh-keygen|git ls-remote/i)

const archives = (await readdir(join(root, 'dist')))
  .filter(name => /^ami-dsh-ami-bundle-\d+\.\d+\.\d+\.tgz$/.test(name))
  .sort()
const archive = join(root, 'dist', archives.at(-1) ?? '')
assert.ok(archive.endsWith('.tgz'), 'release archive is missing')
const listing = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })
assert.ok(listing.split('\n').includes('package/skills/ami-network-update/SKILL.md'), 'release package is missing update Skill')
console.log(JSON.stringify({ status: 'ok', sources: sources.length, releaseSkill: true }, null, 2))
