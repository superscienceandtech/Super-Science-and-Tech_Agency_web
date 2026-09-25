import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Decode(input: string) {
  const clean = input.replace(/=+$/g, '').toUpperCase()
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    if (index < 0) throw new Error('Invalid base32.')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export function randomTotpSecret() {
  return randomBytes(20)
}

export function base32Encode(bytes: Buffer) {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31]
  return output
}

function hotp(secret: Buffer, counter: number) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const hmac = createHmac('sha1', secret).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3]
  return String(binary % 1_000_000).padStart(6, '0')
}

export function currentTotp(secret: Buffer, now = Date.now()) {
  return hotp(secret, Math.floor(now / 30_000))
}

export function verifyTotp(secret: Buffer, code: string, now = Date.now()) {
  const normalized = code.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(normalized)) return false
  const step = Math.floor(now / 30_000)
  const given = Buffer.from(normalized)
  for (const delta of [-1, 0, 1]) {
    const expected = Buffer.from(hotp(secret, step + delta))
    if (timingSafeEqual(given, expected)) return true
  }
  return false
}

export function otpauthUrl(secret: Buffer, email: string) {
  const label = encodeURIComponent(`Super Science and Tech:${email}`)
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent('Super Science and Tech')}&algorithm=SHA1&digits=6&period=30`
}

function keyBytes(material: string) {
  return createHash('sha256').update(material).digest()
}

export function encryptSecret(plain: Buffer, material: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(material), iv)
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64')
}

export function decryptSecret(payload: string, material: string) {
  const bytes = Buffer.from(payload, 'base64')
  const iv = bytes.subarray(0, 12)
  const tag = bytes.subarray(12, 28)
  const encrypted = bytes.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(material), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()])
}
