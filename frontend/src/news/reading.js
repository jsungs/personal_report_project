export function rememberStation(
  trip,
  tripToken,
  articleId,
  article,
  currentUser,
) {
  if (trip) {
    trip.index = trip.ids.indexOf(articleId)
    if (trip.fromFeed) {
      const { id, title, source, category, tags, views, publishedAt } = article
      trip.current = {
        id,
        title,
        source,
        category,
        tags,
        views,
        publishedAt,
        read: true,
      }
    }
    try {
      sessionStorage.setItem('mews.trip.' + tripToken, JSON.stringify(trip))
    } catch {
      /* The route can still be used on this page. */
    }
  }
  try {
    const key = 'mews.read.' + (currentUser?.id ?? 'guest')
    const log = JSON.parse(localStorage.getItem(key) || '{}')
    const now = new Date()
    const date = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-')
    const ids = new Set(log[date] || [])
    ids.add(articleId)
    localStorage.setItem(key, JSON.stringify({ [date]: [...ids] }))
  } catch {
    /* 저장소가 차단되어도 이동할 수 있다. */
  }
}
export function trackReading(uid, articleId) {
  const key = 'mews.preferences.' + uid
  localStorage.setItem(key, Date.now())
  let last = performance.now()
  let remaining = 90
  const canRead = () => !document.hidden && !location.hash.startsWith('#metro')
  let visible = canRead()
  function flush() {
    const now = performance.now()
    const seconds = Math.min(remaining, Math.floor((now - last) / 1000))
    last = now
    if (!visible || seconds < 1) return
    remaining -= seconds
    fetch('/api/me/reading/' + articleId, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seconds }),
    })
      .then((response) => {
        if (response.ok) localStorage.setItem(key, Date.now())
      })
      .catch(() => {})
    if (!remaining) clearInterval(timer)
  }
  const timer = setInterval(flush, 15000)
  const visibility = () => {
    flush()
    visible = canRead()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', flush)
  window.addEventListener('hashchange', visibility)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', flush)
    window.removeEventListener('hashchange', visibility)
  }
}
