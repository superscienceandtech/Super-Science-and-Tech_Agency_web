import type { Request } from 'express'
import { validationError } from '../validation/errors.ts'

const FORBIDDEN = new Set([
  'organizationid',
  'senderid',
  'storagekey',
  'bucket',
  'visibility',
  'status',
  'owner',
  'ownerid',
])

export type UploadedPart = {
  fields: Record<string, string>
  filename: string
  mimeType: string
  body: Buffer
}

export async function readClientUpload(req: Request, maxBytes: number): Promise<UploadedPart> {
  const header = req.header('content-type') ?? ''
  const boundaryMatch = header.match(/boundary=(?:"([^"]+)"|([^;]+))/i)
  if (!header.toLowerCase().startsWith('multipart/form-data') || !boundaryMatch) {
    throw validationError('Upload a file using multipart form data.')
  }
  const boundary = `--${(boundaryMatch[1] ?? boundaryMatch[2]).trim()}`
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > maxBytes + 256 * 1024) throw validationError('The file exceeds the maximum allowed size.')
    chunks.push(buffer)
  }
  const raw = Buffer.concat(chunks)
  const parts = splitParts(raw, Buffer.from(boundary))
  const fields: Record<string, string> = {}
  let file: UploadedPart | undefined
  for (const part of parts) {
    const splitAt = part.indexOf('\r\n\r\n')
    if (splitAt < 0) continue
    const head = part.subarray(0, splitAt).toString('utf8')
    let body = part.subarray(splitAt + 4)
    if (body.subarray(-2).equals(Buffer.from('\r\n'))) body = body.subarray(0, -2)
    const name = /name="([^"]+)"/i.exec(head)?.[1]
    if (!name) continue
    if (FORBIDDEN.has(name.toLowerCase())) throw validationError('That field is not accepted.')
    const filename = /filename="([^"]*)"/i.exec(head)?.[1]
    if (filename !== undefined) {
      const mime = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim() ?? 'application/octet-stream'
      if (file) throw validationError('Upload one file at a time.')
      file = { fields, filename, mimeType: mime, body }
    } else {
      fields[name] = body.toString('utf8')
    }
  }
  if (!file || !file.filename) throw validationError('Choose a file to upload.')
  return { ...file, fields }
}

function splitParts(raw: Buffer, boundary: Buffer) {
  const parts: Buffer[] = []
  let start = raw.indexOf(boundary)
  while (start >= 0) {
    const next = raw.indexOf(boundary, start + boundary.length)
    if (next < 0) break
    let slice = raw.subarray(start + boundary.length, next)
    if (slice.subarray(0, 2).equals(Buffer.from('\r\n'))) slice = slice.subarray(2)
    if (slice.subarray(0, 2).equals(Buffer.from('--'))) break
    parts.push(slice)
    start = next
  }
  return parts
}
