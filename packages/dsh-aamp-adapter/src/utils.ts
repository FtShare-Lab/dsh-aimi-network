import { lookup } from 'node:dns/promises'
import type { SendTaskInput } from './types.ts'

/** Empty defaults keep a new installation disconnected until the user configures a provider. */
export const DEFAULT_MAIL_BASE_URL = ''
export const DEFAULT_SMTP_HOST = ''
export const DEFAULT_SHARED_MEMORY_BASE_URL = ''

export interface ResolvedMailEndpoints {
  baseUrl: string
  smtpHost: string
  usedFallback: boolean
}

export async function resolveMailEndpoints(
  baseUrl: string,
  smtpHost: string,
  resolveHost: HostLookup = lookup,
): Promise<ResolvedMailEndpoints> {
  const configuredBaseUrl = baseUrl.trim()
  const configuredSmtpHost = smtpHost.trim()
  // The provider is user-selected. A public build must never guess a host or
  // silently redirect traffic to a deployment-specific fallback.
  return { baseUrl: configuredBaseUrl, smtpHost: configuredSmtpHost, usedFallback: false }
}

export function sharedMemoryEndpointCandidates(configured: string | undefined): string[] {
  const value = configured?.trim()
  if (!value) return []
  return [value]
}

export function attachmentSize(attachments: SendTaskInput['attachments']): number {
  return (attachments ?? []).reduce((total, attachment) => {
    if (typeof attachment.content === 'string') return total + Buffer.byteLength(attachment.content, 'base64')
    return total + attachment.content.byteLength
  }, 0)
}

export type HostLookup = (hostname: string) => Promise<{ address: string }>

const EXPLAINED_PREFIXES = [
  '裸主机名',
  '主机名无法解析',
  '主机名 ',
  '连接被重置',
  '连接超时',
  'baseUrl 不是合法地址',
]

export function explainConnectionFailure(message: string, target?: { baseUrl?: string; smtpHost?: string }): string {
  if (EXPLAINED_PREFIXES.some(prefix => message.startsWith(prefix))) return message
  const where = targetLabel(target)
  const kind = classifyConnectionFailure(message)
  if (kind === 'enotfound') {
    return `主机名无法解析（ENOTFOUND）。请检查邮箱服务地址和 DNS。当前目标：${where}。原始错误：${message}`
  }
  if (kind === 'timeout') {
    return `连接超时（TIMEOUT）。请检查当前网络到 ${where} 的路由和服务监听状态。原始错误：${message}`
  }
  if (kind === 'econnreset') {
    return `连接被重置（ECONNRESET）。请检查邮箱服务的 TLS、代理和网络路由。当前目标：${where}。原始错误：${message}`
  }
  return message
}

export async function preflightBaseUrl(baseUrl: string, resolveHost: HostLookup = lookup): Promise<string | undefined> {
  let hostname: string
  try {
    hostname = new URL(baseUrl).hostname
  } catch {
    return `baseUrl 不是合法地址：${baseUrl}。请填写邮箱服务的 JMAP 地址。`
  }
  if (isIpAddress(hostname)) return undefined
  try {
    const resolved = await resolveHost(hostname)
    if (isClashFakeIp(resolved.address)) {
      return `主机名 ${hostname} 被解析到代理保留地址 ${resolved.address}。请检查 DNS 或代理设置。`
    }
    return undefined
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
    const message = error instanceof Error ? error.message : String(error)
    if (code === 'ENOTFOUND' || message.includes('ENOTFOUND')) {
      if (!hostname.includes('.')) {
        return `裸主机名 ${hostname} 无法解析（ENOTFOUND）。请使用可解析的完整服务域名或 IP 地址。`
      }
      return `主机名 ${hostname} 无法解析（ENOTFOUND）。请检查 DNS 或改用可达地址。`
    }
    return undefined
  }
}

export function classifyConnectionFailure(message: string): 'enotfound' | 'econnreset' | 'timeout' | 'other' {
  const text = message.toLowerCase()
  if (text.includes('enotfound') || text.includes('getaddrinfo')) return 'enotfound'
  if (/\b(etimedout|esockettimedout|und_err_connect_timeout|timeout)\b/i.test(message)) return 'timeout'
  if (text.includes('econnreset') || text.includes('socket hang up')) return 'econnreset'
  return 'other'
}

function targetLabel(target?: { baseUrl?: string; smtpHost?: string }): string {
  const parts = [target?.baseUrl, target?.smtpHost]
    .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
  return parts.length > 0 ? parts.join(' / ') : '目标地址'
}

function isIpAddress(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '')
  if (bare.includes(':')) return true
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(bare)
}

function isClashFakeIp(address: string): boolean {
  const parts = address.split('.').map(part => Number(part))
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false
  return parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)
}
