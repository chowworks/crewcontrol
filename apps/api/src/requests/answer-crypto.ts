import { ServiceUnavailableException } from '@nestjs/common'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { RequestAnswers } from '../trips/trip-types'

/**
 * Guests' answers to a request, sealed before they reach the database (issue #18; owner's decision, 2026-10-29: every
 * answer is treated as if it might hold sensitive details). AES-256-GCM with a key kept apart from the database, in
 * the API's environment (`REQUEST_ANSWERS_KEY`, 32 bytes as base64, set by hand in Railway per environment). Each
 * sealed value is bound to its request and guest, so a row copied onto another guest doesn't open.
 *
 * Stored as "v1.<iv>.<tag>.<ciphertext>", each part base64url. A new key format gets a new prefix.
 */

/** Tests only: a fixed key, so specs need no environment. Never used outside tests. */
const TEST_KEY = Buffer.alloc(32, 7)

function key(): Buffer {
  const raw = process.env.REQUEST_ANSWERS_KEY?.trim()
  if (raw) {
    const k = Buffer.from(raw, 'base64')
    if (k.length === 32) return k
  }
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return TEST_KEY
  // Without a key nothing is saved or shown, rather than kept in plain text.
  throw new ServiceUnavailableException(
    'Answers can’t be opened or saved right now. Try again later.'
  )
}

const bound = (requestId: string, guestId: string) => Buffer.from(`${requestId}:${guestId}`)

export function sealAnswers(answers: RequestAnswers, requestId: string, guestId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(bound(requestId, guestId))
  const body = Buffer.concat([cipher.update(JSON.stringify(answers), 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), body]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.')
}

export function openAnswers(sealed: string, requestId: string, guestId: string): RequestAnswers {
  const [version, iv, tag, body] = sealed.split('.')
  if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('Not a sealed answer')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  decipher.setAAD(bound(requestId, guestId))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  const text = Buffer.concat([
    decipher.update(Buffer.from(body, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
  return Object.fromEntries(
    Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string')
  )
}
