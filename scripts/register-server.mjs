import { randomUUID } from 'node:crypto'
import { createPermissionStore, permissionCookieName } from './permission-store.mjs'

export const DEFAULT_DOMAIN = 'example.test'
export const DEFAULT_GROUP = 'default'

const MAX_BODY_BYTES = 16 * 1024

export function validateRegistrationInput(value, domain = DEFAULT_DOMAIN) {
  if (value === null || typeof value !== 'object') throw new Error('请求内容无效。')
  const input = value
  const prefix = typeof input.prefix === 'string' ? input.prefix.trim().toLowerCase() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const confirmPassword = typeof input.confirmPassword === 'string' ? input.confirmPassword : ''
  const groupName = typeof input.groupName === 'string' ? input.groupName.trim() : ''
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(prefix) || prefix.includes('..')) {
    throw new Error('邮箱前缀只能使用字母、数字、点、短横线和下划线，长度为 1 到 64 个字符。')
  }
  if (password.length === 0 || password.length > 256) throw new Error('密码不能为空。')
  if (password !== confirmPassword) throw new Error('两次输入的密码不一致。')
  return { prefix, password, email: `${prefix}@${domain}`, ...(groupName ? { groupName } : {}) }
}

function json(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

function adminPermissionsPage() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>跨组权限管理</title><style>
  body{margin:0;background:linear-gradient(135deg,#f5f7fb,#eef3ff);color:#172033;font-family:system-ui,sans-serif}main{width:min(94vw,900px);margin:40px auto;padding:32px;background:#fff;border:1px solid #dde3ee;border-radius:18px;box-shadow:0 18px 45px #1d355714}h1{margin-top:0}label{display:block;margin:12px 0 6px;font-weight:600}input,select{box-sizing:border-box;width:100%;padding:11px 12px;border:1px solid #cbd4e2;border-radius:9px;font:inherit;background:#fff}button{padding:10px 14px;border:0;border-radius:9px;background:#2563eb;color:white;font-weight:700;cursor:pointer;margin-top:14px;transition:transform .15s,box-shadow .15s}button:hover{box-shadow:0 5px 14px #2563eb33;transform:translateY(-1px)}.danger{background:#b42318}.hidden{display:none}.row{display:grid;grid-template-columns:2fr 1fr auto auto;gap:12px;align-items:end;border-top:1px solid #e5eaf2;padding:14px 0}.checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:20px 0 4px}.permission-option{box-sizing:border-box;display:flex;align-items:center;gap:12px;min-height:64px;margin:0;padding:14px 16px;border:1px solid #d6deeb;border-radius:12px;background:#fbfcff;color:#334155;font-weight:600;cursor:pointer;transition:border-color .15s,background .15s,box-shadow .15s}.permission-option:hover{border-color:#8aa9e8;background:#f6f9ff}.permission-option:has(input:checked){border-color:#2563eb;background:#eff5ff;box-shadow:0 0 0 3px #2563eb18;color:#17459b}.permission-option:focus-within{outline:3px solid #2563eb33;outline-offset:2px}.permission-option input{flex:0 0 auto;width:22px;height:22px;margin:0;accent-color:#2563eb}.permission-option span{line-height:1.35}.message{min-height:24px;margin-top:12px;color:#b42318}@media(max-width:700px){.row{grid-template-columns:1fr}.checks{grid-template-columns:1fr;margin-top:18px}}
  </style></head><body><main><h1>跨组权限管理</h1><section id="login"><form id="loginForm"><label>管理员密码</label><input id="password" type="password" autocomplete="current-password" required><button>登录</button></form></section><section id="panel" class="hidden"><p>跨组权限按用户和目标分组授权。对话权限与共享记忆权限独立生效。</p><form id="grantForm"><label>用户邮箱</label><input id="subjectEmail" type="email" required><label>目标分组</label><select id="targetGroup" required></select><div class="checks"><label class="permission-option"><input id="conversation" type="checkbox"><span>跨组对话</span></label><label class="permission-option"><input id="memory" type="checkbox"><span>跨组共享记忆</span></label></div><button>保存授权</button></form><button id="logout" class="danger">退出</button><div id="message" class="message"></div><div id="grants"></div></section></main><script>
  const login=document.querySelector('#login'),panel=document.querySelector('#panel'),message=document.querySelector('#message'),groups=document.querySelector('#targetGroup'),grants=document.querySelector('#grants');
  async function api(path,init){const r=await fetch(path,{...init,headers:{'content-type':'application/json',...(init&&init.headers||{})}});const b=await r.json().catch(()=>({}));if(!r.ok)throw Error(b.error||'请求失败');return b}
  async function load(){try{const b=await api('/admin/permissions/api/state');login.classList.add('hidden');panel.classList.remove('hidden');groups.replaceChildren(...b.groups.map(g=>new Option(g.label||g.name,g.id)));grants.innerHTML='';for(const g of b.grants){const row=document.createElement('div');row.className='row';row.innerHTML='<div><strong>'+g.subjectEmail+'</strong><br><small>'+g.targetGroupId+'</small></div><div>'+[g.conversation?'对话':'',g.memory?'记忆':''].filter(Boolean).join('、')||'无权限'+'</div><button data-edit>编辑</button><button data-delete class="danger">删除</button>';row.querySelector('[data-edit]').onclick=()=>{subjectEmail.value=g.subjectEmail;targetGroup.value=g.targetGroupId;conversation.checked=!!g.conversation;memory.checked=!!g.memory};row.querySelector('[data-delete]').onclick=async()=>{await api('/admin/permissions/api/grants',{method:'DELETE',body:JSON.stringify({subjectEmail:g.subjectEmail,targetGroupId:g.targetGroupId})});load()};grants.append(row)}}catch(e){login.classList.remove('hidden');panel.classList.add('hidden');message.textContent=e.message}}
  loginForm.onsubmit=async e=>{e.preventDefault();try{await api('/admin/permissions/api/login',{method:'POST',body:JSON.stringify({password:password.value})});password.value='';message.textContent='';await load()}catch(e){message.textContent=e.message}};
  grantForm.onsubmit=async e=>{e.preventDefault();try{await api('/admin/permissions/api/grants',{method:'PUT',body:JSON.stringify({subjectEmail:subjectEmail.value,targetGroupId:targetGroup.value,conversation:conversation.checked,memory:memory.checked})});message.textContent='已保存';await load()}catch(e){message.textContent=e.message}};
  logout.onclick=async()=>{await api('/admin/permissions/api/logout',{method:'POST'});load()};load();
  </script></body></html>`
}

function registrationPage(domain) {
  const safeDomain = JSON.stringify(domain)
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>注册 A2A 邮箱</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f5f7fb; color: #172033; }
    main { width: min(92vw, 420px); padding: 32px; border: 1px solid #dde3ee; border-radius: 16px; background: white; box-shadow: 0 12px 32px #1d355711; }
    h1 { margin: 0 0 8px; font-size: 24px; }
    p { color: #5a6578; line-height: 1.6; }
    label { display: block; margin: 18px 0 6px; font-weight: 600; }
    input, select { box-sizing: border-box; width: 100%; padding: 11px 12px; border: 1px solid #cbd4e2; border-radius: 8px; font: inherit; background: white; }
    .address { display: flex; align-items: center; gap: 6px; }
    .address span { color: #5a6578; white-space: nowrap; }
    button { width: 100%; margin-top: 24px; padding: 12px; border: 0; border-radius: 8px; background: #2563eb; color: white; font: inherit; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    .message { min-height: 24px; margin-top: 16px; }
    .error { color: #b42318; }
    .success { color: #137333; word-break: break-word; }
    code { word-break: break-word; }
  </style>
</head>
<body>
<main>
  <h1>注册 A2A 邮箱</h1>
  <form id="form">
    <label for="prefix">邮箱地址</label>
    <div class="address"><input id="prefix" name="prefix" autocomplete="username" required maxlength="64"><span>@${domain}</span></div>
    <label for="groupName">所属分组</label>
    <select id="groupName" name="groupName" required><option value="">正在加载分组…</option></select>
    <label for="password">密码</label>
    <input id="password" name="password" type="password" autocomplete="new-password" required>
    <label for="confirmPassword">确认密码</label>
    <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" required>
    <button id="submit" type="submit">注册邮箱</button>
  </form>
  <div id="message" class="message" role="status"></div>
</main>
<script>
  const domain = ${safeDomain}
  const form = document.querySelector('#form')
  const button = document.querySelector('#submit')
  const message = document.querySelector('#message')
  const groupSelect = document.querySelector('#groupName')
  fetch('/register/api/groups', { cache: 'no-store' }).then(async response => {
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error || '分组列表暂时不可用。')
    const groups = Array.isArray(result.groups) ? result.groups : []
    groupSelect.replaceChildren(...groups.map(group => {
      const option = document.createElement('option')
      option.value = group.name
      option.textContent = group.label || group.name
      return option
    }))
    if (groups.length === 1) groupSelect.value = groups[0].name
    if (groups.length === 0) throw new Error('当前没有可注册的邮箱分组。')
  }).catch(error => {
    groupSelect.replaceChildren(new Option(error instanceof Error ? error.message : '分组列表暂时不可用。', ''))
    groupSelect.disabled = true
    button.disabled = true
    message.className = 'message error'
    message.textContent = error instanceof Error ? error.message : '分组列表暂时不可用。'
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(form))
    message.className = 'message'
    message.textContent = ''
    if (data.password !== data.confirmPassword) {
      message.className = 'message error'
      message.textContent = '两次输入的密码不一致。'
      return
    }
    button.disabled = true
    try {
      const response = await fetch('/register/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || '注册失败。')
      form.reset()
      message.className = 'message success'
      message.innerHTML = '注册成功：<code>' + result.email + '</code><br>请保存邮箱地址，并把它提供给 dsh 安装助手。'
    } catch (error) {
      message.className = 'message error'
      message.textContent = error instanceof Error ? error.message : '注册失败。'
    } finally {
      button.disabled = false
    }
  })
</script>
</body>
</html>`
}

function passwordResetPage(domain) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>重置 A2A 邮箱密码</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f5f7fb; color: #172033; }
    main { width: min(92vw, 420px); padding: 32px; border: 1px solid #dde3ee; border-radius: 16px; background: white; box-shadow: 0 12px 32px #1d355711; }
    h1 { margin: 0 0 8px; font-size: 24px; }
    p { color: #5a6578; line-height: 1.6; }
    label { display: block; margin: 18px 0 6px; font-weight: 600; }
    input { box-sizing: border-box; width: 100%; padding: 11px 12px; border: 1px solid #cbd4e2; border-radius: 8px; font: inherit; }
    button { width: 100%; margin-top: 24px; padding: 12px; border: 0; border-radius: 8px; background: #2563eb; color: white; font: inherit; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    .message { min-height: 24px; margin-top: 16px; }
    .error { color: #b42318; }
    .success { color: #137333; }
  </style>
</head>
<body>
<main>
  <h1>重置 A2A 邮箱密码</h1>
  <p>管理员可以为已有邮箱账号设置新密码。</p>
  <form id="form">
    <label for="email">邮箱地址</label>
    <input id="email" name="email" type="email" autocomplete="username" placeholder="name@${domain}" required>
    <label for="password">新密码</label>
    <input id="password" name="password" type="password" autocomplete="new-password" required>
    <label for="confirmPassword">确认新密码</label>
    <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" required>
    <button id="submit" type="submit">重置密码</button>
  </form>
  <div id="message" class="message" role="status"></div>
</main>
<script>
  const form = document.querySelector('#form')
  const button = document.querySelector('#submit')
  const message = document.querySelector('#message')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(form))
    message.className = 'message'
    message.textContent = ''
    if (data.password !== data.confirmPassword) {
      message.className = 'message error'
      message.textContent = '两次输入的密码不一致。'
      return
    }
    button.disabled = true
    try {
      const response = await fetch('/admin/api/password-reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || '密码重置失败。')
      form.reset()
      message.className = 'message success'
      message.textContent = '密码已重置，请使用新密码登录。'
    } catch (error) {
      message.className = 'message error'
      message.textContent = error instanceof Error ? error.message : '密码重置失败。'
    } finally {
      button.disabled = false
    }
  })
</script>
</body>
</html>`
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求内容过大。'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('请求内容无效。'))
      }
    })
    request.on('error', reject)
  })
}

function basicAuth(user, password) {
  return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
}

async function jmapCall(config, method, args, using = ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail']) {
  const response = await fetch(`${config.stalwartBaseUrl.replace(/\/$/, '')}/jmap/`, {
    method: 'POST',
    headers: {
      authorization: basicAuth(config.adminUser, config.adminPassword),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      using,
      methodCalls: [[method, args, '0']],
    }),
  })
  if (!response.ok) throw new Error(`Stalwart 管理接口返回 HTTP ${response.status}。`)
  const body = await response.json()
  const result = body.methodResponses?.[0]
  if (!Array.isArray(result) || result[0] === 'error') throw new Error('Stalwart 管理接口返回了无效响应。')
  if (result[0] !== method) throw new Error(`Stalwart 未执行 ${method}。`)
  if (result[1]?.type) throw new Error(result[1].description || `Stalwart 拒绝了 ${method}。`)
  for (const key of ['notCreated', 'notUpdated', 'notDestroyed']) {
    const failures = result[1]?.[key]
    if (failures !== undefined && Object.keys(failures).length > 0) {
      const first = Object.values(failures)[0]
      throw new Error(first?.description || `Stalwart 未完成 ${method}。`)
    }
  }
  return result[1]
}

async function resolveAdminAccountId(config) {
  const response = await fetch(`${config.stalwartBaseUrl.replace(/\/$/, '')}/jmap/session`, {
    headers: { authorization: basicAuth(config.adminUser, config.adminPassword) },
  })
  if (!response.ok) throw new Error(`Stalwart 会话接口返回 HTTP ${response.status}。`)
  const session = await response.json()
  const accountId = session.primaryAccounts?.['urn:ietf:params:jmap:principals']
    || session.primaryAccounts?.['urn:ietf:params:jmap:mail']
  if (typeof accountId !== 'string' || accountId.length === 0) throw new Error('无法确定 Stalwart 管理账号。')
  return accountId
}

async function createAccount(config, input) {
  const adminAccountId = await resolveAdminAccountId(config)
  const [domainResult, accountResult] = await Promise.all([
    jmapCall(config, 'x:Domain/get', { accountId: adminAccountId, ids: null }),
    jmapCall(config, 'x:Account/get', { accountId: adminAccountId, ids: null }),
  ])
  const domain = domainResult.list?.find(item => item.name === config.domain)
  if (domain === undefined) throw new Error(`Stalwart 中没有找到域名 ${config.domain}。`)
  const requestedGroup = input.groupName || config.group
  const group = accountResult.list?.find(item => item['@type'] === 'Group' && item.name === requestedGroup)
  if (group === undefined) throw new Error(`Stalwart 中没有找到可用分组 ${requestedGroup}。`)
  const duplicate = accountResult.list?.find(item => item.emailAddress?.toLowerCase() === input.email.toLowerCase())
  if (duplicate !== undefined) throw new Error('这个邮箱前缀已经注册。')

  const createKey = `registration-${randomUUID()}`
  const created = await jmapCall(config, 'x:Account/set', {
    accountId: adminAccountId,
    create: {
      [createKey]: {
        '@type': 'User',
        name: input.prefix,
        domainId: domain.id,
        roles: { '@type': 'User' },
        ...(group ? { memberGroupIds: { [group.id]: true } } : {}),
        credentials: { '0': { '@type': 'Password', secret: input.password } },
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai',
      },
    },
  })
  const accountId = created.created?.[createKey]?.id
  if (typeof accountId !== 'string') throw new Error('Stalwart 未返回新账号 ID。')
  return { email: input.email }
}

async function updateAccountPassword(config, adminAccountId, accountId, password) {
  const updated = await jmapCall(config, 'x:Account/set', {
    accountId: adminAccountId,
    update: {
      [accountId]: { credentials: { '0': { '@type': 'Password', secret: password } } },
    },
  })
  if (!updated.updated?.[accountId] && !Object.prototype.hasOwnProperty.call(updated.updated || {}, accountId)) {
    throw new Error('Stalwart 未确认密码更新。')
  }
}

async function resetAccountPassword(config, email, password) {
  const adminAccountId = await resolveAdminAccountId(config)
  const accountResult = await jmapCall(config, 'x:Account/get', { accountId: adminAccountId, ids: null })
  const account = accountResult.list?.find(item => item.emailAddress?.toLowerCase() === email.toLowerCase())
  if (account === undefined) throw new Error('没有找到这个邮箱账号。')
  await updateAccountPassword(config, adminAccountId, account.id, password)
  return { email: account.emailAddress }
}

export function directoryEntriesFromRecords(list, domain = DEFAULT_DOMAIN) {
  const entries = new Map()
  for (const item of list || []) {
    if (item === null || typeof item !== 'object') continue
    const emails = []
    for (const value of [item.email, item.emailAddress]) {
      if (typeof value === 'string') emails.push(value)
    }
    for (const key of ['emails', 'emailAddresses']) {
      if (!Array.isArray(item[key])) continue
      for (const value of item[key]) if (typeof value === 'string') emails.push(value)
    }
    const type = String(item['@type'] || item.type || '')
    if (/^group$/i.test(type)) continue
    const summary = typeof item.description === 'string' && item.description.trim()
      ? item.description.trim()
      : /^group$/i.test(type) ? 'group' : null
    for (const raw of emails) {
      const email = raw.trim()
      if (!email.includes('@')) continue
      const key = email.toLowerCase()
      if (!entries.has(key)) entries.set(key, { email, summary })
    }
  }
  return [...entries.values()].sort((left, right) => left.email.localeCompare(right.email))
}

async function listPrincipals(config, accountId) {
  const using = ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:principals']
  try {
    const queried = await jmapCall(config, 'Principal/query', { accountId }, using)
    const ids = Array.isArray(queried.ids) ? queried.ids : []
    if (ids.length > 0) {
      const got = await jmapCall(config, 'Principal/get', { accountId, ids }, using)
      if (Array.isArray(got.list) && got.list.length > 0) return got.list
    }
  } catch {
    // Older servers only implement Principal/get.
  }
  try {
    const got = await jmapCall(config, 'Principal/get', { accountId, ids: null }, using)
    return Array.isArray(got.list) ? got.list : []
  } catch {
    return []
  }
}

async function listRegisteredAccounts(config) {
  const adminAccountId = await resolveAdminAccountId(config)
  const principals = await listPrincipals(config, adminAccountId)
  let accounts = []
  let accountError
  try {
    const accountResult = await jmapCall(config, 'x:Account/get', { accountId: adminAccountId, ids: null })
    accounts = accountResult.list || []
  } catch (error) {
    accountError = error
  }
  if (principals.length === 0 && accountError) throw accountError
  let lists = []
  try {
    const listResult = await jmapCall(config, 'x:MailingList/get', { accountId: adminAccountId, ids: null })
    lists = listResult.list || []
  } catch {
    lists = []
  }
  return directoryEntriesFromRecords([...principals, ...accounts, ...lists], config.domain)
}

export function groupEntriesFromAccounts(accounts, domain = DEFAULT_DOMAIN) {
  const groups = (accounts || []).filter(item => item && typeof item === 'object' && item['@type'] === 'Group')
  const users = (accounts || []).filter(item => item && typeof item === 'object' && item['@type'] === 'User')
  return groups
    .filter(group => typeof group.id === 'string' && typeof group.name === 'string' && group.name.trim() !== '')
    .map(group => {
      const members = users
        .filter(user => user.memberGroupIds && user.memberGroupIds[group.id] === true)
        .map(user => typeof user.emailAddress === 'string' && user.emailAddress.trim()
          ? user.emailAddress.trim().toLowerCase()
          : typeof user.name === 'string' && user.name.trim() ? `${user.name.trim()}@${domain}`.toLowerCase() : '')
        .filter(Boolean)
      return {
        id: group.id,
        name: group.name.trim(),
        emailAddress: typeof group.emailAddress === 'string' && group.emailAddress.trim()
          ? group.emailAddress.trim()
          : `${group.name.trim()}@${domain}`,
        label: group.name.trim(),
        members: [...new Set(members)],
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name))
}

async function listGroups(config) {
  const adminAccountId = await resolveAdminAccountId(config)
  const accountResult = await jmapCall(config, 'x:Account/get', { accountId: adminAccountId, ids: null })
  return groupEntriesFromAccounts(accountResult.list || [], config.domain)
}

function normalizeMailbox(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export function createRegistrationHandler(options = {}) {
  const config = {
    stalwartBaseUrl: options.stalwartBaseUrl || process.env.AMI_STALWART_BASE_URL || 'http://127.0.0.1:8100',
    adminUser: options.adminUser || process.env.AMI_STALWART_ADMIN_USER,
    adminPassword: options.adminPassword || process.env.AMI_STALWART_ADMIN_PASSWORD,
    domain: options.domain || process.env.AMI_MAIL_DOMAIN || DEFAULT_DOMAIN,
    group: options.group || process.env.AMI_MAIL_GROUP || DEFAULT_GROUP,
  }
  const permissions = options.permissionStore || createPermissionStore({ path: options.permissionStorePath })
  return async (request, response) => {
    const url = new URL(request.url || '/', 'http://registration.local')
    if (url.pathname === '/register' || url.pathname === '/register/') {
      if (request.method !== 'GET') { response.writeHead(405, { allow: 'GET' }); response.end(); return }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(registrationPage(config.domain))
      return true
    }
    if (url.pathname === '/admin/permissions' || url.pathname === '/admin/permissions/') {
      if (request.method !== 'GET') { response.writeHead(405, { allow: 'GET' }); response.end(); return true }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(adminPermissionsPage())
      return true
    }
    if (url.pathname === '/admin/permissions/api/login') {
      if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST' }); response.end(); return true }
      try {
        const body = await readBody(request)
        if (!await permissions.authenticate(body.password)) { json(response, 401, { error: '管理员密码错误。' }); return true }
        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': `${permissionCookieName()}=${encodeURIComponent(await permissions.issueToken())}; Path=/; HttpOnly; SameSite=Lax` })
        response.end(JSON.stringify({ ok: true }))
      } catch (error) { json(response, 400, { error: error instanceof Error ? error.message : '登录失败。' }) }
      return true
    }
    if (url.pathname === '/admin/permissions/api/logout') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'set-cookie': `${permissionCookieName()}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` }); response.end(JSON.stringify({ ok: true })); return true
    }
    if (url.pathname === '/admin/permissions/api/state') {
      if (!(await permissions.isAdminRequest(request))) { json(response, 401, { error: '需要管理员登录。' }); return true }
      try { json(response, 200, { groups: await listGroups(config), grants: await permissions.list() }) } catch (error) { json(response, 502, { error: error instanceof Error ? error.message : '权限数据暂时不可用。' }) }
      return true
    }
    if (url.pathname === '/admin/permissions/api/grants') {
      if (!(await permissions.isAdminRequest(request))) { json(response, 401, { error: '需要管理员登录。' }); return true }
      try {
        const body = await readBody(request)
        const knownGroups = await listGroups(config)
        const knownSubject = knownGroups.some(group => group.members.includes(String(body.subjectEmail || '').trim().toLowerCase()))
        if (!knownSubject || !knownGroups.some(group => group.id === String(body.targetGroupId || '').trim())) throw new Error('用户或目标分组不存在。')
        if (request.method === 'PUT' || request.method === 'POST') json(response, 200, await permissions.upsert(body))
        else if (request.method === 'DELETE') json(response, 200, { removed: await permissions.remove(body.subjectEmail, body.targetGroupId) })
        else { response.writeHead(405, { allow: 'PUT, POST, DELETE' }); response.end() }
      } catch (error) { json(response, 400, { error: error instanceof Error ? error.message : '权限操作失败。' }) }
      return true
    }
    if (url.pathname === '/register/api/permissions/check') {
      if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST' }); response.end(); return true }
      try {
        const body = await readBody(request)
        const subjectEmail = typeof body.subjectEmail === 'string' ? body.subjectEmail.trim().toLowerCase() : ''
        const targetGroupId = typeof body.targetGroupId === 'string' ? body.targetGroupId.trim() : ''
        const kind = body.kind === 'memory' ? 'memory' : body.kind === 'conversation' ? 'conversation' : ''
        const groups = await listGroups(config)
        const target = groups.find(group => group.id === targetGroupId)
        if (!subjectEmail || !target || !kind) { json(response, 200, { allowed: false }); return true }
        json(response, 200, { allowed: await permissions.allows(subjectEmail, targetGroupId, kind), targetGroupId })
      } catch (error) { json(response, 503, { error: error instanceof Error ? error.message : '权限服务暂时不可用。' }) }
      return true
    }
    if (url.pathname === '/admin/password-reset' || url.pathname === '/admin/password-reset/') {
      if (request.method !== 'GET') { response.writeHead(405, { allow: 'GET' }); response.end(); return true }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(passwordResetPage(config.domain))
      return true
    }
    if (url.pathname === '/admin/api/password-reset') {
      if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST' }); response.end(); return true }
      if (typeof config.adminUser !== 'string' || typeof config.adminPassword !== 'string') {
        json(response, 503, { error: '密码重置服务尚未配置管理员凭据。' })
        return true
      }
      try {
        const body = await readBody(request)
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        const password = typeof body.password === 'string' ? body.password : ''
        const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : ''
        if (!email || !email.endsWith(`@${config.domain}`)) throw new Error(`邮箱地址必须使用 @${config.domain}。`)
        if (password.length === 0 || password.length > 256) throw new Error('密码不能为空。')
        if (password !== confirmPassword) throw new Error('两次输入的密码不一致。')
        json(response, 200, await resetAccountPassword(config, email, password))
      } catch (error) {
        json(response, 400, { error: error instanceof Error ? error.message : '密码重置失败。' })
      }
      return true
    }
    if (url.pathname === '/register/api/directory') {
      if (request.method !== 'GET') { response.writeHead(405, { allow: 'GET' }); response.end(); return true }
      if (typeof config.adminUser !== 'string' || typeof config.adminPassword !== 'string') {
        json(response, 503, { error: '目录服务尚未配置管理员凭据。' })
        return true
      }
      try {
        json(response, 200, { agents: await listRegisteredAccounts(config) })
      } catch (error) {
        json(response, 502, { error: error instanceof Error ? error.message : '邮箱目录暂时不可用。' })
      }
      return true
    }
    if (url.pathname === '/register/api/groups') {
      if (request.method !== 'GET') { response.writeHead(405, { allow: 'GET' }); response.end(); return true }
      if (typeof config.adminUser !== 'string' || typeof config.adminPassword !== 'string') {
        json(response, 503, { error: '注册服务尚未配置管理员凭据。' })
        return true
      }
      try {
        json(response, 200, { groups: await listGroups(config) })
      } catch (error) {
        json(response, 502, { error: error instanceof Error ? error.message : '分组列表暂时不可用。' })
      }
      return true
    }
    if (url.pathname !== '/register/api/register') return false
    if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST' }); response.end(); return true }
    if (typeof config.adminUser !== 'string' || typeof config.adminPassword !== 'string') {
      json(response, 503, { error: '注册服务尚未配置管理员凭据。' })
      return true
    }
    try {
      const input = validateRegistrationInput(await readBody(request), config.domain)
      const result = await createAccount(config, input)
      json(response, 201, result)
    } catch (error) {
      const message = error instanceof Error ? error.message : '注册失败。'
      json(response, message.includes('已经注册') ? 409 : 400, { error: message })
    }
    return true
  }
}
