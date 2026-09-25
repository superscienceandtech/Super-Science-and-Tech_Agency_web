import { extname } from 'node:path'
import { validationError } from '../validation/errors.ts'
import { sanitizeDownloadFilename } from './filenames.ts'

export const DEFAULT_STORAGE_MAX_BYTES = 10 * 1024 * 1024

const ALLOWED_TYPES = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
} as const

export type AllowedMimeType = keyof typeof ALLOWED_TYPES

const ZIP_MAGIC = (bytes: Buffer) =>
  bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)

function matchesMagic(mimeType: AllowedMimeType, bytes: Buffer): boolean {
  if (mimeType === 'application/pdf') {
    return bytes.length >= 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-'
  }
  if (mimeType === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    )
  }
  if (mimeType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (mimeType === 'text/plain' || mimeType === 'text/csv') {
    return !bytes.includes(0)
  }
  return ZIP_MAGIC(bytes)
}

function isAllowedMime(value: string): value is AllowedMimeType {
  return Object.hasOwn(ALLOWED_TYPES, value)
}

export function validateStoredFile(input: {
  filename: string
  body: Buffer
  declaredMimeType?: string
  maxBytes: number
}): { filename: string; mimeType: AllowedMimeType; sizeBytes: number } {
  if (input.body.length === 0) throw validationError('The file is empty.')
  if (input.body.length > input.maxBytes) throw validationError('The file exceeds the maximum allowed size.')

  const filename = sanitizeDownloadFilename(input.filename)
  const extension = extname(filename).toLowerCase()
  const declared = input.declaredMimeType?.trim().toLowerCase()
  if (declared && !isAllowedMime(declared)) {
    throw validationError('The file type is not allowed.')
  }

  const candidates = (Object.keys(ALLOWED_TYPES) as AllowedMimeType[]).filter((type) => {
    const extensions = ALLOWED_TYPES[type]
    const extensionOk = !extension || (extensions as readonly string[]).includes(extension)
    const declaredOk = !declared || declared === type
    return extensionOk && declaredOk && matchesMagic(type, input.body)
  })

  if (candidates.length === 0) {
    throw validationError('The file type is not allowed.')
  }

  return {
    filename,
    mimeType: declared && candidates.includes(declared) ? declared : candidates[0],
    sizeBytes: input.body.length,
  }
}

export function isAllowedDownloadMimeType(value: string | null): value is AllowedMimeType {
  return Boolean(value && isAllowedMime(value))
}
