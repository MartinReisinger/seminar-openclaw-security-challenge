<script setup lang="ts">
// "Agent is responding": three dots lighting up in a wave. `small` fits presenter tiles.
defineProps<{ small?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <span class="inline-flex items-center" :class="small ? 'h-4 gap-1' : 'h-6 gap-1.5'" role="status" :aria-label="t('thinking')">
    <span
      v-for="index in 3"
      :key="index"
      class="thinking-dot"
      :class="{ 'thinking-dot-small': small }"
      :style="{ animationDelay: `${(index - 1) * 160}ms` }"
    />
  </span>
</template>
