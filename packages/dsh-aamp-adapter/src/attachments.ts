import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import type { AampAttachment, AampClient, ReceivedAttachment } from 'aamp-sdk'
import type { AttachmentRecord } from './storage.ts'

export interface LocalAampAttachment extends AampAttachment {
  localPath: string
}

type ReceivedAttachmentWithContent = ReceivedAttachment & { content?: Buffer }

/** Keep AAMP files with the dsh home so they survive plugin updates. */
export function attachmentRoot(): string {
  return join(process.env.DSH_HOME?.trim() || join(homedir(), '.dsh'), 'ami-aamp', 'attachments')
}

function safeFilename(value: string): string {
  const cleaned = basename(value.replaceAll('\\', '/')).replace(/[\u0000]/g, '').trim()
  return cleaned || 'attachment'
}

function uniqueFilename(filename: string, used: Set<string>): string {
  if (!used.has(filename)) return filename
  const extension = extname(filename)
  const stem = extension ? filename.slice(0, -extension.length) : filename
  let index = 2
  let candidate = `${stem}-${index}${extension}`
  while (used.has(candidate)) {
    index += 1
    candidate = `${stem}-${index}${extension}`
  }
  return candidate
}

function contentTypeFor(filename: string): string {
  const extension = extname(filename).toLowerCase()
  const types: Record<string, string> = {
    '.7z': 'application/x-7z-compressed',
    '.csv': 'text/csv',
    '.gif': 'image/gif',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.json': 'application/json',
    '.md': 'text/markdown',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.tar': 'application/x-tar',
    '.txt': 'text/plain',
    '.webp': 'image/webp',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xml': 'application/xml',
    '.zip': 'application/zip',
  }
  return types[extension] ?? 'application/octet-stream'
}

export function attachmentView(attachment: AampAttachment & { localPath?: string }): AttachmentRecord {
  return {
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size ?? (typeof attachment.content === 'string'
      ? Buffer.byteLength(attachment.content, 'base64')
      : attachment.content.byteLength),
    ...(attachment.localPath ? { localPath: attachment.localPath } : {}),
  }
}

export async function readLocalAttachments(paths: readonly string[], maxBytes: number): Promise<LocalAampAttachment[]> {
  const attachments: LocalAampAttachment[] = []
  let total = 0
  for (const input of paths) {
    const localPath = resolve(input.trim())
    if (!input.trim()) continue
    const info = await stat(localPath)
    if (!info.isFile()) throw new Error(`AAMP attachment is not a file: ${localPath}`)
    total += info.size
    if (total > maxBytes) throw new Error(`AAMP attachments exceed ${maxBytes} bytes`)
    const filename = safeFilename(basename(localPath))
    attachments.push({
      filename,
      contentType: contentTypeFor(filename),
      content: await readFile(localPath),
      size: info.size,
      localPath,
    })
  }
  return attachments
}

export async function readStoredAttachments(records: readonly AttachmentRecord[], maxBytes: number): Promise<LocalAampAttachment[]> {
  const paths = records.map(record => record.localPath)
  if (paths.some(path => !path)) throw new Error('AAMP attachment source is no longer available for retry')
  return readLocalAttachments(paths as string[], maxBytes).then(attachments => attachments.map((attachment, index) => ({
    ...attachment,
    filename: records[index]?.filename ?? attachment.filename,
    contentType: records[index]?.contentType ?? attachment.contentType,
  })))
}

export async function downloadReceivedAttachments(
  client: Pick<AampClient, 'downloadBlob'>,
  received: readonly ReceivedAttachmentWithContent[] | undefined,
  taskId: string,
  maxBytes: number,
): Promise<AttachmentRecord[]> {
  if (!received?.length) return []
  const directory = join(attachmentRoot(), safeFilename(taskId))
  await mkdir(directory, { recursive: true })
  const records: AttachmentRecord[] = []
  const used = new Set<string>()
  let total = 0
  for (const attachment of received) {
    total += attachment.size
    if (total > maxBytes) throw new Error(`Received AAMP attachments exceed ${maxBytes} bytes`)
    const filename = uniqueFilename(safeFilename(attachment.filename), used)
    used.add(filename)
    const localPath = join(directory, filename)
    const content = attachment.content ?? await client.downloadBlob(attachment.blobId, filename)
    await writeFile(localPath, content)
    records.push({
      filename: attachment.filename || filename,
      contentType: attachment.contentType || 'application/octet-stream',
      size: content.byteLength,
      blobId: attachment.blobId,
      localPath,
    })
  }
  return records
}

export function attachmentSummary(attachments: readonly AttachmentRecord[] | undefined): string {
  if (!attachments?.length) return ''
  return [
    '',
    '附件（已保存到本地，可直接使用 dsh 文件工具读取）：',
    ...attachments.map(attachment => `- ${attachment.filename} (${attachment.contentType}, ${attachment.size} bytes)\n  路径：${attachment.localPath ?? '本地路径不可用'}`),
  ].join('\n')
}
