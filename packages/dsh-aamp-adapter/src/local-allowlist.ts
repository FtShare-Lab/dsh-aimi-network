export function normalizeMailboxAddress(value: string): string {
  return value.trim().toLowerCase()
}

export function normalizeAllowedSender(value: string): string {
  return normalizeMailboxAddress(value)
}

export function isMailboxAddress(value: string): boolean {
  const normalized = normalizeMailboxAddress(value)
  const separator = normalized.lastIndexOf('@')
  return separator > 0 && separator < normalized.length - 1 && !/\s/.test(normalized)
}

export function allowedSenderKey(ownerEmail: string, senderEmail: string): string {
  return `${normalizeMailboxAddress(ownerEmail)}\n${normalizeAllowedSender(senderEmail)}`
}

export function senderIsAllowed(senderEmail: string, allowedSenders: readonly string[]): boolean {
  const normalized = normalizeAllowedSender(senderEmail)
  return normalized !== '' && allowedSenders.some(candidate => normalizeAllowedSender(candidate) === normalized)
}
