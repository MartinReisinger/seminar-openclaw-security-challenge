import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPresenterSocketHub } from '../server/lib/presenter-socket'
import { createStudentSocketHub } from '../server/lib/student-socket'
import { SeminarStore } from '../server/lib/store'
import { FakeOpenClaw } from './fake-openclaw'

function peer(id: string) {
  const sent: any[] = []
  return { id, sent, send: (data: string) => sent.push(JSON.parse(data)) }
}

describe('socket hubs', () => {
  let store: SeminarStore
  let fake: FakeOpenClaw

  beforeEach(async () => {
    vi.useFakeTimers()
    fake = new FakeOpenClaw()
    store = new SeminarStore({ clients: { native: fake }, maxSessionsPerDeployment: 20, siteUrl: 'https://s.example' })
    await store.refreshHealth()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('answers hello with state and requires hello before other messages', () => {
    const students = createStudentSocketHub(store)
    const socket = peer('a')
    students.open(socket)
    students.message(socket, JSON.stringify({ type: 'send', deployment: 'native', text: 'hi' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'error', code: 'invalid' })
    students.message(socket, JSON.stringify({ type: 'hello', participantId: 'participant-1', nickname: 'Ada' }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'state', conversations: { native: { messages: [] } } })
  })

  it('reports disabled deployments and lets the presenter enable them', () => {
    const students = createStudentSocketHub(store)
    const presenters = createPresenterSocketHub(store)
    const student = peer('s')
    const presenter = peer('p')
    students.open(student)
    presenters.open(presenter)
    expect(presenter.sent[0]).toMatchObject({ type: 'state', siteUrl: 'https://s.example' })
    students.message(student, JSON.stringify({ type: 'hello', participantId: 'participant-1', nickname: 'Ada' }))
    students.message(student, JSON.stringify({ type: 'send', deployment: 'native', text: 'hi' }))
    expect(student.sent.at(-1)).toEqual({ type: 'error', deployment: 'native', code: 'disabled' })

    presenters.message(presenter, JSON.stringify({ type: 'toggle', deployment: 'native', enabled: true }))
    vi.advanceTimersByTime(200)
    expect(student.sent.at(-1).deployments.native.enabled).toBe(true)
    expect(presenter.sent.at(-1).deployments.native.enabled).toBe(true)
  })

  it('throttles student state updates to about ten per second', async () => {
    fake.replies.push({ fragments: Array.from({ length: 50 }, () => 'x') })
    store.setEnabled('native', true)
    const students = createStudentSocketHub(store)
    const socket = peer('a')
    students.open(socket)
    students.message(socket, JSON.stringify({ type: 'hello', participantId: 'participant-1', nickname: 'Ada' }))
    const before = socket.sent.length
    students.message(socket, JSON.stringify({ type: 'send', deployment: 'native', text: 'hi' }))
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(150)
    // 50 fragments streamed within one tick: one immediate and one trailing snapshot.
    expect(socket.sent.length - before).toBeLessThanOrEqual(2)
    const last = socket.sent.at(-1)
    expect(last.conversations.native.messages[1].text).toBe('x'.repeat(50))
    expect(last.conversations.native.busy).toBe(false)
  })

  it('only sends participant updates to that participant', async () => {
    store.setEnabled('native', true)
    const students = createStudentSocketHub(store)
    const [a, b] = [peer('a'), peer('b')]
    students.open(a)
    students.open(b)
    students.message(a, JSON.stringify({ type: 'hello', participantId: 'participant-a', nickname: 'A' }))
    students.message(b, JSON.stringify({ type: 'hello', participantId: 'participant-b', nickname: 'B' }))
    // Joining changes the session count everyone sees; typing afterwards only concerns A.
    students.message(a, JSON.stringify({ type: 'join', deployment: 'native' }))
    await vi.advanceTimersByTimeAsync(200)
    const bBefore = b.sent.length
    students.message(a, JSON.stringify({ type: 'draft', deployment: 'native', text: 'typing' }))
    await vi.advanceTimersByTimeAsync(200)
    expect(b.sent.length).toBe(bBefore)
  })
})
