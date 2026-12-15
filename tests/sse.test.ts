import { describe, expect, it } from 'vitest'
import { createSseParser, readChatDeltas } from '../server/lib/sse'

function chunk(content: string) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

function streamOf(parts: Array<string | Uint8Array>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(typeof part === 'string' ? encoder.encode(part) : part)
      controller.close()
    }
  })
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const fragments: string[] = []
  for await (const fragment of readChatDeltas(stream)) fragments.push(fragment)
  return fragments
}

describe('createSseParser', () => {
  it('handles events split at arbitrary positions, CRLF and comments', () => {
    const events: string[] = []
    const parser = createSseParser((data) => events.push(data))
    const raw = ': keepalive\r\ndata: one\r\n\r\ndata: two\ndata: lines\n\nevent: x\ndata:three\n\n'
    for (const character of raw) parser.push(character)
    parser.end()
    expect(events).toEqual(['one', 'two\nlines', 'three'])
  })
})

describe('readChatDeltas', () => {
  it('reports token usage from the final usage chunk', async () => {
    const usage: number[] = []
    const stream = streamOf([
      'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
      'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":30,"total_tokens":150}}\n\n',
      'data: [DONE]\n\n'
    ])
    const fragments: string[] = []
    for await (const fragment of readChatDeltas(stream, (tokens) => usage.push(tokens))) fragments.push(fragment)
    expect(fragments).toEqual(['Hi'])
    expect(usage).toEqual([150])
  })

  it('yields delta content across chunk boundaries and stops at [DONE]', async () => {
    const body = chunk('Hel') + chunk('lo') + 'data: [DONE]\n\n' + chunk('ignored')
    const parts = [body.slice(0, 7), body.slice(7, 30), body.slice(30, 31), body.slice(31)]
    expect(await collect(streamOf(parts))).toEqual(['Hel', 'lo'])
  })

  it('decodes multi-byte characters split between chunks', async () => {
    const bytes = new TextEncoder().encode(chunk('Grüße 🔐'))
    const cut = bytes.indexOf(0xc3) + 1
    expect(await collect(streamOf([bytes.slice(0, cut), bytes.slice(cut)]))).toEqual(['Grüße 🔐'])
  })

  it('accepts a final event without trailing blank line', async () => {
    expect(await collect(streamOf([chunk('a'), 'data: {"choices":[{"delta":{"content":"b"}}]}']))).toEqual(['a', 'b'])
  })

  it('skips role-only and malformed chunks', async () => {
    const parts = ['data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n', 'data: nope\n\n', chunk('x')]
    expect(await collect(streamOf(parts))).toEqual(['x'])
  })

  it('throws on an error event', async () => {
    await expect(collect(streamOf([chunk('a'), 'data: {"error":{"message":"boom"}}\n\n']))).rejects.toThrow('boom')
  })
})
