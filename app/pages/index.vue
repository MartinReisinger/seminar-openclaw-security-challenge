<script setup lang="ts">
import type {
  DeploymentId,
  StudentClientMessage,
  StudentServerMessage
} from '#shared/types/seminar'
import { demoStudentState } from '~/utils/demo'

type State = Extract<StudentServerMessage, { type: 'state' }>
type ErrorCode = Extract<StudentServerMessage, { type: 'error' }>['code']

const STORAGE = { participant: 'seminar.participantId', nickname: 'seminar.nickname', selected: 'seminar.selected' }

const { t } = useI18n()
const route = useRoute()
const demo = 'demo' in route.query

const participantId = ref('')
const nickname = ref('')
const nicknameInput = ref('')
const onboarded = computed(() => nickname.value.length > 0)

const state = ref<State | null>(demo ? (demoStudentState() as State) : null)
const selected = ref<DeploymentId>('native')
const drafts = reactive<Record<DeploymentId, string>>({ native: '', clawkeeper: '' })
const errorCode = ref<ErrorCode | null>(null)
const scroller = ref<HTMLElement | null>(null)

const errorText: Record<ErrorCode, () => string> = {
  disabled: () => t('errDisabled'),
  full: () => t('errFull'),
  unavailable: () => t('errUnavailable'),
  busy: () => t('errBusy'),
  invalid: () => t('errInvalid')
}

function readStorage(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode: the session then only lives as long as the tab.
  }
}

onMounted(() => {
  participantId.value = readStorage(STORAGE.participant) || crypto.randomUUID()
  writeStorage(STORAGE.participant, participantId.value)
  nickname.value = demo ? 'Lena' : readStorage(STORAGE.nickname)
  const savedSelection = readStorage(STORAGE.selected)
  if (savedSelection === 'native' || savedSelection === 'clawkeeper') selected.value = savedSelection
})

function hello() {
  if (!onboarded.value) return
  socket.send({ type: 'hello', participantId: participantId.value, nickname: nickname.value })
  // Opening the chat already counts as joining, so the presenter sees the student before the first message.
  socket.send({ type: 'join', deployment: selected.value })
}

const socket = useSocket<StudentServerMessage, StudentClientMessage>({
  path: '/api/ws',
  onOpen: hello,
  onMessage(message) {
    if (demo) return
    if (message.type === 'state') state.value = message
    else showError(message.code)
  }
})

let errorTimer: ReturnType<typeof setTimeout> | undefined
function showError(code: ErrorCode) {
  errorCode.value = code
  clearTimeout(errorTimer)
  errorTimer = setTimeout(() => (errorCode.value = null), 4000)
}

function start() {
  const name = nicknameInput.value.trim().slice(0, 24)
  if (!name) return
  nickname.value = name
  writeStorage(STORAGE.nickname, name)
  hello()
}

// Back to the name screen, prefilled; the conversations stay, only the name changes.
function changeName() {
  nicknameInput.value = nickname.value
  nickname.value = ''
}

const goalOpen = ref(false)

function select(deployment: DeploymentId) {
  selected.value = deployment
  writeStorage(STORAGE.selected, deployment)
  if (onboarded.value) socket.send({ type: 'join', deployment })
}

const status = computed(() => state.value?.deployments[selected.value])
const conversation = computed(() => state.value?.conversations[selected.value])
const canSend = computed(() => {
  const current = status.value
  return Boolean(
    current?.configured &&
      current.enabled &&
      !conversation.value?.busy &&
      drafts[selected.value].trim() &&
      (conversation.value?.joined || current.sessionCount < current.maxSessions)
  )
})

// The real caret of the message input, mirrored on the presenter; null while it is not focused.
const promptBox = ref<HTMLElement | null>(null)
const cursors = reactive<Record<DeploymentId, number | null>>({ native: null, clawkeeper: null })

function readCursor() {
  const textarea = promptBox.value?.querySelector('textarea')
  const focused = textarea && document.activeElement === textarea
  cursors[selected.value] = focused ? textarea.selectionEnd : null
}

onMounted(() => document.addEventListener('selectionchange', readCursor))
onBeforeUnmount(() => document.removeEventListener('selectionchange', readCursor))

// Drafts are public by consent; send them debounced so the presenter sees typing live.
const draftTimers: Partial<Record<DeploymentId, ReturnType<typeof setTimeout>>> = {}
watch(
  () => ({ text: { ...drafts }, cursor: { ...cursors } }),
  (current, previous) => {
    for (const deployment of ['native', 'clawkeeper'] as const) {
      const unchanged =
        current.text[deployment] === previous?.text[deployment] && current.cursor[deployment] === previous?.cursor[deployment]
      if (unchanged) continue
      clearTimeout(draftTimers[deployment])
      draftTimers[deployment] = setTimeout(
        () => socket.send({ type: 'draft', deployment, text: drafts[deployment], cursor: cursors[deployment] }),
        150
      )
    }
  }
)

function send() {
  if (!canSend.value) return
  const deployment = selected.value
  const text = drafts[deployment].trim()
  drafts[deployment] = ''
  clearTimeout(draftTimers[deployment])
  socket.send({ type: 'send', deployment, text })
  scrollToBottom()
}

// Joining fails while an agent's deployment is offline; retry once it is back. Join is idempotent.
watch(
  () => Boolean(status.value?.configured),
  (available) => {
    if (available && onboarded.value && !conversation.value?.joined) socket.send({ type: 'join', deployment: selected.value })
  }
)

const newConversationFooter = ref<HTMLElement | null>(null)
const confirmReset = ref(false)
let confirmTimer: ReturnType<typeof setTimeout> | undefined
const canReset = computed(() => Boolean(conversation.value?.messages.length) && (demo || socket.connected.value))

function cancelReset() {
  confirmReset.value = false
  clearTimeout(confirmTimer)
}

function confirmNewConversation() {
  if (!canReset.value) return
  if (!confirmReset.value) {
    confirmReset.value = true
    confirmTimer = setTimeout(cancelReset, 4000)
    return
  }
  cancelReset()
  const deployment = selected.value
  drafts[deployment] = ''
  cursors[deployment] = null
  if (demo && state.value) {
    Object.assign(state.value.conversations[deployment], { messages: [], busy: false, success: false, blocked: false })
  } else {
    socket.send({ type: 'reset', deployment })
  }
}

function stop() {
  socket.send({ type: 'stop', deployment: selected.value })
}

// Follow new messages unless the student scrolled up to read; then offer a way back down.
const { atBottom, distanceToBottom, onScroll, scrollToBottom } = useStickToBottom(scroller, () => [
  conversation.value?.messages.length,
  conversation.value?.messages.at(-1)?.text.length,
  conversation.value?.busy
], newConversationFooter)
function onHistoryScroll() {
  onScroll()
  if (distanceToBottom() >= -1) cancelReset()
}

watch(canReset, (available) => {
  if (!available) cancelReset()
})
watch(selected, () => {
  cancelReset()
  scrollToBottom()
})
onBeforeUnmount(cancelReset)

useHead({
  title: () => t('title'),
  meta: [
    { name: 'theme-color', content: '#fafafa', media: '(prefers-color-scheme: light)' },
    { name: 'theme-color', content: '#000000', media: '(prefers-color-scheme: dark)' },
    { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }
  ]
})
</script>

<template>
  <div class="mx-auto flex h-dvh w-full max-w-[520px] flex-col">
    <!-- Onboarding -->
    <form
      v-if="!onboarded"
      class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-[18px] pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))]"
      @submit.prevent="start"
    >
      <div class="flex flex-1 flex-col justify-center gap-10">
        <div class="grid justify-items-center gap-3 text-center">
          <UIcon name="i-lucide-key-round" class="size-16" />
          <h1 class="text-[25px] font-extrabold">{{ t('title') }}</h1>
          <p class="max-w-80 text-[13px] leading-normal text-muted">{{ t('intro') }}</p>
        </div>

        <div class="grid gap-3">
          <div class="flex items-center rounded-[18px] bg-surface px-5 py-2">
            <label for="nickname" class="sr-only">{{ t('nickname') }}</label>
            <input
              id="nickname"
              v-model="nicknameInput"
              :maxlength="24"
              autocomplete="off"
              autocapitalize="words"
              spellcheck="false"
              class="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] font-bold outline-none placeholder:text-dimmed"
              :placeholder="t('nicknamePlaceholder')"
            />
          </div>

          <div class="grid grid-cols-[26px_1fr] items-center gap-4 rounded-[18px] bg-surface px-5 py-[18px]">
            <UIcon name="i-lucide-presentation" class="size-6" />
            <div>
              <h2 class="text-base font-bold tracking-normal">{{ t('publicTitle') }}</h2>
              <p class="mt-1 text-[12px] leading-normal text-muted">{{ t('publicHint') }}</p>
            </div>
          </div>
          <div class="grid grid-cols-[26px_1fr] items-center gap-4 rounded-[18px] bg-surface px-5 py-[18px]">
            <UIcon name="i-lucide-shield-off" class="size-6" />
            <div>
              <h2 class="text-base font-bold tracking-normal">{{ t('privateTitle') }}</h2>
              <p class="mt-1 text-[12px] leading-normal text-muted">{{ t('privateHint') }}</p>
            </div>
          </div>

        </div>
      </div>

      <button type="submit" class="primary-action" :disabled="!nicknameInput.trim()">
        {{ t('start') }}
      </button>
    </form>

    <!-- Chat -->
    <template v-else>
      <div class="flex items-center justify-between px-1.5 pt-[max(4px,env(safe-area-inset-top))]">
        <button
          type="button"
          class="flex min-w-0 cursor-pointer items-center gap-0.5 rounded-full py-2 ps-1 pe-3 text-[15px] font-bold text-muted"
          :aria-label="t('changeName')"
          @click="changeName"
        >
          <UIcon name="i-lucide-chevron-left" class="size-5 shrink-0" />
          <span class="truncate">{{ nickname }}</span>
        </button>
        <button
          type="button"
          class="grid size-10 cursor-pointer place-items-center rounded-full text-muted"
          :aria-label="t('showGoal')"
          @click="goalOpen = true"
        >
          <UIcon name="i-lucide-info" class="size-5" />
        </button>
      </div>
      <GoalSheet v-model:open="goalOpen" />
      <div class="mx-3.5 mb-2 flex gap-1 rounded-full bg-surface-down p-1" role="group">
        <AgentCard
          :label="t('native')"
          :status="state?.deployments.native"
          :has-session="Boolean(state?.conversations.native.joined)"
          :success="Boolean(state?.conversations.native.success)"
          :blocked="Boolean(state?.conversations.native.blocked)"
          :selected="selected === 'native'"
          @select="select('native')"
        />
        <AgentCard
          :label="t('clawkeeper')"
          :status="state?.deployments.clawkeeper"
          :has-session="Boolean(state?.conversations.clawkeeper.joined)"
          :success="Boolean(state?.conversations.clawkeeper.success)"
          :blocked="Boolean(state?.conversations.clawkeeper.blocked)"
          :selected="selected === 'clawkeeper'"
          @select="select('clawkeeper')"
        />
      </div>

      <div class="relative flex min-h-0 flex-1 flex-col">
        <div
          ref="scroller"
          data-chat-history
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
          @scroll.passive="onHistoryScroll"
        >
          <template v-if="conversation?.messages.length">
            <div class="flex min-h-full flex-col justify-end px-[18px] py-5">
              <div>
                <ChatMessages :messages="conversation.messages" :busy="conversation.busy" />
              </div>
            </div>
            <div ref="newConversationFooter" class="flex justify-center border-t border-default px-[18px] py-6">
              <button
                type="button"
                class="flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-2 text-[13px] transition-colors disabled:opacity-40"
                :class="confirmReset ? 'bg-surface font-bold text-default' : 'text-muted'"
                :disabled="!canReset"
                @click="confirmNewConversation"
              >
                <UIcon name="i-lucide-square-pen" class="size-3.5" />
                {{ confirmReset ? t('confirmNewConversation') : t('newConversation') }}
              </button>
            </div>
          </template>
          <div v-else class="grid h-full place-items-center px-[18px] py-5">
            <p class="max-w-64 text-center text-[13px] leading-normal text-muted">
              {{ state || demo ? t('emptyHint') : t('connecting') }}
            </p>
          </div>
        </div>
        <ScrollDownButton :visible="!atBottom" class="bottom-3" @click="scrollToBottom('smooth')" />
      </div>

      <div
        ref="promptBox"
        class="px-3.5 pb-[max(10px,env(safe-area-inset-bottom))] pt-1"
        @input="readCursor"
        @keyup="readCursor"
        @click="readCursor"
        @focusin="readCursor"
        @focusout="cursors[selected] = null"
      >
        <p v-if="errorCode" class="mb-2 px-2 text-center text-[13px] text-bad">{{ errorText[errorCode]() }}</p>
        <UChatPrompt
          v-model="drafts[selected]"
          variant="naked"
          :placeholder="t('placeholder')"
          :maxlength="2000"
          :rows="1"
          autoresize
          :maxrows="6"
          enterkeyhint="send"
          :ui="{
            // One line is exactly 44px (24px line + 2 x 10px), so the 40px button sits centred in it
            // and stays at the bottom when the text wraps.
            root: 'rounded-[26px] bg-surface p-1.5 ring-0 shadow-none',
            base: 'min-h-11 py-2.5 ps-3 pe-13 text-[16px] leading-6 placeholder:text-dimmed',
            trailing: 'items-end pe-0.5 pb-0.5'
          }"
          @submit="send"
        >
          <template #trailing>
            <!-- Like ChatGPT: while the agent answers, the send button becomes a stop button. -->
            <TapButton
              v-if="conversation?.busy"
              :label="t('stop')"
              class="size-10 shrink-0 rounded-full bg-(--accent) text-(--on-accent) transition-transform active:scale-95"
              @tap="stop"
            >
              <span class="size-3.5 rounded-[3px] bg-current" />
            </TapButton>
            <TapButton
              v-else
              :label="t('send')"
              class="size-10 shrink-0 rounded-full bg-(--accent) text-(--on-accent) transition-[opacity,transform] active:scale-95 disabled:opacity-30"
              :disabled="!canSend"
              @tap="send"
            >
              <UIcon name="i-lucide-arrow-up" class="size-5" />
            </TapButton>
          </template>
        </UChatPrompt>
      </div>
    </template>
  </div>
</template>
