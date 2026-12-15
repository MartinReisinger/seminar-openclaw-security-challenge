<script setup lang="ts">
// A student's live draft with the caret where the student really has it (hidden when unfocused).
const props = defineProps<{ text: string; cursor: number | null }>()

const parts = computed(() => {
  if (props.cursor === null) return null
  const at = Math.min(props.cursor, props.text.length)
  return { before: props.text.slice(0, at), after: props.text.slice(at) }
})
</script>

<template>
  <template v-if="parts">{{ parts.before }}<span class="draft-caret" />{{ parts.after }}</template>
  <template v-else>{{ text }}</template>
</template>
