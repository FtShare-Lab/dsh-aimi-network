import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const packageRoot = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const manifests = new Map()
await collect(join(root, 'node_modules'))
await collect(join(root, 'vendor', 'aamp'))

const packages = [...manifests.values()]
  .filter(item => item.name && !item.name.startsWith('@ami/') && !isLocalFixture(item))
  .sort((left, right) => `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`))
const missingDirect = Object.keys({ ...(packageRoot.dependencies || {}), ...(packageRoot.devDependencies || {}) })
  .filter(name => name !== 'aamp-sdk' && !manifestFor(name)?.license)
if (process.env.STRICT_LICENSES === '1' && missingDirect.length > 0) {
  throw new Error(`direct dependencies without a license field: ${missingDirect.join(', ')}`)
}

const report = {
  project: packageRoot.name,
  version: packageRoot.version,
  packages: packages.map(item => ({ name: item.name, version: item.version, license: licenseOf(item) })),
  missingLicense: packages.filter(item => !licenseOf(item)).map(item => ({ name: item.name, version: item.version })),
}
const output = resolve(process.env.LICENSE_REPORT || join(root, '..', 'dev-docs', 'third-party-license-report.json'))
await mkdir(dirname(output), { recursive: true })
await writeFile(output, JSON.stringify(report, null, 2) + '\n')
const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  components: packages.map(item => ({ type: 'library', name: item.name, version: item.version, ...(licenseOf(item) ? { licenses: [{ license: { id: licenseOf(item) } }] } : {}) })),
}
await writeFile(resolve(dirname(output), 'ami2-sbom.json'), JSON.stringify(sbom, null, 2) + '\n')
console.log(JSON.stringify({ packages: packages.length, missingLicense: report.missingLicense.length, report: output, sbom: resolve(dirname(output), 'ami2-sbom.json'), status: report.missingLicense.length === 0 ? 'ok' : 'review' }, null, 2))

async function collect(directory) {
  let entries
  try { entries = await readdir(directory, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory() && entry.name !== '.git') await collect(path)
    if (!entry.isFile() || entry.name !== 'package.json') continue
    try {
      const manifest = JSON.parse(await readFile(path, 'utf8'))
      if (typeof manifest.name === 'string' && typeof manifest.version === 'string') manifests.set(`${manifest.name}@${manifest.version}`, manifest)
    } catch {}
  }
}

function licenseOf(manifest) {
  if (typeof manifest.license === 'string' && manifest.license.trim()) return manifest.license.trim()
  if (Array.isArray(manifest.licenses)) return manifest.licenses.map(item => typeof item === 'string' ? item : item?.type).filter(Boolean).join(' OR ') || undefined
  return undefined
}

function manifestFor(name) {
  return packages.find(item => item.name === name)
}

function isLocalFixture(manifest) {
  return manifest.name === 'transport' || manifest.name.startsWith('@local/')
}

function dirname(path) {
  return path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')))
}
