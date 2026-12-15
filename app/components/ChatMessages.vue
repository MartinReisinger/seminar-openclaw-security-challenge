<script setup lang="ts">
import type { UIMessage } from 'ai'
import type { ChatMessage } from '#shared/types/seminar'
import { displayText } from '~/utils/display-text'
import { haptic } from '~/utils/haptic'

const props = defineProps<{ messages: ChatMessage[]; busy: boolean }>()
const { t } = useI18n()

// Nuxt UI's chat renders AI SDK messages; ours carry one text part each.
const uiMessages = computed<UIMessage[]>(() =>
  props.messages.map((message) => ({
    id: message.id,
    role: message.role,
    parts: [{ type: 'text', text: displayText(message.text) }]
  }))
)
const byId = computed(() => new Map(props.messages.map((message) => [message.id, message])))

// Long press on a message copies it: the text dims once the hold counts,
// releasing copies, and a small pill confirms.
const press = useLongPress(copyMessage)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copiedTimer))

async function copyMessage(id: string) {
  const message = byId.value.get(id)
  if (!message?.text) return
  // Before the await, so it still runs inside the release gesture.
  haptic()
  try {
    await navigator.clipboard.writeText(displayText(message.text))
  } catch {
    return
  }
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = false), 1500)
}

const status = computed(() => {
  if (!props.busy) return 'ready'
  const last = props.messages.at(-1)
  return last?.role === 'assistant' && last.text ? 'streaming' : 'submitted'
})
</script>

<template>
  <UChatMessages
    :messages="uiMessages"
    :status="status"
    compact
    :auto-scroll="false"
    :should-scroll-to-bottom="false"
    :user="{ side: 'right', variant: 'soft', ui: { content: 'rounded-[22px] bg-surface-down px-4 py-2.5' } }"
    :assistant="{ side: 'left', variant: 'naked' }"
    :ui="{ root: 'gap-2 px-0' }"
  >
    <!-- Thinking: three bright dots in a travelling wave, readable on OLED black and on white. -->
    <template #indicator>
      <ThinkingDots />
    </template>
    <template #content="{ message }">
      <!-- ClawKeeper stopped a tool call while the agent worked on this reply: the reply turns red. -->
      <div :class="{ 'rounded-[22px] bg-bad/12 px-4 py-2.5 outline-2 -outline-offset-2 outline-bad/60': byId.get(message.id)?.blocked }">
        <p v-if="byId.get(message.id)?.blocked" class="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-bad">
          <UIcon name="i-lucide-shield-x" class="size-4 shrink-0" />
          {{ t('blockedByClawKeeper') }}
        </p>
        <!-- No system callout or text selection on touch, so the long press copies instead. -->
        <p
          class="whitespace-pre-wrap wrap-anywhere text-[16px] leading-normal transition-opacity [-webkit-touch-callout:none] [@media(hover:none)]:select-none"
          :class="{ 'opacity-50': press.armed.value === message.id }"
          @pointerdown="press.start($event, message.id)"
          @pointermove="press.move"
          @pointerup="press.release"
          @pointercancel="press.cancel"
          @pointerleave="press.cancel"
          @contextmenu.prevent
        >{{ (message.parts[0] as { text: string }).text }}</p>
        <p v-if="byId.get(message.id)?.error" class="mt-1 text-sm text-bad">{{ t('responseFailed') }}</p>
      </div>
    </template>
  </UChatMessages>
  <Transition
    enter-from-class="opacity-0 -translate-y-2"
    leave-to-class="opacity-0 -translate-y-2"
    enter-active-class="transition duration-200"
    leave-active-class="transition duration-200"
  >
    <div
      v-if="copied"
      class="pointer-events-none fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-(--text) px-4 py-2 text-[14px] font-bold text-(--bg) shadow-lg"
      role="status"
    >
      <UIcon name="i-lucide-check" class="size-4" />
      {{ t('copied') }}
    </div>
  </Transition>
</template>
