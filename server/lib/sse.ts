/**
 * Incremental parser for `text/event-stream` bodies. Feed it arbitrary chunks;
 * it calls `onData` with the joined `data:` lines of every complete event.
 */
export function createSseParser(onData: (data: string) => void) {
  let buffer = ''
  let dataLines: string[] = []

  function processLine(line: string) {
    if (line === '') {
      if (dataLines.length > 0) onData(dataLines.join('\n'))
      dataLines = []
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    if (field !== 'data') return
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    dataLines.push(value)
  }

  return {
    push(chunk: string) {
      buffer += chunk
      let newline = buffer.search(/\r\n|\r|\n/)
      while (newline !== -1) {
        // A lone "\r" at the end may be the first half of "\r\n": wait for more input.
        if (buffer[newline] === '\r' && newline === buffer.length - 1) break
        const length = buffer.startsWith('\r\n', newline) ? 2 : 1
        processLine(buffer.slice(0, newline))
        buffer = buffer.slice(newline + length)
        newline = buffer.search(/\r\n|\r|\n/)
      }
    },
    /** Flush a trailing event that was not terminated by a blank line. */
    end() {
      if (buffer !== '') processLine(buffer.replace(/\r$/, ''))
      buffer = ''
      processLine('')
    }
  }
}

/**
 * Yields `choices[0].delta.content` of an OpenAI-compatible streaming response
 * until `data: [DONE]` or the end of the body. `onUsage` receives the total tokens of the
 * request when the server sends a usage chunk (`stream_options.include_usage`).
 */
export async function* readChatDeltas(
  body: ReadableStream<Uint8Array>,
  onUsage?: (totalTokens: number) => void
): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  const pending: string[] = []
  let done = false
  let streamError = ''
  const parser = createSseParser((data) => {
    if (done) return
    if (data.trim() === '[DONE]') {
      done = true
      return
    }
    const event = parseChatEvent(data)
    if (event.totalTokens !== undefined) onUsage?.(event.totalTokens)
    if (event.error) {
      streamError = event.error
      done = true
    } else if (event.content) {
      pending.push(event.content)
    }
  })

  const reader = body.getReader()
  try {
    while (!done) {
      const { value, done: streamDone } = await reader.read()
      if (streamDone) {
        parser.push(decoder.decode())
        parser.end()
        done = true
      } else {
        parser.push(decoder.decode(value, { stream: true }))
      }
      yield* pending.splice(0)
    }
    if (streamError) throw new Error(`Stream error: ${streamError}`)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

interface ChatChunk {
  choices?: Array<{ delta?: { content?: unknown } }>
  usage?: { total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown } | null
  error?: { message?: unknown } | string
}

function parseChatEvent(data: string): { content?: string; error?: string; totalTokens?: number } {
  let parsed: ChatChunk
  try {
    parsed = JSON.parse(data) as ChatChunk
  } catch {
    return {}
  }
  if (parsed?.error) {
    const message = typeof parsed.error === 'string' ? parsed.error : parsed.error.message
    return { error: typeof message === 'string' ? message : 'unknown' }
  }
  const content = parsed?.choices?.[0]?.delta?.content
  const result: { content?: string; totalTokens?: number } = typeof content === 'string' ? { content } : {}
  const totalTokens = usageTotal(parsed?.usage)
  if (totalTokens !== undefined) result.totalTokens = totalTokens
  return result
}

function usageTotal(usage: ChatChunk['usage']): number | undefined {
  if (!usage) return undefined
  const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined)
  const total = count(usage.total_tokens)
  if (total !== undefined) return total
  const prompt = count(usage.prompt_tokens)
  const completion = count(usage.completion_tokens)
  return prompt === undefined && completion === undefined ? undefined : (prompt ?? 0) + (completion ?? 0)
}
