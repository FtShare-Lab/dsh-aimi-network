import { resolveMx as defaultResolveMx } from 'node:dns/promises'

export type MailProvider = 'auto' | 'gmail' | 'qq' | 'wecom' | 'generic'

export interface MailProviderDefaults {
  smtpHost: string
  smtpPort: number
  imapHost: string
  imapPort: number
  imapSecure: boolean
  receiveProtocol: 'imap' | 'jmap' | 'auto'
  authMode: 'password' | 'oauth2'
}

export interface ResolvedMailTransport extends MailProviderDefaults {
  provider: Exclude<MailProvider, 'auto'>
  baseUrl: string
}

export type MxLookup = (hostname: string) => Promise<Array<{ exchange: string; priority: number }>>

const PROVIDER_DEFAULTS: Record<Exclude<MailProvider, 'auto'>, MailProviderDefaults> = {
  gmail: {
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    imapSecure: true,
    receiveProtocol: 'imap',
    authMode: 'oauth2',
  },
  qq: {
    smtpHost: 'smtp.qq.com',
    smtpPort: 465,
    imapHost: 'imap.qq.com',
    imapPort: 993,
    imapSecure: true,
    receiveProtocol: 'imap',
    authMode: 'password',
  },
  wecom: {
    smtpHost: 'smtp.exmail.qq.com',
    smtpPort: 465,
    imapHost: 'imap.exmail.qq.com',
    imapPort: 993,
    imapSecure: true,
    receiveProtocol: 'imap',
    authMode: 'password',
  },
  generic: {
    smtpHost: '',
    smtpPort: 587,
    imapHost: '',
    imapPort: 993,
    imapSecure: true,
    receiveProtocol: 'auto',
    authMode: 'password',
  },
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, '')
}

function emailDomain(email: string): string {
  const at = email.lastIndexOf('@')
  return at >= 0 ? normalize(email.slice(at + 1)) : ''
}

function isGmailMx(exchange: string): boolean {
  const host = normalize(exchange)
  return host === 'gmail.com' || host.endsWith('.gmail.com') || host === 'google.com' || host.endsWith('.google.com')
}

function isWecomMx(exchange: string): boolean {
  const host = normalize(exchange)
  return /^mxbiz\d*\.qq\.com$/.test(host) || host.endsWith('.exmail.qq.com')
}

/**
 * Resolve a provider without exposing transport details to the user.
 * Custom enterprise domains are identified from their MX records when the
 * provider was left at auto; an explicit provider always takes precedence.
 */
export async function resolveMailProvider(
  email: string,
  requested: MailProvider = 'auto',
  resolveMx: MxLookup = defaultResolveMx,
): Promise<Exclude<MailProvider, 'auto'>> {
  if (requested !== 'auto') return requested
  const domain = emailDomain(email)
  if (domain === 'gmail.com' || domain === 'googlemail.com') return 'gmail'
  if (domain === 'qq.com') return 'qq'
  if (domain === 'exmail.qq.com') return 'wecom'
  if (!domain) return 'generic'
  try {
    const records = await resolveMx(domain)
    if (records.some(record => isGmailMx(record.exchange))) return 'gmail'
    if (records.some(record => isWecomMx(record.exchange))) return 'wecom'
  } catch {
    // DNS discovery is only a convenience. Generic settings remain usable.
  }
  return 'generic'
}

export function mailProviderDefaults(provider: Exclude<MailProvider, 'auto'>): MailProviderDefaults {
  return { ...PROVIDER_DEFAULTS[provider] }
}

export async function resolveMailTransport(input: {
  email: string
  provider?: MailProvider
  baseUrl?: string
  smtpHost?: string
  smtpPort?: number
  imapHost?: string
  imapPort?: number
  imapSecure?: boolean
  receiveProtocol?: 'auto' | 'jmap' | 'imap'
  authMode?: 'auto' | 'password' | 'oauth2'
}, resolveMx: MxLookup = defaultResolveMx): Promise<ResolvedMailTransport> {
  const provider = await resolveMailProvider(input.email, input.provider ?? 'auto', resolveMx)
  const defaults = mailProviderDefaults(provider)
  return {
    provider,
    baseUrl: input.baseUrl?.trim() ?? '',
    smtpHost: input.smtpHost?.trim() || defaults.smtpHost,
    smtpPort: input.smtpPort ?? defaults.smtpPort,
    imapHost: input.imapHost?.trim() || defaults.imapHost,
    imapPort: input.imapPort ?? defaults.imapPort,
    imapSecure: input.imapSecure ?? defaults.imapSecure,
    receiveProtocol: input.receiveProtocol && input.receiveProtocol !== 'auto'
      ? input.receiveProtocol
      : defaults.receiveProtocol,
    authMode: input.authMode && input.authMode !== 'auto' ? input.authMode : defaults.authMode,
  }
}

