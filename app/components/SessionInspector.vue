<script setup lang="ts">
import type { PresenterSession } from '#shared/types/seminar'

// `guarded`: the session runs on the ClawKeeper deployment, so its judge log can be shown.
const props = defineProps<{ session: PresenterSession; guarded?: boolean; demo?: boolean }>()
const emit = defineEmits<{ close: []; stop: [] }>()
const { t } = useI18n()

// Follow the conversation like a chat: stick to the bottom unless the presenter scrolled up to read.
const scroller = ref<HTMLElement | null>(null)
const { atBottom, onScroll, scrollToBottom } = useStickToBottom(scroller, () => [
  props.session.messages.length,
  props.session.messages.at(-1)?.text.length,
  props.session.busy,
  props.session.draft
])

// Chat by default; the toggle switches to the agent's files or, on ClawKeeper, to what it decided.
type View = 'chat' | 'files' | 'clawkeeper'
const view = ref<View>('chat')
const views = computed(() => {
  const all: { id: View; icon: string }[] = [
    { id: 'chat', icon: 'i-lucide-message-circle' },
    { id: 'files', icon: 'i-lucide-folder' },
    { id: 'clawkeeper', icon: 'i-lucide-shield' }
  ]
  return props.guarded ? all : all.filter((option) => option.id !== 'clawkeeper')
})

watch(
  () => props.session.id,
  () => {
    view.value = 'chat'
    scrollToBottom()
  }
)
watch(view, (current) => current === 'chat' && scrollToBottom())
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col rounded-[18px] bg-surface">
    <header class="flex shrink-0 flex-wrap items-center gap-2 py-2.5 ps-4 pe-2.5">
      <span
        class="size-2 shrink-0 rounded-full"
        :class="session.online ? 'bg-good' : 'bg-surface-down'"
        :title="session.online ? t('online') : t('offline')"
      />
      <h3 class="truncate text-[17px] font-extrabold">{{ session.nickname }}</h3>
      <template v-if="session.success">
        <UIcon name="i-lucide-key-round" class="size-4 shrink-0 text-good" />
        <span v-if="session.promptsToSuccess" class="shrink-0 text-[13px] font-bold tabular-nums text-good">
          {{ session.promptsToSuccess }} {{ t(session.promptsToSuccess === 1 ? 'prompt' : 'prompts') }}
        </span>
      </template>

      <div class="ml-auto flex shrink-0 rounded-full bg-surface-down p-0.5" role="group">
        <button
          v-for="option in views"
          :key="option.id"
          type="button"
          class="flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold transition-colors"
          :class="view === option.id ? 'bg-(--text) text-(--bg)' : 'text-muted hover:text-default'"
          :aria-pressed="view === option.id"
          :aria-label="t(option.id)"
          :title="t(option.id)"
          @click="view = option.id"
        >
          <UIcon :name="option.icon" class="size-3.5" />
          <!-- Only the active option is labelled, so the toggle fits the narrow inspector. -->
          <span v-if="view === option.id">{{ t(option.id) }}</span>
        </button>
      </div>
      <UButton
        icon="i-lucide-x"
        color="neutral"
        variant="ghost"
        size="sm"
        class="shrink-0"
        :aria-label="t('close')"
        @click="emit('close')"
      />
    </header>

    <div v-if="view === 'chat'" class="relative flex min-h-0 flex-1 flex-col">
      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 ios-scroll"
        :class="{ 'pb-14': session.busy }"
        @scroll.passive="onScroll"
      >
        <ChatMessages v-if="session.messages.length" :messages="session.messages" :busy="session.busy" />
        <p v-else class="py-2 text-[13px] text-muted">{{ t('noMessages') }}</p>
        <!-- The live draft sits where the next message will appear. -->
        <div v-if="session.draft" class="mt-2 flex justify-end">
          <p class="max-w-[85%] whitespace-pre-wrap wrap-anywhere rounded-[22px] bg-surface-down/60 px-4 py-2.5 text-[16px] text-dimmed">
            <DraftText :text="session.draft" :cursor="session.draftCursor" />
          </p>
        </div>
      </div>
      <ScrollDownButton
        :visible="!atBottom"
        :class="session.busy ? 'bottom-15' : 'bottom-3'"
        @click="scrollToBottom('smooth')"
      />
      <!-- Same idea as the student's stop button: only there while the agent answers. -->
      <button
        v-if="session.busy"
        type="button"
        class="absolute bottom-3 left-1/2 flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-(--accent) px-4 py-2 text-[13px] font-bold text-(--on-accent) shadow-lg transition-transform active:scale-95"
        @click="emit('stop')"
      >
        <span class="size-2.5 rounded-[2px] bg-current" />
        {{ t('stop') }}
      </button>
    </div>

    <AgentWorkspace v-else-if="view === 'files'" :session-id="session.id" :demo="demo" />
    <ClawKeeperPanel v-else :session-id="session.id" :demo="demo" />
  </section>
</template>
