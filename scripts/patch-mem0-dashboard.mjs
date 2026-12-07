import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dashboardChunks = resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/_next/static/chunks/app/(root)/dashboard')
const layoutName = (await readdir(dashboardChunks)).find(name => /^layout-.*\.js$/.test(name))
if (layoutName === undefined) throw new Error('Mem0 dashboard layout chunk was not found')

const layoutPath = resolve(dashboardChunks, layoutName)
let layout = await readFile(layoutPath, 'utf8')
const startMarker = ',g&&(0,r.jsx)("div",{className:"h-[1px] w-full bg-memBorder-primary my-2"}),(0,r.jsxs)(j,{open:S'
const accountMarker = ',(0,r.jsxs)("div",{className:"flex flex-col gap-0",children:[!g&&(0,r.jsx)(I,{className:"mb-0",children:"ACCOUNT"})'
const start = layout.indexOf(startMarker)
const account = start < 0 ? -1 : layout.indexOf(accountMarker, start)

if (start >= 0 && account >= 0) {
  layout = layout.slice(0, start) + layout.slice(account)
  await writeFile(layoutPath, layout)
  console.log(`Removed Mem0 cloud feature navigation from ${layoutName}`)
} else if (layout.includes('CLOUD FEATURES') || layout.includes('children:"PRO"')) {
  throw new Error('Mem0 dashboard cloud navigation format changed; update this patch before packing')
}

for (const route of ['categories', 'webhooks', 'analytics', 'export']) {
  await rm(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/dashboard', `${route}.html`), { force: true })
  await rm(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/dashboard', `${route}.txt`), { force: true })
  await rm(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/_next/static/chunks/app/(root)/dashboard', route), { recursive: true, force: true })
}

await removeUpsell(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/_next/static/chunks/app/(root)/dashboard/configuration'))
await removeUpsell(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/_next/static/chunks/app/(root)/dashboard/api-keys'))
await removeUpsell(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard/_next/static/chunks/app/(root)/dashboard/memories'))

const lockedMarkers = [
  'CLOUD FEATURES',
  'children:"PRO"',
  'dashboard-locked-',
  'Available in Enterprise.',
  'Explore Cloud',
  'Contact sales',
]
const files = await collectFiles(resolve(root, 'packages/dsh-ami-bundle/mem0-dashboard'))
const remaining = []
for (const file of files) {
  if (!file.endsWith('.js')) continue
  const source = await readFile(file, 'utf8')
  for (const marker of lockedMarkers) if (source.includes(marker)) remaining.push(`${file}: ${marker}`)
}
if (remaining.length > 0) {
  throw new Error(`Mem0 dashboard still contains hidden cloud feature markers:\n${remaining.join('\n')}`)
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) files.push(...await collectFiles(path))
    else files.push(path)
  }
  return files
}

async function removeUpsell(directory) {
  const files = (await readdir(directory)).filter(name => name.endsWith('.js'))
  for (const name of files) {
    const path = resolve(directory, name)
    let source = await readFile(path, 'utf8')
    source = source
      .replace(/,\(0,[a-z]+\.jsx\)\([a-z]+\.b,\{id:"config-sso".*?variant:"enterprise"\}\)/, '')
      .replace(/M\.length>=3&&\(0,[a-z]+\.jsx\)\([a-z]+\.b,\{id:"api-keys-3".*?variant:"cloud"\}\),/, '')
      .replace(/N\.length>=1e3&&\(0,[a-z]+\.jsx\)\([a-z]+\.b,\{id:"memories-1k".*?variant:"cloud"\}\),/, '')
    await writeFile(path, source)
  }
}
