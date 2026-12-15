<script setup lang="ts">
/**
 * Safari triggers the Taptic Engine when an
 * `<input type="checkbox" switch>` toggles, so an invisible switch covers the button. Other
 * platforms get a plain button and a short vibration where supported.
 */
const props = withDefaults(defineProps<{ label: string; disabled?: boolean }>(), { disabled: false })
const emit = defineEmits<{ tap: [] }>()
const checked = ref(false)
const supportsSwitch = import.meta.client && /iPhone|iPad/.test(navigator.userAgent)

function tap() {
  if (props.disabled) return
  if (!supportsSwitch) navigator.vibrate?.(8)
  emit('tap')
  requestAnimationFrame(() => (checked.value = false))
}
</script>

<template>
  <label v-if="supportsSwitch && !disabled" class="relative grid cursor-pointer place-items-center">
    <span aria-hidden="true" class="contents"><slot /></span>
    <input
      v-model="checked"
      type="checkbox"
      switch
      :aria-label="label"
      class="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
      @change="tap"
    />
  </label>
  <button v-else type="button" class="grid place-items-center" :aria-label="label" :disabled="disabled" @click="tap">
    <slot />
  </button>
</template>
