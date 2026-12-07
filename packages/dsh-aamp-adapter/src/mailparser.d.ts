declare module 'mailparser' {
  interface ParsedAddress {
    address?: string
    name?: string
  }

  interface ParsedAttachment {
    filename?: string
    contentType: string
    size?: number
    content: Buffer
  }

  interface ParsedMail {
    headers: Map<string, unknown>
    from?: { value?: ParsedAddress[] }
    subject?: string
    text?: string
    attachments: ParsedAttachment[]
  }

  export function simpleParser(source: Buffer): Promise<ParsedMail>
}
