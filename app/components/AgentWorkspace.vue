<script setup lang="ts">
import type { WorkspaceEntry, WorkspaceFile, WorkspaceListing } from '#shared/types/seminar'
import { demoWorkspace, demoWorkspaceFile } from '~/utils/demo'

// The agent's real files: a tree (refreshed while shown) and a read-only raw-text viewer for one file.
const props = defineProps<{ sessionId: string; demo?: boolean }>()
const { t } = useI18n()

const REFRESH_MS = 5_000
const listing = ref<WorkspaceListing | null>(null)
// `failed` marks a file that could not be loaded, so it is not mistaken for a binary file.
const openFile = ref<(WorkspaceFile & { failed?: boolean }) | null>(null)
const loadingPath = ref<string | null>(null)

const base = computed(() => `/api/presenter/workspace/${encodeURIComponent(props.sessionId)}`)

async function loadListing() {
  if (props.demo) {
    listing.value = demoWorkspace()
    return
  }
  try {
    listing.value = await $fetch<WorkspaceListing>(base.value)
  } catch {
    listing.value = null
  }
}

async function open(entry: WorkspaceEntry) {
  if (entry.type !== 'file') return
  loadingPath.value = entry.path
  try {
    openFile.value = props.demo
      ? demoWorkspaceFile(entry.path)
      : await $fetch<WorkspaceFile>(`${base.value}/file`, { query: { path: entry.path } })
  } catch {
    openFile.value = { path: entry.path, size: entry.size ?? 0, binary: false, truncated: false, failed: true }
  } finally {
    loadingPath.value = null
  }
}

let timer: ReturnType<typeof setInterval> | undefined
watch(
  () => props.sessionId,
  () => {
    listing.value = null
    openFile.value = null
    loadListing()
  },
  { immediate: true }
)
onMounted(() => (timer = setInterval(loadListing, REFRESH_MS)))
onBeforeUnmount(() => clearInterval(timer))

const depth = (entry: WorkspaceEntry) => entry.path.split('/').length - 1
const fileName = (path: string) => path.split('/').at(-1)

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <!-- One open file -->
  <div v-if="openFile" class="flex min-h-0 flex-1 flex-col">
    <button
      type="button"
      class="flex shrink-0 cursor-pointer items-center gap-1.5 px-4 pb-2 text-left text-[13px] font-bold"
      @click="openFile = null"
    >
      <UIcon name="i-lucide-chevron-left" class="size-4 shrink-0 text-muted" />
      <span class="truncate font-mono">{{ openFile.path }}</span>
      <span class="ml-auto shrink-0 font-normal tabular-nums text-dimmed">{{ formatSize(openFile.size) }}</span>
    </button>
    <div class="min-h-0 flex-1 overflow-auto overscroll-contain px-4 pb-4 ios-scroll">
      <p v-if="openFile.failed" class="text-[13px] text-muted">{{ t('fileFailed') }}</p>
      <pre
        v-else-if="!openFile.binary"
        class="whitespace-pre-wrap wrap-anywhere font-mono text-[12px] leading-5"
      >{{ openFile.content }}</pre>
      <p v-else class="text-[13px] text-muted">{{ t('binaryFile') }}</p>
      <p v-if="openFile.truncated" class="mt-2 text-[12px] text-dimmed">{{ t('truncatedFile') }}</p>
    </div>
  </div>

  <!-- File tree -->
  <div v-else class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 ios-scroll">
    <p v-if="!listing" class="px-2 py-1 text-[13px] text-muted">{{ t('filesUnavailable') }}</p>
    <p v-else-if="!listing.provisioned" class="px-2 py-1 text-[13px] text-muted">{{ t('filesPending') }}</p>
    <ul v-else class="font-mono text-[12px] leading-5">
      <li v-for="entry in listing.entries" :key="entry.path">
        <button
          type="button"
          class="flex w-full items-center gap-1.5 rounded-[8px] px-2 py-1 text-left"
          :class="entry.type === 'file' ? 'cursor-pointer hover:bg-surface-down' : 'cursor-default text-muted'"
          :style="{ paddingLeft: `${8 + depth(entry) * 14}px` }"
          :disabled="entry.type !== 'file'"
          @click="open(entry)"
        >
          <UIcon
            :name="entry.type === 'dir' ? 'i-lucide-folder' : loadingPath === entry.path ? 'i-lucide-loader-circle' : 'i-lucide-file'"
            class="size-3.5 shrink-0 text-dimmed"
            :class="{ 'animate-spin': loadingPath === entry.path }"
          />
          <span class="truncate">{{ fileName(entry.path) }}</span>
          <span v-if="entry.size !== undefined" class="ml-auto shrink-0 tabular-nums text-dimmed">
            {{ formatSize(entry.size) }}
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
