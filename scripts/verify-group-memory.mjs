#!/usr/bin/env node

/**
 * Read-only deployment check for the Group directory and optional Mem0 endpoint.
 * It never creates accounts, changes memberships, writes memories, or prints credentials.
 */

function option(name, fallback) {
  const index = process.argv.indexOf(name)
  const value = index >= 0 ? process.argv[index + 1] : undefined
  return value === undefined || value.startsWith('--') ? fallback : value
}

function requiredOption(name) {
  const value = option(name)
  if (!value) throw new Error(`${name} is required`)
  return value
}

const baseUrl = requiredOption('--base-url').replace(/\/$/, '')
const groupName = option('--group', 'test')
const mailbox = option('--mailbox', process.env.AMI_MEM0_MAILBOX)
const expectedMembers = process.argv
  .flatMap((value, index) => value === '--member' && process.argv[index + 1] ? [process.argv[index + 1].trim().toLowerCase()] : [])
  .filter(Boolean)
const mem0Url = option('--mem0-url')?.replace(/\/$/, '')

const groupResponse = await fetch(`${baseUrl}/register/api/groups`, { headers: { accept: 'application/json' }, cache: 'no-store' })
if (!groupResponse.ok) throw new Error(`Group directory returned HTTP ${groupResponse.status}`)
const groupBody = await groupResponse.json()
if (!groupBody || !Array.isArray(groupBody.groups)) throw new Error('Group directory response is invalid')
const group = groupBody.groups.find(item => item?.name === groupName)
if (!group) throw new Error(`Group ${groupName} was not found`)

const members = new Set(Array.isArray(group.members) ? group.members.map(value => String(value).toLowerCase()) : [])
const missingMembers = expectedMembers.filter(email => !members.has(email))
if (missingMembers.length > 0) throw new Error(`Group ${groupName} is missing expected members: ${missingMembers.join(', ')}`)

const result = {
  group: { id: group.id, name: group.name, memberCount: members.size },
  expectedMembers: expectedMembers.length,
  status: 'group-ok',
}

if (mem0Url) {
  const params = new URLSearchParams({ app_id: 'ami2', user_id: `group:${group.id}`, query: 'ami2-group-memory-acceptance', limit: '1' })
  const headers = { accept: 'application/json' }
  if (mailbox) headers['x-ami-mailbox'] = mailbox
  if (process.env.AMI_MEM0_API_KEY) headers.authorization = `Bearer ${process.env.AMI_MEM0_API_KEY}`
  const memoryResponse = await fetch(`${mem0Url}/v1/memories/?${params}`, { headers })
  if (!memoryResponse.ok) throw new Error(`Mem0 returned HTTP ${memoryResponse.status}`)
  result.memory = { status: 'mem0-ok', groupScope: `group:${group.id}` }
}

console.log(JSON.stringify(result, null, 2))
