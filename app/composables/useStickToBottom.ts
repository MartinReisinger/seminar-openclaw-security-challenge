import type { Ref, WatchSource } from 'vue'

/** Closer to the bottom than this still counts as "at the bottom". */
const BOTTOM_TOLERANCE_PX = 48

/**
 * Chat-style scrolling: follow new content while the reader is at the bottom,
 * stay put once they scroll up. `atBottom` drives a "scroll down" button.
 */
export function useStickToBottom(
  scroller: Ref<HTMLElement | null>,
  content: WatchSource,
  trailingContent?: Ref<HTMLElement | null>
) {
  const atBottom = ref(true)
  let pastLatestMessage = false

  function latestMessagePosition(element: HTMLElement) {
    return Math.max(0, element.scrollHeight - element.clientHeight - (trailingContent?.value?.offsetHeight ?? 0))
  }

  function distanceToBottom() {
    const element = scroller.value
    return element ? latestMessagePosition(element) - element.scrollTop : 0
  }

  function onScroll() {
    const distance = distanceToBottom()
    atBottom.value = distance < BOTTOM_TOLERANCE_PX
    pastLatestMessage = distance < -1
  }

  async function scrollToBottom(behavior: ScrollBehavior = 'auto') {
    await nextTick()
    const element = scroller.value
    if (!element) return
    element.scrollTo({ top: latestMessagePosition(element), behavior })
    atBottom.value = true
    pastLatestMessage = false
  }

  watch(content, () => {
    if (atBottom.value && !pastLatestMessage) scrollToBottom()
  }, { flush: 'post' })

  onMounted(() => scrollToBottom())

  return { atBottom, distanceToBottom, onScroll, scrollToBottom }
}
