import { randomBytes, randomInt, randomUUID } from 'node:crypto'

const AGENT_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const AGENT_ID_LENGTH = 12

/** Agent ids match `^p-[a-z0-9]{12}$`. */
export function createAgentId(): string {
  let suffix = ''
  for (let index = 0; index < AGENT_ID_LENGTH; index++) {
    suffix += AGENT_ID_ALPHABET[randomInt(AGENT_ID_ALPHABET.length)]
  }
  return `p-${suffix}`
}

export function createId(): string {
  return randomUUID()
}

export function createSecret(): string {
  return randomBytes(32).toString('base64url')
}
