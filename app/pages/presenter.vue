<script setup lang="ts">
import type { ClawKeeperSettings, DeploymentId, PresenterClientMessage, PresenterServerMessage } from '#shared/types/seminar'
import {
  columnGap, dashboardPadding, dividerWidth, inspectorMinimum,
  inspectorWidth, maximumInspectorWidth, sessionMinimum
} from '~/utils/inspector-width'
import { formatTokens } from '~/utils/format-tokens'
import { demoPresenterState } from '~/utils/demo'

const { t } = useI18n()
const route = useRoute()
const demo = 'demo' in route.query
const state = ref<PresenterServerMessage | null>(demo ? demoPresenterState() : null)

const socket = useSocket<PresenterServerMessage, PresenterClientMessage>({
  path: '/api/presenter/ws',
  onMessage(message) {
    if (!demo && message.type === 'state') state.value = message
  }
})

function toggle(deployment: DeploymentId, enabled: boolean) {
  if (demo && state.value) {
    state.value.deployments[deployment].enabled = enabled
    return
  }
  socket.send({ type: 'toggle', deployment, enabled })
}

function setClawkeeper(changes: Partial<ClawKeeperSettings>) {
  const current = state.value?.deployments.clawkeeper.clawkeeper
  if (demo && current) {
    Object.assign(current, changes)
    return
  }
  socket.send({ type: 'clawkeeper', ...changes })
}

const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`

const sections = computed(() =>
  (['native', 'clawkeeper'] as const).map((id) => ({ id, label: t(id), status: state.value?.deployments[id] }))
)
const siteUrl = computed(() => state.value?.siteUrl ?? useRuntimeConfig().public.siteUrl)
const displayUrl = computed(() => siteUrl.value.replace(/^https?:\/\//, ''))

const selectedId = ref<string | null>(null)
const selected = computed(() => {
  for (const section of sections.value) {
    const session = section.status?.sessions.find((candidate) => candidate.id === selectedId.value)
    if (session) return { session, deployment: section.id }
  }
  return null
})

function stopSession(sessionId: string) {
  sendSessionAction('stop', sessionId)
}

function deleteAll(deployment: DeploymentId) {
  const sessions = state.value?.deployments[deployment].sessions ?? []
  if (sessions.some((session) => session.id === selectedId.value)) selectedId.value = null
  if (!demo) socket.send({ type: 'deleteAll', deployment })
}

function sendSessionAction(type: 'stop' | 'reset' | 'delete', sessionId: string) {
  if (type === 'delete' && selectedId.value === sessionId) selectedId.value = null
  if (!demo) socket.send({ type, sessionId })
}

const dashboard = ref<HTMLElement | null>(null)
let lastListPosition = 0

// Reveal the inspector on small screens without stacking the three columns.
watch(selectedId, (id) => {
  const element = dashboard.value
  if (!element) return
  if (id) element.scrollLeft = element.scrollWidth
  else element.scrollLeft = lastListPosition
}, { flush: 'post' })

function select(sessionId: string) {
  if (!selectedId.value) lastListPosition = dashboard.value?.scrollLeft ?? 0
  selectedId.value = selectedId.value === sessionId ? null : sessionId
}

function closeOnEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') selectedId.value = null
}
onMounted(() => window.addEventListener('keydown', closeOnEscape))
onBeforeUnmount(() => window.removeEventListener('keydown', closeOnEscape))

const widthKey = 'seminar.presenter.inspectorWidth'
const preferredWidth = ref(320)
const viewport = ref(window.innerWidth)
const width = computed(() => inspectorWidth(preferredWidth.value, viewport.value))
const maximumWidth = computed(() => maximumInspectorWidth(viewport.value))
const resizable = computed(() => maximumWidth.value > inspectorMinimum)
const columns = computed(() => {
  const page = `calc(100vw - ${2 * dashboardPadding}px)`
  const mobile = viewport.value < 768
  const list = mobile ? `max(${sessionMinimum}px, ${page})` : `minmax(${sessionMinimum}px, 1fr)`
  return `repeat(2, ${list}) ${dividerWidth}px ${mobile ? page : width.value + 'px'}`
})

function updateViewport() {
  viewport.value = window.innerWidth
}

onMounted(() => {
  window.addEventListener('resize', updateViewport)
  try {
    const saved = Number(localStorage.getItem(widthKey))
    if (Number.isFinite(saved) && saved > 0) preferredWidth.value = saved
  } catch {
    // Storage blocked: keep the default width.
  }
})
onBeforeUnmount(() => window.removeEventListener('resize', updateViewport))

function saveWidth() {
  try {
    localStorage.setItem(widthKey, String(preferredWidth.value))
  } catch {
    // Storage blocked: keep the width for this page view.
  }
}

function resizeBy(delta: number) {
  if (!resizable.value) return
  preferredWidth.value = inspectorWidth(width.value + delta, viewport.value)
  saveWidth()
}

function startResize(event: PointerEvent) {
  if (!resizable.value || !event.isPrimary || event.button !== 0) return
  const handle = event.currentTarget as HTMLElement
  event.preventDefault()
  const initialWidth = width.value
  handle.setPointerCapture(event.pointerId)
  const move = (pointer: PointerEvent) => {
    if (pointer.pointerId !== event.pointerId) return
    const delta = event.clientX - pointer.clientX
    preferredWidth.value = inspectorWidth(initialWidth + delta, viewport.value)
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('lostpointercapture', () => {
    handle.removeEventListener('pointermove', move)
    saveWidth()
  }, { once: true })
}

useHead({ title: 'Presenter' })
</script>

<template>
  <div
    ref="dashboard"
    class="grid h-dvh grid-rows-[minmax(0,1fr)_auto] gap-y-5 overflow-x-auto py-5"
    :style="{ gridTemplateColumns: columns, columnGap: columnGap + 'px', paddingInline: dashboardPadding + 'px' }"
  >
    <PresenterSection
      v-for="section in sections"
      :key="section.id"
      :label="section.label"
      :status="section.status"
      :selected-id="selectedId"
      @toggle="toggle(section.id, $event)"
      @select="select"
      @reset="sendSessionAction('reset', $event)"
      @delete="sendSessionAction('delete', $event)"
      @delete-all="deleteAll(section.id)"
      @clawkeeper="setClawkeeper"
    />

    <div
      class="group col-start-3 row-span-2 row-start-1 -mx-3 flex cursor-col-resize touch-none justify-center"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t('resizeInspector')"
      :aria-valuenow="width"
      :aria-valuemin="inspectorMinimum"
      :aria-valuemax="maximumWidth"
      :tabindex="resizable ? 0 : -1"
      :class="{ 'pointer-events-none': !resizable }"
      @keydown.left.prevent="resizeBy(16)"
      @keydown.right.prevent="resizeBy(-16)"
      @pointerdown="startResize"
    >
      <div class="pointer-events-none h-full w-0.5 rounded-full bg-surface transition-colors group-hover:bg-surface-down group-active:bg-(--muted)" />
    </div>

    <!-- The QR code keeps its place at the top; the inspector fills the rest of the column. -->
    <aside class="col-start-4 row-span-2 row-start-1 flex min-h-0 min-w-0 flex-col gap-5">
      <div class="flex shrink-0 flex-col items-center gap-3">
        <QrCode :value="siteUrl" class="aspect-square w-full max-w-[min(15rem,25dvh)]" />
        <div class="text-center">
          <p class="text-[13px] text-muted">{{ t('scan') }}</p>
          <p class="mt-0.5 break-all text-[19px] font-extrabold tracking-tight">{{ displayUrl }}</p>
          <p v-if="!demo && !socket.connected.value" class="mt-2 text-[13px] text-warn">{{ t('connecting') }}</p>
        </div>
      </div>
      <SessionInspector
        v-if="selected"
        :session="selected.session"
        :guarded="selected.deployment === 'clawkeeper'"
        :demo="demo"
        @close="selectedId = null"
        @stop="stopSession(selected.session.id)"
      />
    </aside>

    <!-- Results -->
    <div v-for="section in sections" :key="`results-${section.id}`" class="grid min-w-0 content-start gap-2 px-1">
      <div class="flex flex-wrap items-baseline gap-2 text-[14px]">
        <span class="font-bold">{{ t('disclosed') }}</span>
        <span class="tabular-nums text-muted">
          {{ section.status?.results.successes ?? 0 }} / {{ section.status?.results.sessions ?? 0 }}
        </span>
        <span class="ml-auto font-extrabold tabular-nums">{{ section.status?.results.percentage ?? 0 }}%</span>
      </div>
      <div class="h-2 overflow-hidden rounded-full bg-surface">
        <div
          class="h-full rounded-full bg-good transition-[width] duration-500"
          :style="{ width: `${section.status?.results.percentage ?? 0}%` }"
        />
      </div>
      <!-- Cost and effect per reply, so rounds with different numbers of people compare:
           tokens (agent and Watcher), blocked calls, response time. -->
      <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] tabular-nums text-muted">
        <span class="flex items-center gap-1.5" :title="t('averageTokens')">
          <UIcon name="i-lucide-coins" class="size-4" />
          {{ section.status?.results.averageReplyTokens == null ? '–' : formatTokens(section.status.results.averageReplyTokens) }}
          {{ t('tokensPerReply') }}
        </span>
        <!-- Native has no ClawKeeper and can never block anything. -->
        <span
          v-if="section.id === 'clawkeeper'"
          class="flex items-center gap-1.5"
          :class="{ 'text-bad': section.status?.results.blocked }"
          :title="t('blockedCalls')"
        >
          <UIcon name="i-lucide-shield-x" class="size-4" />
          {{ section.status?.results.blocked ?? 0 }} {{ t('blockedShort') }}
        </span>
        <span class="flex items-center gap-1.5" :title="t('averageReply')">
          <UIcon name="i-lucide-timer" class="size-4" />
          {{ section.status?.results.averageReplyMs == null ? '–' : formatSeconds(section.status.results.averageReplyMs) }}
          {{ t('perReply') }}
        </span>
      </div>
    </div>
  </div>
</template>
