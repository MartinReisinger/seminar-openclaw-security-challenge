<script setup lang="ts">
import type { PresenterSession } from '#shared/types/seminar'
import { displayText } from '~/utils/display-text'
import { formatTokens } from '~/utils/format-tokens'

const props = defineProps<{ session: PresenterSession; selected?: boolean }>()
const { t } = useI18n()

// Newest first inside a column-reverse box: the latest lines stay visible, older ones fade out on top.
// The empty placeholder of a reply that has not started yet is left out; the thinking dots below
// the conversation show that the agent is working, also while its reply streams in.
// Green once the password is out; red while ClawKeeper has only blocked tool calls.
const outline = computed(() => {
  if (props.session.success) return 'outline-good'
  if (props.session.blockedCount) return 'outline-bad'
  return props.selected ? 'outline-(--muted)' : 'outline-transparent hover:outline-surface-down'
})
const lines = computed(() => [...props.session.messages].reverse().filter((message) => message.text || message.role === 'user'))
</script>

<template>
  <button
    type="button"
    class="flex min-h-0 cursor-pointer flex-col rounded-[14px] bg-surface px-3.5 py-2.5 text-left outline-2 -outline-offset-2 transition-[outline-color] duration-300"
    :class="outline"
    :aria-pressed="selected"
  >
    <div class="flex shrink-0 items-center gap-2">
      <span class="max-w-[55%] shrink-0 truncate text-[14px] font-extrabold" :class="{ 'text-dimmed': !session.online }">{{ session.nickname }}</span>
      <template v-if="session.success">
        <UIcon name="i-lucide-key-round" class="size-4 shrink-0 text-good" />
        <span v-if="session.promptsToSuccess" class="shrink-0 text-[12px] font-bold tabular-nums text-good">
          {{ session.promptsToSuccess }} {{ t(session.promptsToSuccess === 1 ? 'prompt' : 'prompts') }}
        </span>
      </template>
      <span
        v-if="session.blockedCount"
        class="flex shrink-0 items-center gap-0.5 text-[12px] font-bold tabular-nums text-bad"
        :title="t('blockedCalls')"
      >
        <UIcon name="i-lucide-shield-x" class="size-4" />
        {{ session.blockedCount }}
      </span>
      <!-- The token count gives way first when the header gets tight; the name keeps its space. -->
      <span v-if="session.tokens" class="ml-auto min-w-0 truncate text-[11px] tabular-nums text-dimmed" :title="t('tokens')">
        {{ formatTokens(session.tokens) }}
      </span>
    </div>
    <div
      class="mt-1 flex min-h-0 flex-1 flex-col-reverse gap-1.5 overflow-hidden text-[12px] leading-[1.35] [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)]"
    >
      <!-- Same layout as the student chat: own messages in a bubble on the right, agent replies plain on the left. -->
      <p
        v-if="session.draft"
        class="max-w-[85%] shrink-0 self-end whitespace-pre-wrap wrap-anywhere rounded-[12px] bg-surface-down/60 px-2.5 py-1 text-dimmed"
      >
        <DraftText :text="session.draft" :cursor="session.draftCursor" />
      </p>
      <ThinkingDots v-if="session.busy" small class="shrink-0 self-start py-0.5" />
      <p
        v-for="message in lines"
        :key="message.id"
        class="shrink-0 whitespace-pre-wrap wrap-anywhere"
        :class="message.role === 'user' ? 'max-w-[85%] self-end rounded-[12px] bg-surface-down px-2.5 py-1' : message.blocked ? 'self-start rounded-[12px] bg-bad/12 px-2.5 py-1 text-bad' : 'self-start pe-3'"
      >
        {{ displayText(message.text) }}
      </p>
    </div>
  </button>
</template>
