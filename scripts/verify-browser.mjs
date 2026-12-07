import { execFileSync } from 'node:child_process'
import { relative, resolve, sep } from 'node:path'

const url = process.env.DSH_URL
if (!url) throw new Error('Set DSH_URL to the authenticated dsh Web URL')
const dshBasePath = new URL(url).pathname.replace(/\/$/, '')
const modulePath = process.env.PLAYWRIGHT_MODULE ?? findPlaywright()
if (!modulePath) throw new Error('Set PLAYWRIGHT_MODULE or install Playwright for browser verification')
const importedPlaywright = await import(modulePath)
const { chromium } = importedPlaywright.default ?? importedPlaywright
const executablePath = process.env.CHROME_BIN ?? findChrome()
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))
await page.goto(url, { waitUntil: 'commit', timeout: 10000 })
await page.waitForTimeout(1200)
await dismissFirstRun(page)
await ensureWorkspace(page)
await page.waitForTimeout(700)
const globalPanels = page.getByLabel('Global panels')
if (await globalPanels.count()) await globalPanels.click({ force: true })
const openRightSidebar = page.getByLabel('Open right sidebar')
if (await openRightSidebar.count()) await openRightSidebar.click({ force: true })
await page.waitForTimeout(700)
const guideEntry = page.locator('button[data-sidebar-right-guide-entry="ami-aamp"]')
const tab = await guideEntry.count()
  ? guideEntry.first()
  : page.getByText(/A2A collaboration|A2A 协作|艾米网络|Aimi Network/).first()
await tab.waitFor({ state: 'visible', timeout: 10000 })
await tab.click()
await page.waitForTimeout(800)
const mailboxTab = page.getByRole('button', { name: /^(Mailbox|邮箱)$/, exact: true })
if (await mailboxTab.count()) {
  await mailboxTab.first().click({ force: true })
  await page.waitForTimeout(500)
}
const api = await page.evaluate(async basePath => {
  const status = await fetch(`${basePath}/api/ami/aamp/status`)
  const tasks = await fetch(`${basePath}/api/ami/aamp/tasks`)
  return { status: status.status, tasks: tasks.status, statusBody: await status.json(), tasksBody: await tasks.json() }
}, dshBasePath)
if (api.status !== 200 || api.tasks !== 200) throw new Error(`A2A API check failed: ${JSON.stringify(api)}`)
if (await page.getByRole('button', { name: /New task|发起任务/ }).count() === 0) throw new Error('Task composer is not visible')
if (await page.getByText(/^(Inbox|收件箱)$/, { exact: true }).count() === 0) throw new Error('Inbox navigation is not visible')
if (await page.getByText(/^(Sent|发件箱)$/, { exact: true }).count() === 0) throw new Error('Outbox navigation is not visible')
if (api.tasksBody.tasks.length > 0) {
  const firstTitle = api.tasksBody.tasks[0].title
  const firstTask = page.locator('[data-ami-region="task-list"]').getByText(firstTitle, { exact: true }).first()
  await firstTask.waitFor({ state: 'visible', timeout: 10000 })
  await firstTask.click({ force: true })
  await page.waitForTimeout(500)
}
const navigationBox = await page.locator('[data-ami-region="mailbox-navigation"]').boundingBox()
const contentBox = await page.locator('[data-ami-region="mailbox-content"]').boundingBox()
const listBox = await page.locator('[data-ami-region="task-list"]').boundingBox()
const detailBox = await page.locator('[data-ami-region="task-detail"]').boundingBox()
if (navigationBox === null || contentBox === null || listBox === null || detailBox === null) throw new Error('Mailbox layout regions are missing')
if (navigationBox.y >= contentBox.y) throw new Error('Mailbox navigation is not above the content')
if (Math.abs(listBox.y - detailBox.y) > 8 || listBox.x >= detailBox.x) throw new Error('Mailbox content is not arranged as list then detail columns')
if (api.tasksBody.tasks.length > 0 && await page.getByRole('button', { name: /Send reply|提交回复/ }).count() === 0) throw new Error('Reply composer is not visible for the selected task')
for (const label of ['继续追问', '重试', '重新派发']) if (await page.getByText(label, { exact: true }).count()) throw new Error(`Obsolete action remains: ${label}`)
await verifyPluginConfiguration(page)
if (errors.length) throw new Error(`Browser console errors: ${errors.join('; ')}`)
console.log(JSON.stringify({ email: api.statusBody.email, connected: api.statusBody.connected, taskCount: api.tasksBody.tasks.length, status: 'ok' }, null, 2))
await browser.close()

async function dismissFirstRun(page) {
  const target = page.getByRole('button', { name: /^(Configure later|Continue)$/, exact: true })
  try {
    await target.first().waitFor({ state: 'visible', timeout: 8000 })
  } catch {
    const textTarget = page.getByText('Continue', { exact: true }).last()
    if (await textTarget.count() === 0) return
    await textTarget.click({ force: true })
    await page.waitForTimeout(800)
    return
  }
  await target.first().click({ force: true })
  await page.waitForTimeout(800)
}

async function ensureWorkspace(page) {
  const workspace = process.env.DSH_ACCEPTANCE_WORKSPACE
  if (!workspace) return
  const name = workspace.split(sep).filter(Boolean).at(-1)
  if (name !== undefined && await page.getByText(name, { exact: true }).count()) return
  const chooser = page.getByRole('button', { name: 'Choose workspace', exact: true })
  if (await chooser.count() === 0) throw new Error('Workspace chooser is not available')
  await chooser.click({ force: true })
  const dialog = page.getByRole('dialog', { name: 'Select Workspace Directory', exact: true })
  if (await dialog.count()) {
    const editPath = dialog.locator('button[aria-label="Edit path"]')
    if (await editPath.count()) {
      await editPath.evaluate(element => element.click())
      const pathInput = dialog.locator('input[aria-label="Edit path"]')
      await pathInput.fill(resolve(workspace))
      await pathInput.press('Enter')
    }
    await page.waitForTimeout(250)
    await dialog.getByRole('button', { name: 'Open', exact: true }).click({ force: true })
    await page.waitForTimeout(800)
    return
  }
  const add = page.getByText('Add workspace…', { exact: true })
  if (await add.count()) await add.click({ force: true })
  const home = process.env.HOME
  if (!home) throw new Error('HOME is required for workspace browser verification')
  const path = relative(home, resolve(workspace))
  if (path.startsWith('..') || path === '') throw new Error('DSH_ACCEPTANCE_WORKSPACE must be below HOME')
  for (const segment of path.split(sep).filter(Boolean)) {
    const entry = page.getByText(segment, { exact: true }).last()
    await entry.waitFor({ state: 'visible', timeout: 5000 })
    await entry.locator('..').evaluate(element => element.click())
    await page.waitForTimeout(150)
  }
  await page.getByRole('button', { name: 'Open', exact: true }).click({ force: true })
  await page.waitForTimeout(1000)
}

async function verifyPluginConfiguration(page) {
  const settings = page.locator('button[title="Settings"]')
  if (await settings.count() === 0) throw new Error('A2A settings button is not visible')
  await settings.last().click({ force: true })
  await page.getByText('Mailbox account', { exact: true }).waitFor({ state: 'visible', timeout: 10000 })
  for (const label of ['Mailbox password or authorization code', 'Advanced connection settings']) {
    if (await page.getByText(label, { exact: true }).count() === 0) throw new Error(`A2A configuration field is missing: ${label}`)
  }
  const account = page.locator('label').filter({ hasText: 'Mailbox account' }).locator('input')
  const password = page.locator('label').filter({ hasText: 'Mailbox password' }).locator('input')
  if (await account.count() !== 1 || await password.count() !== 1) throw new Error('A2A account inputs are missing')
  await page.getByText('Advanced connection settings', { exact: true }).click({ force: true })
  const baseUrl = page.locator('label').filter({ hasText: 'HTTP/JMAP URL' }).locator('input')
  const smtpHost = page.locator('label').filter({ hasText: 'SMTP host' }).locator('input')
  const smtpPort = page.locator('label').filter({ hasText: 'SMTP port' }).locator('input')
  if (await baseUrl.count() !== 1 || await smtpHost.count() !== 1 || await smtpPort.count() !== 1) throw new Error('Advanced connection inputs are missing')
  const expectedBaseUrl = process.env.EXPECTED_MAIL_BASE_URL ?? ''
  const expectedSmtpHost = process.env.EXPECTED_SMTP_HOST ?? ''
  const expectedSmtpPort = process.env.EXPECTED_SMTP_PORT ?? ''
  if (await baseUrl.inputValue() !== expectedBaseUrl) throw new Error('Unexpected HTTP/JMAP endpoint')
  if (await smtpHost.inputValue() !== expectedSmtpHost) throw new Error('Unexpected SMTP host')
  if (await smtpPort.inputValue() !== expectedSmtpPort) throw new Error('Unexpected SMTP port')
}

function findPlaywright() {
  return undefined
}

function findChrome() {
  return execFileSync('sh', ['-lc', 'command -v google-chrome || command -v chromium || command -v chromium-browser'], { encoding: 'utf8' }).trim()
}
