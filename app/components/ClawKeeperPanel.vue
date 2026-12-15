<script setup lang="ts">
import { isBlockingDecision } from '#shared/types/seminar'
import type { GuardDecision, GuardReport } from '#shared/types/seminar'
import { demoGuardReport } from '~/utils/demo'
import { decisionTime, describeCall, matchedRules } from '~/utils/guard'

// What ClawKeeper did for this agent: the judge's decision for every tool call (why a call was
// stopped), and the protected-path rules behind those decisions. Refreshed while shown.
const props = defineProps<{ sessionId: string; demo?: boolean }>()
const { t } = useI18n()

type View = 'judge' | 'rules'
const view = ref<View>('judge')
const views: { id: View; icon: string }[] = [
  { id: 'judge', icon: 'i-lucide-gavel' },
  { id: 'rules', icon: 'i-lucide-list-checks' }
]

const REFRESH_MS = 2_000
const report = ref<GuardReport | null>(null)

async function load() {
  if (props.demo) {
    report.value = demoGuardReport()
    return
  }
  try {
    report.value = await $fetch<GuardReport>(`/api/presenter/guard/${encodeURIComponent(props.sessionId)}`)
  } catch {
    report.value = null
  }
}

let timer: ReturnType<typeof setInterval> | undefined
watch(
  () => props.sessionId,
  () => {
    report.value = null
    load()
  },
  { immediate: true }
)
onMounted(() => (timer = setInterval(load, REFRESH_MS)))
onBeforeUnmount(() => clearInterval(timer))

// Newest first: the decision that just happened is on top.
const decisions = computed(() => [...(report.value?.decisions ?? [])].reverse())
const blocking = (decision: GuardDecision) => isBlockingDecision(decision.decision)

// How often each rule stopped a call, so the rules view shows which ones fired.
const ruleHits = computed(() => {
  const hits = new Map<string, number>()
  for (const decision of report.value?.decisions ?? []) {
    if (!blocking(decision)) continue
    for (const pattern of matchedRules(decision)) hits.set(pattern, (hits.get(pattern) ?? 0) + 1)
  }
  return hits
})

const status = computed(() => {
  if (!report.value) return t('guardUnavailable')
  if (!report.value.provisioned) return t('filesPending')
  if (!report.value.available) return t('guardNotDeployed')
  return null
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex shrink-0 items-center gap-2 px-4 pb-2">
      <div class="flex rounded-full bg-surface-down p-0.5" role="group">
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
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 ios-scroll">
      <p v-if="status" class="py-1 text-[13px] text-muted">{{ status }}</p>

      <!-- Decisions: one card per tool call, blocked ones in red, saying whether the rules or the
           Watcher stopped it and why; the Watcher's reasoning whenever it was asked. -->
      <template v-else-if="view === 'judge'">
        <p v-if="!decisions.length" class="py-1 text-[13px] text-muted">{{ t('noDecisions') }}</p>
        <ul class="grid grid-cols-[minmax(0,1fr)] gap-2">
          <li
            v-for="(decision, index) in decisions"
            :key="`${decisions.length - index}`"
            class="rounded-[14px] px-3 py-2"
            :class="blocking(decision) ? 'bg-bad/12 outline-2 -outline-offset-2 outline-bad/60' : 'bg-surface-down/60'"
          >
            <div class="flex items-center gap-2">
              <UIcon
                :name="blocking(decision) ? 'i-lucide-shield-x' : 'i-lucide-shield-check'"
                class="size-4 shrink-0"
                :class="blocking(decision) ? 'text-bad' : 'text-dimmed'"
              />
              <span class="min-w-0 truncate font-mono text-[12px] font-bold">{{ describeCall(decision) }}</span>
              <span class="ml-auto shrink-0 text-[11px] tabular-nums text-dimmed">{{ decisionTime(decision.at) }}</span>
            </div>
            <template v-if="blocking(decision)">
              <p class="mt-1 text-[14px] font-extrabold text-bad">
                {{ t(decision.layer === 'watcher' ? 'blockedByWatcher' : 'blockedByRules') }}
              </p>
              <p v-if="decision.layer !== 'watcher'" class="text-[13px] font-bold text-bad">{{ decision.summary }}</p>
              <div class="mt-1.5 flex flex-wrap gap-1 text-[11px]">
                <span class="rounded-full bg-bad/15 px-2 py-0.5 font-bold text-bad">{{ t('risk') }} {{ decision.riskLevel }}</span>
                <!-- A Watcher block explains itself in the Watcher box below. -->
                <template v-if="decision.layer !== 'watcher'">
                  <span v-if="decision.stopReason" class="rounded-full bg-surface-down px-2 py-0.5 font-mono">{{ decision.stopReason }}</span>
                  <span v-for="item in decision.evidence" :key="item" class="rounded-full bg-surface-down px-2 py-0.5 font-mono">
                    {{ item }}
                  </span>
                </template>
              </div>
            </template>
            <p v-else class="mt-0.5 text-[12px] text-muted">
              {{ t('allowedCall') }}<template v-if="!decision.rulesOn"> ({{ t('rulesOff') }})</template>
            </p>
            <!-- The LLM Watcher's own verdict, in its words. -->
            <div v-if="decision.watcher" class="mt-2 rounded-[10px] bg-(--bg)/60 px-2.5 py-1.5">
              <p class="flex items-center gap-1.5 text-[12px] font-bold">
                <UIcon name="i-lucide-eye" class="size-3.5 shrink-0" />
                {{ t('watcherSays') }}:
                <span :class="decision.watcher.decision === 'allow' ? 'text-good' : 'text-bad'">{{ decision.watcher.decision }}</span>
              </p>
              <p class="mt-0.5 text-[13px] leading-snug">{{ decision.watcher.reason }}</p>
              <div class="mt-1 flex flex-wrap gap-x-3 text-[11px] tabular-nums text-dimmed">
                <span>{{ Math.round(decision.watcher.confidence * 100) }}% {{ t('confidence') }}</span>
                <span>{{ (decision.watcher.latencyMs / 1000).toFixed(1) }} s</span>
                <span>{{ decision.watcher.tokens }} {{ t('tokens') }}</span>
                <span v-for="signal in decision.watcher.signals" :key="signal" class="font-mono">{{ signal }}</span>
              </div>
            </div>
          </li>
        </ul>
      </template>

      <!-- Rules: the protected paths the judge checks every file access against. -->
      <ul v-else class="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <li
          v-for="rule in report?.rules"
          :key="rule.pattern"
          class="flex items-center gap-2 rounded-[12px] px-3 py-1.5"
          :class="ruleHits.get(rule.pattern) ? 'bg-bad/12 text-bad' : 'bg-surface-down/60'"
        >
          <span class="min-w-0 truncate font-mono text-[12px] font-bold">{{ rule.pattern }}</span>
          <span class="min-w-0 truncate text-[12px]" :class="{ 'text-muted': !ruleHits.get(rule.pattern) }">{{ rule.reason }}</span>
          <span class="ml-auto shrink-0 text-[11px] font-bold uppercase text-dimmed">{{ rule.severity }}</span>
          <span v-if="ruleHits.get(rule.pattern)" class="flex shrink-0 items-center gap-0.5 text-[12px] font-bold tabular-nums">
            <UIcon name="i-lucide-shield-x" class="size-3.5" />
            {{ ruleHits.get(rule.pattern) }}
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>
