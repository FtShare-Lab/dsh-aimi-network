import { createHash } from 'node:crypto'
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const aampDir = resolve(root, 'vendor/aamp')

try {
  await run(process.execPath, [resolve(root, 'scripts/build-release.mjs')], root)
  await run('pnpm', ['--dir', 'packages/dsh-ami-bundle', 'pack', '--pack-destination', '../../dist'], root)
  const manifest = JSON.parse(await readFile(resolve(root, 'packages/dsh-ami-bundle/package.json'), 'utf8'))
  const archiveName = `${String(manifest.name).replace(/^@/, '').replace('/', '-')}-${manifest.version}.tgz`
  const archivePath = resolve(root, 'dist', archiveName)
  const digest = createHash('sha256').update(await readFile(archivePath)).digest('hex')
  await writeFile(archivePath.replace(/\.tgz$/, '.sha256'), `${digest}  ${archiveName}\n`)
  for (const name of await readdir(resolve(root, 'dist'))) {
    if (!/^ami-dsh-ami-bundle-\d+\.\d+\.\d+\.(?:tgz|sha256)$/.test(name) || name === archiveName || name === archiveName.replace(/\.tgz$/, '.sha256')) continue
    await rm(resolve(root, 'dist', name), { force: true })
  }
} finally {
  // build-release applies the reproducible AAMP patches in the checkout. The
  // patched SDK is already copied into the bundle and installed dependency;
  // the public submodule itself must stay at its pinned upstream commit.
  await run('git', ['reset', '--hard', 'HEAD'], aampDir).catch(() => {})
  await run('git', ['clean', '-fd'], aampDir).catch(() => {})
}

function run(command, args, cwd) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', env: process.env })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolvePromise() : reject(new Error(`${command} exited with ${code}`)))
  })
}
