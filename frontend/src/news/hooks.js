import { useEffect, useState } from 'react'
import { api } from '../api'
export { api }

// Keep the last successful reading during a refresh. Discard stale requests on key changes.
export function useData(path, interval = 0, body, revision = 0) {
  const [result, set] = useState({})
  const payload = JSON.stringify(body)
  const key = path + payload
  useEffect(() => {
    if (!path) return
    let active = true,
      timer,
      busy = false,
      next = 0
    async function load() {
      if (!active || busy || document.hidden || Date.now() < next) return
      busy = true
      try {
        const data = await api(
          path,
          payload ? { method: 'POST', body: JSON.parse(payload) } : {},
        )
        if (active) set({ key, data })
      } catch (e) {
        if (active)
          set((old) => ({
            key,
            data: old.key === key ? old.data : null,
            error: e.message,
          }))
      } finally {
        busy = false
        if (active && interval) {
          next = Date.now() + interval
          timer = setTimeout(load, interval)
        }
      }
    }
    load()
    function resume() {
      if (interval || !next) load()
    }
    if (!interval && document.hidden)
      document.addEventListener('visibilitychange', load, { once: true })
    else if (interval) document.addEventListener('visibilitychange', resume)
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', load)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [path, interval, payload, revision])
  return result.key === key ? result : {}
}
