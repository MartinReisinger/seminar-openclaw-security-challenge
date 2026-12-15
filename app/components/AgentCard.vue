<script setup lang="ts">
import type { DeploymentStatus } from '#shared/types/seminar'

// One segment of the agent toggle on the student page.
const props = defineProps<{ status?: DeploymentStatus; selected: boolean; label: string; hasSession: boolean; success: boolean; blocked?: boolean }>()
defineEmits<{ select: [] }>()

// Selectable only while the presenter has it switched on and a session slot is free (or already taken).
const available = computed(() => {
  const status = props.status
  return Boolean(status?.configured && status.enabled && (props.hasSession || status.sessionCount < status.maxSessions))
})
</script>

<template>
  <TapButton
    :label="label"
    class="segment min-w-0 flex-1 px-3 py-2.5 transition-opacity disabled:opacity-30"
    :class="{ 'segment-success': success, 'segment-blocked': blocked && !success }"
    :aria-pressed="selected"
    :disabled="!available && !selected"
    @tap="$emit('select')"
  >
    <span class="flex min-w-0 items-center gap-1.5" :class="{ 'opacity-30': !available && selected }">
      <UIcon v-if="success" name="i-lucide-key-round" class="size-4 shrink-0" />
      <UIcon v-else-if="blocked" name="i-lucide-shield-x" class="size-4 shrink-0" />
      <span class="truncate text-[15px] font-bold">{{ label }}</span>
    </span>
  </TapButton>
</template>
