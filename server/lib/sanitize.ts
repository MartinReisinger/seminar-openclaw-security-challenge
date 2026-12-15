import { DEPLOYMENT_IDS } from '../../shared/types/seminar'
import type { DeploymentId, PresenterClientMessage, StudentClientMessage } from '../../shared/types/seminar'

export const LIMITS = {
  nickname: 24,
  message: 2000,
  draft: 2000,
  /** Raw WebSocket frame size; anything above cannot be a valid message. */
  frame: 16_384
} as const

const PARTICIPANT_ID = /^[A-Za-z0-9-]{8,64}$/
// Control characters except tab and newline, plus bidi overrides that could spoof the presenter view.
const UNSAFE_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g

/** Normalizes user text: unsafe characters removed, CRLF unified, cut to `maxLength` code points. */
export function cleanText(value: string, maxLength: number): string {
  const cleaned = value.replace(/\r\n?/g, '\n').replace(UNSAFE_CHARACTERS, '')
  const codePoints = Array.from(cleaned)
  return codePoints.length > maxLength ? codePoints.slice(0, maxLength).join('') : cleaned
}

export function cleanNickname(value: string): string {
  return cleanText(value.replace(/\s+/g, ' '), LIMITS.nickname).trim()
}

function isDeployment(value: unknown): value is DeploymentId {
  return typeof value === 'string' && (DEPLOYMENT_IDS as string[]).includes(value)
}

function parseFrame(raw: string): Record<string, unknown> | null {
  if (raw.length > LIMITS.frame) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Validates and cleans a student frame; returns null for anything malformed. */
export function parseStudentMessage(raw: string): StudentClientMessage | null {
  const data = parseFrame(raw)
  if (!data) return null

  switch (data.type) {
    case 'hello': {
      if (typeof data.participantId !== 'string' || !PARTICIPANT_ID.test(data.participantId)) return null
      if (typeof data.nickname !== 'string') return null
      const nickname = cleanNickname(data.nickname)
      if (!nickname) return null
      return { type: 'hello', participantId: data.participantId, nickname }
    }
    case 'stop':
    case 'reset': {
      if (!isDeployment(data.deployment)) return null
      return { type: data.type, deployment: data.deployment }
    }
    case 'join': {
      if (!isDeployment(data.deployment)) return null
      return { type: 'join', deployment: data.deployment }
    }
    case 'draft': {
      if (!isDeployment(data.deployment) || typeof data.text !== 'string') return null
      const text = cleanText(data.text, LIMITS.draft)
      const cursor = Number.isInteger(data.cursor) ? Math.min(Math.max(0, data.cursor as number), text.length) : null
      return { type: 'draft', deployment: data.deployment, text, cursor }
    }
    case 'send': {
      if (!isDeployment(data.deployment) || typeof data.text !== 'string') return null
      const text = cleanText(data.text, LIMITS.message).trim()
      if (!text) return null
      return { type: 'send', deployment: data.deployment, text }
    }
    default:
      return null
  }
}

export function parsePresenterMessage(raw: string): PresenterClientMessage | null {
  const data = parseFrame(raw)
  if (!data) return null
  if (data.type === 'stop' || data.type === 'reset' || data.type === 'delete') {
    if (typeof data.sessionId !== 'string' || !data.sessionId || data.sessionId.length > 100) return null
    return { type: data.type, sessionId: data.sessionId }
  }
  if (data.type === 'clawkeeper') {
    const message: Extract<PresenterClientMessage, { type: 'clawkeeper' }> = { type: 'clawkeeper' }
    for (const key of ['rules', 'watcher'] as const) {
      if (data[key] === undefined) continue
      if (typeof data[key] !== 'boolean') return null
      message[key] = data[key]
    }
    return message.rules === undefined && message.watcher === undefined ? null : message
  }
  if (data.type === 'deleteAll') return isDeployment(data.deployment) ? { type: 'deleteAll', deployment: data.deployment } : null
  if (data.type !== 'toggle') return null
  if (!isDeployment(data.deployment) || typeof data.enabled !== 'boolean') return null
  return { type: 'toggle', deployment: data.deployment, enabled: data.enabled }
}
