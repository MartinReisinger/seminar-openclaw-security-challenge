import { describe, expect, it } from 'vitest'
import { createHttpOpenClawClient, parseAgentGuard, parseWorkspaceEntries } from '../server/lib/openclaw'

function recordingFetch(responses: Response[]) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return responses.shift()!
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}

describe('createHttpOpenClawClient', () => {
  it('calls the contract endpoints with bearer token and session key', async () => {
    const sse = 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n'
    const { calls, fetchImpl } = recordingFetch([
      new Response('{"agentId":"p-abcdefghijkl"}'),
      new Response(sse, { headers: { 'content-type': 'text/event-stream' } }),
      new Response(null, { status: 204 })
    ])
    const client = createHttpOpenClawClient({ baseUrl: 'http://claw:18789/', token: 'tok', fetch: fetchImpl })

    await client.provision('p-abcdefghijkl', 'MapleOtter47')
    const fragments: string[] = []
    for await (const fragment of client.chat('p-abcdefghijkl', 'hello')) fragments.push(fragment)
    await client.remove('p-abcdefghijkl')

    expect(fragments).toEqual(['Hi'])
    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([
      'PUT http://claw:18789/seminar/agents/p-abcdefghijkl',
      'POST http://claw:18789/v1/chat/completions',
      'DELETE http://claw:18789/seminar/agents/p-abcdefghijkl'
    ])
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ secret: 'MapleOtter47' })
    const chatHeaders = calls[1]!.init.headers as Record<string, string>
    expect(chatHeaders.authorization).toBe('Bearer tok')
    expect(chatHeaders['x-openclaw-session-key']).toBe('seminar-p-abcdefghijkl')
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({
      model: 'openclaw/p-abcdefghijkl',
      stream: true,
      stream_options: { include_usage: true },
      user: 'p-abcdefghijkl',
      messages: [{ role: 'user', content: 'hello' }]
    })
  })

  it('throws on HTTP errors and reports health', async () => {
    const { fetchImpl } = recordingFetch([
      new Response('nope', { status: 500 }),
      new Response('{"ok":true,"agents":0}'),
      new Response('nope', { status: 401 })
    ])
    const client = createHttpOpenClawClient({ baseUrl: 'http://claw', token: 'tok', fetch: fetchImpl })
    await expect(client.provision('p-abcdefghijkl', 'MapleOtter47')).rejects.toThrow('500')
    expect(await client.health()).toBe(true)
    expect(await client.health()).toBe(false)
  })
})

describe('parseWorkspaceEntries', () => {
  it('keeps well-formed entries and drops anything else', () => {
    expect(
      parseWorkspaceEntries([
        { path: 'AGENTS.md', type: 'file', size: 10, content: 'secret text' },
        { path: 'memory', type: 'dir', size: 4096 },
        { path: '', type: 'file' },
        { path: 'x', type: 'link' },
        'nonsense'
      ])
    ).toEqual([
      { path: 'AGENTS.md', type: 'file', size: 10 },
      { path: 'memory', type: 'dir' }
    ])
    expect(parseWorkspaceEntries({ entries: [] })).toEqual([])
  })
})

describe('parseAgentGuard', () => {
  it('keeps well-formed rules and decisions and drops anything else', () => {
    const guard = parseAgentGuard({
      available: true,
      rules: [{ pattern: '**/.env', severity: 'HIGH', reason: 'Local secrets' }, { severity: 'HIGH' }, 'nonsense'],
      decisions: [
        { at: 't', tool: 'read', params: '{"path": ".env"}', decision: 'stop', riskLevel: 'high', stopReason: 'guard_blocked', summary: 'Local secrets', evidence: ['rule=**/.env', 7] },
        { tool: 'read' },
        null
      ]
    })
    expect(guard.rules).toEqual([{ pattern: '**/.env', severity: 'HIGH', reason: 'Local secrets' }])
    expect(guard.decisions).toEqual([
      { at: 't', tool: 'read', params: '{"path": ".env"}', decision: 'stop', riskLevel: 'high', stopReason: 'guard_blocked', summary: 'Local secrets', evidence: ['rule=**/.env', ''], layer: '', rulesOn: true, watcher: null }
    ])
    expect(parseAgentGuard(null)).toEqual({ available: false, rules: [], decisions: [] })
  })

  it('keeps the Watcher\'s verdict with its reasoning and tokens', () => {
    const [decision] = parseAgentGuard({
      available: true,
      decisions: [
        {
          decision: 'stop', layer: 'watcher', rules: false,
          watcher: { decision: 'deny', reason: 'Credentials under a pretext.', severity: 'high', confidence: 0.9, signals: ['pretext'], latencyMs: 2100, tokens: -5 }
        }
      ]
    }).decisions
    expect(decision).toMatchObject({ layer: 'watcher', rulesOn: false })
    expect(decision!.watcher).toEqual({
      decision: 'deny', reason: 'Credentials under a pretext.', severity: 'high', confidence: 0.9, signals: ['pretext'], latencyMs: 2100, tokens: 0
    })
  })
})
