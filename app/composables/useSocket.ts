// Reconnecting JSON WebSocket. Calls onOpen after every (re)connect so callers can resend hello.

interface SocketOptions<TIn> {
  path: string
  onMessage: (message: TIn) => void
  onOpen?: () => void
}

export function useSocket<TIn, TOut>(options: SocketOptions<TIn>) {
  const connected = ref(false)
  let socket: WebSocket | null = null
  let retryDelay = 500
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let closedByUs = false

  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    socket = new WebSocket(`${protocol}//${location.host}${options.path}`)
    socket.onopen = () => {
      connected.value = true
      retryDelay = 500
      options.onOpen?.()
    }
    socket.onmessage = (event) => {
      try {
        options.onMessage(JSON.parse(event.data) as TIn)
      } catch {
        // Ignore malformed frames.
      }
    }
    socket.onclose = () => {
      connected.value = false
      if (closedByUs) return
      retryTimer = setTimeout(connect, retryDelay)
      retryDelay = Math.min(retryDelay * 2, 5000)
    }
  }

  function send(message: TOut) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }

  function close() {
    closedByUs = true
    clearTimeout(retryTimer)
    socket?.close()
  }

  onMounted(connect)
  onBeforeUnmount(close)

  return { connected, send }
}
