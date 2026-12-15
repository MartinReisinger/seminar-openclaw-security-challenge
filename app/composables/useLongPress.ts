/** How long a finger has to rest on an element before the press counts. */
const PRESS_MS = 500
/** Moving further than this (scrolling, dragging) cancels the press. */
const MOVE_TOLERANCE_PX = 10

/**
 * Long press without a library: returns pointer handlers to bind on an element.
 * After the hold time, `armed` holds the key; releasing then calls `onPress`.
 * The action runs on release because browsers (iOS Safari above all) only
 * allow clipboard writes inside a user gesture such as pointerup.
 */
export function useLongPress<T>(onPress: (key: T) => void) {
  const armed = ref<T>()
  let pending: T | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let startX = 0
  let startY = 0

  function cancel() {
    clearTimeout(timer)
    timer = undefined
    pending = undefined
    armed.value = undefined
  }

  function start(event: PointerEvent, key: T) {
    if (event.button !== 0) return
    cancel()
    pending = key
    startX = event.clientX
    startY = event.clientY
    timer = setTimeout(() => {
      timer = undefined
      armed.value = pending
    }, PRESS_MS)
  }

  function move(event: PointerEvent) {
    if (pending === undefined) return
    const distance = Math.hypot(event.clientX - startX, event.clientY - startY)
    if (distance > MOVE_TOLERANCE_PX) cancel()
  }

  function release() {
    const key = armed.value
    cancel()
    if (key !== undefined) onPress(key)
  }

  onBeforeUnmount(cancel)

  return { armed, start, move, release, cancel }
}
