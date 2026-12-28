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

// Cumulative progress per open. A retried beacon cannot double-count time.
export function trackReading(uid, articleId, event, display) {
  const body = document.querySelector('.detail-content')
  if (!event || !body) return
  const notify = () => {
    try {
      if (uid) localStorage.setItem('mews.preferences.' + uid, Date.now())
    } catch {}
  }
  notify()
  let last = performance.now(),
    ms = event.seconds_read * 1000
  let depth = event.completion,
    sent = ''
  let active = false, lastAction = last
  const wake = () => { lastAction = performance.now() }
  function measure() {
    const now = performance.now()
    if (active) ms += Math.max(0,Math.min(6000,now-last,lastAction+60000-last))
    last = now
    const rect = body.getBoundingClientRect()
    active =
      !document.hidden &&
      document.hasFocus() &&
      !document.querySelector('dialog[open]') &&
      rect.height > 0 &&
      rect.top < innerHeight &&
      rect.bottom > 0
    if (!active) {
      if (rect.bottom<=0) display(100)
      if (rect.top>=innerHeight) display(0)
      return
    }
    const percent = Math.min(
      100,
      Math.max(0, Math.floor((100 * (innerHeight - rect.top)) / rect.height)),
    )
    depth = Math.max(depth, percent)
    display(percent)
  }
  function flush() {
    measure()
    const seconds = Math.min(3600, Math.floor(ms / 1000))
    const payload = JSON.stringify({
      seconds,
      completion: depth,
      event: event.id,
    })
    if (!seconds || sent === payload) return
    sent = payload
    fetch('/api/me/reading/' + articleId, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    })
      .then((r) => {
        if (r.ok) notify()
        else sent = ''
      })
      .catch(() => {
        sent = ''
      })
  }
  const activity=['scroll','pointerdown','keydown','focus']
  activity.forEach(name=>window.addEventListener(name,wake,{passive:true}))
  const timer = setInterval(flush, 5000)
  const listeners = ['pagehide', 'blur', 'focus', 'hashchange']
  listeners.forEach((name) => window.addEventListener(name, flush))
  document.addEventListener('visibilitychange', flush)
  window.addEventListener('scroll', measure, { passive: true })
  measure()
  return () => {
    clearInterval(timer)
    activity.forEach(name=>window.removeEventListener(name,wake))
    listeners.forEach((name) => window.removeEventListener(name, flush))
    document.removeEventListener('visibilitychange', flush)
    window.removeEventListener('scroll', measure)
    flush()
  }
}
