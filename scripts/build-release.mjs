import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const bundleDir = resolve(root, 'packages/dsh-ami-bundle')
const uiDir = resolve(root, 'packages/dsh-aamp-ui')
const distDir = resolve(root, 'dist')
const tsdown = resolve(root, 'node_modules/.bin/tsdown')

async function run(command, args, cwd) {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', env: process.env })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolvePromise() : reject(new Error(`${command} exited with ${code}`)))
  })
}

const aampDir = resolve(root, 'vendor/aamp')
const aampPatch = resolve(root, 'patches/aamp-0.3.22.patch')
const aampDeliveredToPatch = resolve(root, 'patches/aamp-delivered-to.patch')
const aampReceivedAtPatch = resolve(root, 'patches/aamp-received-at.patch')
const aampAckPatch = resolve(root, 'patches/aamp-ack-gate.patch')
const aampAckAfter0322Patch = resolve(root, 'patches/aamp-ack-gate-after-0322.patch')
const aampSmtpRetryPatch = resolve(root, 'patches/aamp-smtp-socket-retry.patch')
if (!existsSync(resolve(aampDir, 'packages/sdks/nodejs/src/jmap-push.ts'))) {
  throw new Error('vendor/aamp is not checked out; initialize the submodule at 7fd7508 before packing')
}
let jmapSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/jmap-push.ts'), 'utf8')
let clientSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/client.ts'), 'utf8')
const smtpSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/smtp-sender.ts'), 'utf8')
// aamp-0.3.22.patch also carries the ack gate. Once the submodule already has
// armHandshakeTimer, that whole patch is skipped, so the gate must be applied
// on its own. Otherwise every reconcile re-sends task.ack.
if (!jmapSource.includes('armHandshakeTimer')) {
  await run('git', ['apply', '--whitespace=nowarn', aampPatch], aampDir)
  jmapSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/jmap-push.ts'), 'utf8')
  clientSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/client.ts'), 'utf8')
}
// The full 0.3.22 patch may already be partially present in a checked-out
// vendor tree. Keep the mailbox-routing fix independently applicable so a
// release cannot silently omit it when the other patch hunks are present.
if (!jmapSource.includes("headerMap['delivered-to']")) {
  await run('git', ['apply', '--whitespace=nowarn', aampDeliveredToPatch], aampDir)
  jmapSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/jmap-push.ts'), 'utf8')
}
if (!jmapSource.includes('host.skipMail')) {
  await run('git', ['apply', '--whitespace=nowarn', resolve(root, 'patches/aamp-jmap-routing.patch')], aampDir)
}
if (!clientSource.includes('recordSentAck')) {
  const ackPatch = clientSource.includes('shouldSendAck') ? aampAckAfter0322Patch : aampAckPatch
  await run('git', ['apply', '--whitespace=nowarn', ackPatch], aampDir)
  clientSource = await readFile(resolve(aampDir, 'packages/sdks/nodejs/src/client.ts'), 'utf8')
}
if (!smtpSource.includes('sendWithSocketRetry')) {
  await run('git', ['apply', '--whitespace=nowarn', aampSmtpRetryPatch], aampDir)
}
if (!jmapSource.includes("receivedAt = email.receivedAt")) {
  await run('git', ['apply', '--whitespace=nowarn', aampReceivedAtPatch], aampDir)
}
const sdkDir = resolve(aampDir, 'packages/sdks/nodejs')
await run('npm', ['run', 'build'], sdkDir)
// pnpm installs file:aamp-sdk by hardlink/copy of dist. tsdown bundles that copy,
// so a rebuild has to replace it or the release keeps the unpatched SDK.
const installedSdk = resolve(root, 'node_modules/aamp-sdk')
if (existsSync(installedSdk)) {
  await rm(resolve(installedSdk, 'dist'), { recursive: true, force: true })
  await cp(resolve(sdkDir, 'dist'), resolve(installedSdk, 'dist'), { recursive: true })
}

await rm(resolve(bundleDir, 'lib'), { recursive: true, force: true })
await rm(resolve(bundleDir, 'docs'), { recursive: true, force: true })
await mkdir(resolve(bundleDir, 'lib'), { recursive: true })
await mkdir(resolve(bundleDir, 'docs'), { recursive: true })

await run(tsdown, ['-c', resolve(bundleDir, 'tsdown.config.ts')], root)
const serverArtifactPath = resolve(bundleDir, 'lib/index.js')
const serverArtifact = await readFile(serverArtifactPath, 'utf8')
// Rolldown emits absolute source paths in region comments. They are useful
// during local debugging but must not enter a distributable plugin package.
await writeFile(serverArtifactPath, serverArtifact
  .replace(/^\/\/\#region[^\n]*\n/gm, '')
  .replace(/^\/\/\#endregion[^\n]*\n/gm, ''))
await run(tsdown, ['-c', resolve(uiDir, 'tsdown.config.ts')], root)

const clientCss = await readFile(resolve(uiDir, 'lib/style.css'), 'utf8')
const clientStyleBootstrap = `
if (typeof document !== 'undefined' && document.querySelector('style[data-ami-aamp-css]') === null) {
  const style = document.createElement('style')
  style.setAttribute('data-ami-aamp-css', '')
  style.textContent = ${JSON.stringify(clientCss)}
  document.head.appendChild(style)
}
`
const clientArtifact = clientStyleBootstrap + await readFile(resolve(uiDir, 'lib/client.js'), 'utf8')
  .then(source => source
    .replaceAll('@ami/dsh-aamp-ui', '@ami/dsh-ami-bundle')
    .replace(/\/\/\#region \\0dsh-css:[^\n]*/g, '//#region bundled-css')
    .replace(/\n\/\/\# sourceMappingURL=.*$/s, '\n'))
await writeFile(resolve(bundleDir, 'lib/client.js'), clientArtifact)
await cp(resolve(root, 'docs/aimi2-ai-install-guide.md'), resolve(bundleDir, 'docs/aimi2-ai-install-guide.md'))
await cp(resolve(root, 'README.md'), resolve(bundleDir, 'docs/aimi2-user-guide.md'))
await cp(resolve(root, 'docs/aimi2-operations-guide.md'), resolve(bundleDir, 'docs/aimi2-operations-guide.md'))
await cp(resolve(root, 'docs/aimi2-third-party-mail-guide.md'), resolve(bundleDir, 'docs/aimi2-third-party-mail-guide.md'))
await cp(resolve(root, 'docs/aimi2-permissions-guide.md'), resolve(bundleDir, 'docs/aimi2-permissions-guide.md'))
await cp(resolve(root, 'docs/aimi-network-group-protocol.md'), resolve(bundleDir, 'docs/aimi-network-group-protocol.md'))
await cp(resolve(root, 'docs/aimi2-dsh-compatibility.md'), resolve(bundleDir, 'docs/aimi2-dsh-compatibility.md'))
await cp(resolve(root, '..', 'LICENSE'), resolve(bundleDir, 'docs/LICENSE'))
await cp(resolve(root, 'NOTICE.md'), resolve(bundleDir, 'docs/NOTICE.md'))
await cp(resolve(root, 'packages/dsh-ami-preset/skills/ami-collaboration'), resolve(bundleDir, 'skills/ami-collaboration'), { recursive: true })
await cp(resolve(root, 'packages/dsh-ami-preset/skills/git-collaboration'), resolve(bundleDir, 'skills/git-collaboration'), { recursive: true })
await cp(resolve(root, 'packages/dsh-ami-preset/skills/daily-work-report'), resolve(bundleDir, 'skills/daily-work-report'), { recursive: true })
await cp(resolve(root, 'packages/dsh-ami-preset/skills/ami-install'), resolve(bundleDir, 'skills/ami-install'), { recursive: true })
await cp(resolve(root, 'scripts/dsh-host-compat.mjs'), resolve(bundleDir, 'skills/ami-install/dsh-host-compat.mjs'))
await cp(resolve(root, 'packages/dsh-ami-preset/skills/ami-network-update'), resolve(bundleDir, 'skills/ami-network-update'), { recursive: true })
