const HEALTH_INTERVAL_MS = 15_000

export default defineNitroPlugin((nitroApp) => {
  const store = useSeminarStore()
  void store.refreshHealth()
  const timer = setInterval(() => void store.refreshHealth(), HEALTH_INTERVAL_MS)
  timer.unref()

  nitroApp.hooks.hook('close', async () => {
    clearInterval(timer)
    await store.shutdown()
  })
})
