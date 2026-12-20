#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Identify the DSH compatibility generation used by an installation.
 * DSH releases use 0.2.x/0.3.x package versions for the 2.x/3.x product
 * generations, while packaged releases may use 2.x/3.x directly.
 */
export function dshGeneration(versionText) {
  const match = String(versionText ?? '').match(/(?:^|[^\d])v?(\d+)\.(\d+)(?:\.\d+)?(?:[-+][^\s)]+)?/)
  if (!match) return 'unknown'
  const major = Number(match[1])
  const minor = Number(match[2])
  const generation = major === 0 ? minor : major
  if (generation === 2) return '2'
  if (generation === 3) return '3'
  return 'unknown'
}

const dsh = process.env.DSH_BIN || 'dsh'

export function detectDshHost() {
  const version = execFileSync(dsh, ['--version'], { encoding: 'utf8' }).trim()
  const generation = dshGeneration(version)
  return {
    version, generation,
    adapter: generation === '3' ? 'native-peer' : generation === '2' ? 'legacy-request' : 'capability-detected',
    profile: process.env.DSH_PROFILE,
    home: process.env.DSH_HOME,
  }
}

function install(host, archive) {
  if (!host.profile || !host.home) throw new Error('Set DSH_HOME and DSH_PROFILE for the target instance')
  const bytes = readFileSync(archive)
  const digest = createHash('sha256').update(bytes).digest('hex')
  // The profile keeps a file: dependency. Do not point it at a temporary
  // download or reuse a package manager cache entry for different contents.
  const target = resolve(host.home, 'packages', 'ami-network', digest, basename(archive))
  mkdirSync(dirname(target), { recursive: true })
  try {
    writeFileSync(target, bytes, { flag: 'wx' })
  } catch (error) {
    if (error.code !== 'EEXIST' || !readFileSync(target).equals(bytes)) throw error
  }
  execFileSync(dsh, ['plugin', '--profile', host.profile, 'add', target], { stdio: 'inherit' })
  const installed = resolve(host.home, 'profiles', host.profile, 'node_modules/@rockyft/dsh-ami-bundle')
  for (const file of ['lib/index.js', 'lib/client.js']) {
    const bundled = execFileSync('tar', ['-xOf', target, 'package/' + file], { maxBuffer: 64 * 1024 * 1024 })
    if (!bundled.equals(readFileSync(resolve(installed, file)))) throw new Error('Installed file differs from release: ' + file)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = detectDshHost()
  console.log(JSON.stringify(host))
  if (process.argv[2]) install(host, resolve(process.argv[2]))
}
