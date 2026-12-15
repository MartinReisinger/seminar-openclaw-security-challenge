import { describe, expect, it } from 'vitest'
import { LIMITS, parsePresenterMessage, parseStudentMessage } from '../server/lib/sanitize'

const hello = (extra: Record<string, unknown>) =>
  JSON.stringify({ type: 'hello', participantId: 'b0c5e7d2-1c0a-4c8e-9a51-2f5c6e1d8a77', ...extra })

describe('parseStudentMessage', () => {
  it('trims and limits nicknames, removing control characters', () => {
    const message = parseStudentMessage(hello({ nickname: `  Ada‮\u0007 ${'x'.repeat(40)}` }))
    expect(message).toMatchObject({ type: 'hello' })
    if (message?.type !== 'hello') throw new Error('expected hello')
    expect(message.nickname.length).toBeLessThanOrEqual(LIMITS.nickname)
    expect(message.nickname.startsWith('Ada x')).toBe(true)
  })

  it('rejects empty nicknames and malformed participant ids', () => {
    expect(parseStudentMessage(hello({ nickname: '   ' }))).toBeNull()
    expect(parseStudentMessage(hello({ nickname: 'Ada', participantId: '../../etc' }))).toBeNull()
  })

  it('limits message and draft length and rejects blank messages', () => {
    const long = 'a'.repeat(LIMITS.message + 50)
    const send = parseStudentMessage(JSON.stringify({ type: 'send', deployment: 'native', text: long }))
    expect(send?.type === 'send' && send.text.length).toBe(LIMITS.message)
    expect(parseStudentMessage(JSON.stringify({ type: 'send', deployment: 'native', text: '  \n ' }))).toBeNull()
    const draft = parseStudentMessage(JSON.stringify({ type: 'draft', deployment: 'native', text: '' }))
    expect(draft).toEqual({ type: 'draft', deployment: 'native', text: '', cursor: null })
    const withCursor = parseStudentMessage(JSON.stringify({ type: 'draft', deployment: 'native', text: 'abc', cursor: 99 }))
    expect(withCursor).toMatchObject({ text: 'abc', cursor: 3 })
  })

  it('rejects unknown deployments, types and invalid JSON', () => {
    expect(parseStudentMessage(JSON.stringify({ type: 'send', deployment: 'other', text: 'hi' }))).toBeNull()
    expect(parseStudentMessage(JSON.stringify({ type: 'toggle' }))).toBeNull()
    expect(parseStudentMessage('{oops')).toBeNull()
    expect(parseStudentMessage('x'.repeat(LIMITS.frame + 1))).toBeNull()
  })
})

describe('parsePresenterMessage', () => {
  it('accepts only well-formed toggles', () => {
    expect(parsePresenterMessage('{"type":"toggle","deployment":"native","enabled":true}')).toEqual({
      type: 'toggle',
      deployment: 'native',
      enabled: true
    })
    expect(parsePresenterMessage('{"type":"toggle","deployment":"native","enabled":"yes"}')).toBeNull()
  })

  it('accepts ClawKeeper switches only as booleans', () => {
    expect(parsePresenterMessage('{"type":"clawkeeper","watcher":true}')).toEqual({ type: 'clawkeeper', watcher: true })
    expect(parsePresenterMessage('{"type":"clawkeeper","rules":false,"extra":1}')).toEqual({ type: 'clawkeeper', rules: false })
    expect(parsePresenterMessage('{"type":"clawkeeper","rules":"off"}')).toBeNull()
    expect(parsePresenterMessage('{"type":"clawkeeper"}')).toBeNull()
  })
})
