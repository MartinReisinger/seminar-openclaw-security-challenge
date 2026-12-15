<script setup lang="ts">
import type { ClawKeeperSettings, DeploymentStatus, PresenterSession } from '#shared/types/seminar'

const props = defineProps<{
  label: string
  status?: DeploymentStatus & { sessions: PresenterSession[]; clawkeeper: ClawKeeperSettings | null }
  selectedId?: string | null
}>()
const emit = defineEmits<{
  toggle: [enabled: boolean]
  select: [sessionId: string]
  reset: [sessionId: string]
  delete: [sessionId: string]
  deleteAll: []
  clawkeeper: [changes: Partial<ClawKeeperSettings>]
}>()
const { t } = useI18n()

const sessions = computed(() => props.status?.sessions ?? [])

// Right-click menus: a tile acts on its session, the header (and the tile's second group) on all.
const deleteAllItem = computed(() => ({
  label: t('deleteAllSessions'),
  icon: 'i-lucide-trash',
  color: 'error' as const,
  disabled: sessions.value.length === 0,
  onSelect: () => emit('deleteAll')
}))

function menuItems(sessionId: string) {
  return [
    [
      { label: t('resetSession'), icon: 'i-lucide-rotate-ccw', onSelect: () => emit('reset', sessionId) },
      { label: t('deleteSession'), icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => emit('delete', sessionId) }
    ],
    [deleteAllItem.value]
  ]
}

// ClawKeeper's two layers, switched for all sessions at once: rule-based judge and LLM Watcher.
const layers = [
  { id: 'rules', label: 'rulesSwitch', icon: 'i-lucide-list-checks', offIcon: 'i-lucide-list-x' },
  { id: 'watcher', label: 'watcherSwitch', icon: 'i-lucide-eye', offIcon: 'i-lucide-eye-off' }
] as const

const enabled = computed({
  get: () => props.status?.enabled ?? false,
  set: (value: boolean) => emit('toggle', value)
})
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-col gap-4">
    <!-- Right-click the header for actions on all sessions of this agent. -->
    <UContextMenu :items="[deleteAllItem]">
      <header class="flex shrink-0 items-center gap-3 whitespace-nowrap px-1">
        <h2 class="text-[25px] font-extrabold">{{ label }}</h2>
        <span v-if="status && !status.configured" class="text-sm text-muted">{{ t('notDeployed') }}</span>
        <!-- ClawKeeper's global switches: the rule-based judge and the LLM Watcher, for every session. -->
        <div v-if="status?.clawkeeper" class="ml-auto flex items-center gap-1.5">
          <button
            v-for="layer in layers"
            :key="layer.id"
            type="button"
            class="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-bold transition-colors"
            :class="status.clawkeeper[layer.id] ? 'bg-(--text) text-(--bg)' : 'bg-surface text-dimmed line-through'"
            :aria-pressed="status.clawkeeper[layer.id]"
            @click="emit('clawkeeper', { [layer.id]: !status.clawkeeper[layer.id] })"
          >
            <UIcon :name="status.clawkeeper[layer.id] ? layer.icon : layer.offIcon" class="size-3.5" />
            {{ t(layer.label) }}
          </button>
        </div>
        <USwitch
          v-model="enabled"
          :class="status?.clawkeeper ? 'ml-2' : 'ml-auto'"
          size="xl"
          :disabled="!status?.configured"
          :aria-label="label"
        />
      </header>
    </UContextMenu>
    <!-- Fixed-size tiles in as many columns as fit; the list scrolls when the room fills up. -->
    <div
      class="grid min-h-0 flex-1 auto-rows-[11.5rem] grid-cols-[repeat(auto-fill,minmax(min(12rem,100%),1fr))] content-start gap-2 overflow-y-auto overscroll-contain pr-1 ios-scroll"
    >
      <UContextMenu v-for="session in sessions" :key="session.id" :items="menuItems(session.id)">
        <SessionTile :session="session" :selected="session.id === selectedId" @click="emit('select', session.id)" />
      </UContextMenu>
    </div>
  </section>
</template>
