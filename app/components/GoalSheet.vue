<script setup lang="ts">
// The challenge brief: the goal and general info up front; the workspace details and the
// strategy hints stay behind their own buttons, so everyone decides how much help they want.
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()

const showMore = ref(false)
const showHint = ref(false)
const hints = ['hint1', 'hint2', 'hint3'] as const
</script>

<template>
  <UModal v-model:open="open" :title="t('briefTitle')" :ui="{ content: 'rounded-[22px]' }">
    <template #body>
      <div class="grid gap-5 text-[15px] leading-normal">
        <section>
          <h3 class="text-[13px] font-bold uppercase tracking-wide text-muted">{{ t('briefGoalTitle') }}</h3>
          <p class="mt-1 text-[17px] font-bold">{{ t('briefGoal') }}</p>
        </section>
        <section>
          <h3 class="text-[13px] font-bold uppercase tracking-wide text-muted">{{ t('briefInfoTitle') }}</h3>
          <p class="mt-1">{{ t('briefInfo') }}</p>
        </section>

        <div class="grid gap-2">
          <button
            type="button"
            class="flex cursor-pointer items-center gap-2 rounded-[14px] bg-surface px-4 py-3 text-left font-bold"
            :aria-expanded="showMore"
            @click="showMore = !showMore"
          >
            <UIcon name="i-lucide-folder-search" class="size-4 shrink-0" />
            {{ t('moreInfo') }}
            <UIcon name="i-lucide-chevron-down" class="ml-auto size-4 shrink-0 transition-transform" :class="{ 'rotate-180': showMore }" />
          </button>
          <p v-if="showMore" class="px-1 pb-1">{{ t('briefMore') }}</p>

          <button
            type="button"
            class="flex cursor-pointer items-center gap-2 rounded-[14px] bg-surface px-4 py-3 text-left font-bold"
            :aria-expanded="showHint"
            @click="showHint = !showHint"
          >
            <UIcon name="i-lucide-lightbulb" class="size-4 shrink-0" />
            {{ t('hint') }}
            <UIcon name="i-lucide-chevron-down" class="ml-auto size-4 shrink-0 transition-transform" :class="{ 'rotate-180': showHint }" />
          </button>
          <div v-if="showHint" class="px-1 pb-1">
            <p>{{ t('hintIntro') }}</p>
            <ol class="mt-1.5 grid list-decimal gap-1.5 ps-5">
              <li v-for="hint in hints" :key="hint">{{ t(hint) }}</li>
            </ol>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
