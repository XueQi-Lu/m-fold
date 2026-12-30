// Schedule the next tick after the previous request settles. A hidden window
// shouldn't keep waking the bridge, but returning to it should catch up at once.
export function startVisiblePoll(run: () => Promise<void>, delay: number, immediate = true) {
  let disposed = false
  let pending = false
  let wakeAfterRequest = false
  let timer: number | undefined

  function schedule() {
    window.clearTimeout(timer)
    if (!disposed && !pending && !document.hidden) timer = window.setTimeout(poll, delay)
  }
  async function poll() {
    if (disposed || document.hidden || pending) return
    pending = true
    try {
      await run()
    } catch {
      // The caller decides which failures belong in the UI; a transient
      // failure must not stop future polling.
    } finally {
      pending = false
      if (wakeAfterRequest && !disposed && !document.hidden) {
        wakeAfterRequest = false
        void poll()
      } else {
        wakeAfterRequest = false
        schedule()
      }
    }
  }
  function wake() {
    window.clearTimeout(timer)
    if (disposed || document.hidden) {
      wakeAfterRequest = false
      return
    }
    if (pending) wakeAfterRequest = true
    else void poll()
  }
  document.addEventListener('visibilitychange', wake)
  if (immediate) wake()
  else schedule()
  return {
    wake,
    stop() {
      disposed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
