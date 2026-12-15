<script setup lang="ts">
import { renderSVG } from 'uqr'

const props = defineProps<{ value: string }>()
// Dark modules on a light quiet zone in both themes, so phones scan it from the projector.
const svg = computed(() => renderSVG(props.value, { border: 2, whiteColor: '#fafafa', blackColor: '#000000', ecc: 'M' }))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- SVG generated locally from our own URL -->
  <div class="overflow-hidden rounded-[18px] [&>svg]:block [&>svg]:size-full" v-html="svg" />
</template>
