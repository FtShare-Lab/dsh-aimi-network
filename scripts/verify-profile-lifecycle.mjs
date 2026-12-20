import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '..')
const defaultArchive = (await readdir(join(root, 'dist'))).filter(name => name.endsWith('.tgz')).sort().at(-1)
const archive = resolve(process.argv[2] || (defaultArchive ? join(root, 'dist', defaultArchive) : ''))
if (!archive || !existsSync(archive)) throw new Error(`release archive not found: ${archive}`)
const expectedVersion = JSON.parse(await readFile(join(root, 'packages/dsh-ami-bundle/package.json'), 'utf8')).version

const work = await mkdtemp(join(tmpdir(), 'ami2-profile-lifecycle-'))
try {
  const profile = join(work, 'profile')
  const plugin = join(profile, 'plugins', 'ami')
  const previousPlugin = join(work, 'previous-plugin')
  const state = join(profile, 'state')
  const credentials = join(profile, 'credentials.json')
  const legacyData = join(profile, 'legacy-mail-data')
  await mkdir(state, { recursive: true })
  await writeFile(credentials, JSON.stringify({ mailbox: 'preserved', passwordRef: 'AMI_MAIL_PASSWORD' }))
  await writeFile(legacyData, 'legacy-mail-data-placeholder')
  await writeFile(join(state, 'threads.json'), 'historical-session-state')
  await mkdir(previousPlugin, { recursive: true })
  await writeFile(join(previousPlugin, 'package.json'), JSON.stringify({ name: '@rockyft/dsh-ami-bundle', version: '0.9.9' }))
  await cp(previousPlugin, plugin, { recursive: true })
  const install = async () => {
    await rm(plugin, { recursive: true, force: true })
    await execFileSync('tar', ['-xzf', archive, '-C', profile])
    await cp(join(profile, 'package'), plugin, { recursive: true })
    await rm(join(profile, 'package'), { recursive: true, force: true })
  }
  const beforeUpdate = JSON.parse(await readFile(join(plugin, 'package.json'), 'utf8'))
  if (beforeUpdate.version !== '0.9.9') throw new Error('previous plugin fixture was not installed')
  const preservedBefore = await Promise.all([readFile(credentials), readFile(legacyData), readFile(join(state, 'threads.json'))])
  await install()
  const installedManifest = JSON.parse(await readFile(join(plugin, 'package.json'), 'utf8'))
  if (installedManifest.version !== expectedVersion) throw new Error(`unexpected installed version: ${installedManifest.version}`)
  const afterUpdate = await Promise.all([readFile(credentials), readFile(legacyData), readFile(join(state, 'threads.json'))])
  if (preservedBefore.some((value, index) => !value.equals(afterUpdate[index]))) throw new Error('profile state changed during update')
  await rm(plugin, { recursive: true, force: true })
  await cp(previousPlugin, plugin, { recursive: true })
  const rolledBack = JSON.parse(await readFile(join(plugin, 'package.json'), 'utf8'))
  if (rolledBack.version !== beforeUpdate.version) throw new Error('rollback did not restore the previous plugin')
  const afterRollback = await Promise.all([readFile(credentials), readFile(legacyData), readFile(join(state, 'threads.json'))])
  if (preservedBefore.some((value, index) => !value.equals(afterRollback[index]))) throw new Error('profile state changed during rollback')
  console.log(JSON.stringify({ archive, version: installedManifest.version, preserved: ['credentials', 'legacy-mail-data', 'session-state'], status: 'ok' }, null, 2))
} finally {
  await rm(work, { recursive: true, force: true })
}
