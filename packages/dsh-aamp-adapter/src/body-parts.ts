import { randomUUID } from 'node:crypto'

/**
 * JMAP Email/get in the bundled SDK asks for at most 256 KiB of body text and
 * does not check `isTruncated`. Stay under that so a single part cannot be
 * silently shortened on the receiving server.
 */
export const JMAP_MAX_BODY_VALUE_BYTES = 262_144
export const AAMP_MAX_SINGLE_BODY_BYTES = 200_000
export const AAMP_MAX_PARTS = 16

const PART_HEADER = /^AAMP-PART (\d+)\/(\d+)\ngroup: ([0-9a-f-]{36})\nbytes: (\d+)\n\n/

export interface BodyChunk {
  index: number
  total: number
  groupId: string
  bodyText: string
  payload: string
}

export interface ParsedBodyPart {
  index: number
  total: number
  groupId: string
  declaredBytes: number
  payload: string
}

export type BodyPlan = {
  mode: 'single'
  bodyText: string
} | {
  mode: 'parts'
  groupId: string
  parts: BodyChunk[]
} | {
  mode: 'rejected'
  error: string
}

export function utf8Bytes(value: string): number {
  return Buffer.byteLength(value, 'utf8')
}

export function parseBodyPart(bodyText: string): ParsedBodyPart | undefined {
  const match = PART_HEADER.exec(bodyText.trim())
  if (!match) return undefined
  const index = Number(match[1])
  const total = Number(match[2])
  const groupId = match[3]
  const declaredBytes = Number(match[4])
  const encoded = bodyText.trim().slice(match[0].length).replace(/\s+/g, '')
  if (!groupId || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return undefined
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(total) || !Number.isSafeInteger(declaredBytes)) return undefined
  if (index < 1 || total < 1 || index > total) return undefined
  const payload = Buffer.from(encoded, 'base64').toString('utf8')
  return { index, total, groupId, declaredBytes, payload }
}

export function partWasTruncated(part: ParsedBodyPart): boolean {
  return utf8Bytes(part.payload) !== part.declaredBytes
}

export function assemblePayloads(parts: readonly ParsedBodyPart[]): string | undefined {
  const first = parts[0]
  if (!first) return undefined
  const total = first.total
  if (parts.length !== total) return undefined
  if (parts.some(part => part.total !== total || part.groupId !== first.groupId || partWasTruncated(part))) return undefined
  const byIndex = new Map(parts.map(part => [part.index, part]))
  if (byIndex.size !== total) return undefined
  let text = ''
  for (let index = 1; index <= total; index += 1) {
    const part = byIndex.get(index)
    if (!part) return undefined
    text += part.payload
  }
  return text
}

function formatPart(index: number, total: number, groupId: string, payload: string): string {
  const encoded = Buffer.from(payload, 'utf8').toString('base64').replace(/.{76}/g, '$&\n')
  return `AAMP-PART ${index}/${total}\ngroup: ${groupId}\nbytes: ${utf8Bytes(payload)}\n\n${encoded}`
}

function takeBytes(value: string, maxBytes: number): { chunk: string; rest: string } | undefined {
  let bytes = 0
  let end = 0
  for (const char of value) {
    const size = utf8Bytes(char)
    if (bytes + size > maxBytes) break
    bytes += size
    end += char.length
  }
  if (end === 0) return undefined
  return { chunk: value.slice(0, end), rest: value.slice(end) }
}

export function planBodyDelivery(bodyText: string, options?: {
  maxBytes?: number
  maxParts?: number
  groupId?: string
}): BodyPlan {
  const maxBytes = options?.maxBytes ?? AAMP_MAX_SINGLE_BODY_BYTES
  const maxParts = options?.maxParts ?? AAMP_MAX_PARTS
  if (utf8Bytes(bodyText) <= maxBytes) return { mode: 'single', bodyText }
  const groupId = options?.groupId ?? randomUUID()
  const overhead = utf8Bytes(`AAMP-PART ${maxParts}/${maxParts}\ngroup: ${groupId}\nbytes: 9999999999\n\n`)
  const encodedBudget = maxBytes - overhead
  // Base64 expands 3 raw bytes into 4 characters, plus a newline every 76 characters.
  const budget = Math.floor(encodedBudget / 78) * 57
  if (budget < 1) {
    return {
      mode: 'rejected',
      error: `AAMP single-message limit is ${maxBytes} UTF-8 bytes, which is too small for a part header. The message was not sent.`,
    }
  }
  const payloads: string[] = []
  let rest = bodyText
  while (rest !== '') {
    if (payloads.length >= maxParts) {
      return {
        mode: 'rejected',
        error: `AAMP body is ${utf8Bytes(bodyText)} UTF-8 bytes. The single-message limit is ${maxBytes} bytes and the ordered-part cap is ${maxParts}. The message was not sent and was not truncated.`,
      }
    }
    const next = takeBytes(rest, budget)
    if (!next) {
      return {
        mode: 'rejected',
        error: `AAMP body contains a character larger than the ${budget}-byte part budget. The message was not sent.`,
      }
    }
    payloads.push(next.chunk)
    rest = next.rest
  }
  const parts = payloads.map((payload, offset) => ({
    index: offset + 1,
    total: payloads.length,
    groupId,
    payload,
    bodyText: formatPart(offset + 1, payloads.length, groupId, payload),
  }))
  const oversized = parts.find(part => utf8Bytes(part.bodyText) > maxBytes)
  if (oversized) {
    return {
      mode: 'rejected',
      error: `AAMP part ${oversized.index} is ${utf8Bytes(oversized.bodyText)} bytes, above the ${maxBytes}-byte limit. The message was not sent.`,
    }
  }
  return { mode: 'parts', groupId, parts }
}
