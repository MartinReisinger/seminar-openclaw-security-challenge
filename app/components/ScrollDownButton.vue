<script setup lang="ts">
// Round "back to the latest message" button, shown while the reader has scrolled up.
defineProps<{ visible: boolean }>()
defineEmits<{ click: [] }>()
const { t } = useI18n()
</script>

<template>
  <Transition
    enter-from-class="opacity-0 translate-y-2"
    leave-to-class="opacity-0 translate-y-2"
    enter-active-class="transition duration-150"
    leave-active-class="transition duration-150"
  >
    <button
      v-if="visible"
      type="button"
      class="absolute left-1/2 z-10 grid size-10 -translate-x-1/2 cursor-pointer place-items-center rounded-full bg-surface-down text-default shadow-lg transition-transform active:scale-95"
      :aria-label="t('scrollDown')"
      @click="$emit('click')"
    >
      <UIcon name="i-lucide-arrow-down" class="size-5" />
    </button>
  </Transition>
</template>
