export interface ActivationErrorInput {
  passwordRef: string
  connectionState: string
  lastError?: string | undefined
  emailConfigured: boolean
}

function mentionsMissingCredential(input: ActivationErrorInput): boolean {
  const detail = input.lastError?.toLowerCase() ?? ''
  return detail.includes(input.passwordRef.toLowerCase())
    || detail.includes('password')
    || detail.includes('credential')
    || detail.includes('凭据')
}

/** Error text for an outbound call made before the mailbox client exists. */
export function inactiveAdapterMessage(input: ActivationErrorInput): string {
  const missingCredential = input.emailConfigured && (
    mentionsMissingCredential(input)
    || (input.connectionState === 'unconfigured' && !input.lastError)
  )
  if (missingCredential) return `AAMP adapter is not active（缺少凭据 ${input.passwordRef}）`
  if (!input.emailConfigured && input.connectionState === 'unconfigured' && !input.lastError) {
    return 'AAMP adapter is not active（AAMP mailbox is not configured）'
  }
  return `AAMP adapter is not active（${input.lastError ?? 'client is not connected'}）`
}

/**
 * Nodemailer reports an empty SMTP envelope as "No recipients defined".
 * That text is not proof the mailbox address is missing.
 */
export function explainSendFailure(error: unknown, input: ActivationErrorInput & { recipient: string }): Error {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('No recipients defined')) {
    if (input.connectionState !== 'connected' || input.lastError) return new Error(inactiveAdapterMessage(input))
    return new Error(`AAMP 未能投递给 ${input.recipient}：传输层返回 No recipients defined。这不表示该邮箱不存在。请核对完整邮箱地址，并用 aamp_status 检查适配器是否已激活。`)
  }
  return error instanceof Error ? error : new Error(message)
}
