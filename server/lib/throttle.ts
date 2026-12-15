/**
 * Runs `task` at most once per `intervalMs`: the first call runs immediately,
 * calls during the interval collapse into one trailing run.
 */
export function createThrottle(task: () => void, intervalMs: number, now: () => number = Date.now) {
  let lastRun = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null

  function run() {
    timer = null
    lastRun = now()
    task()
  }

  return {
    schedule() {
      if (timer) return
      const wait = lastRun + intervalMs - now()
      if (wait <= 0) run()
      else timer = setTimeout(run, wait)
    },
    cancel() {
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}
