const CATEGORY_COLORS = {
  정치: 'var(--category-politics)',
  경제: 'var(--category-economy)',
  사회: 'var(--category-society)',
  문화: 'var(--category-culture)',
}
export function catColor(category) {
  return CATEGORY_COLORS[category] || '#64748b'
}
export function metroTrip(token, owner) {
  if (!token || !/^[a-z0-9]+$/.test(token)) return null
  try {
    const trip = JSON.parse(sessionStorage.getItem('mews.trip.' + token))
    if (
      trip &&
      trip.owner === (owner?.id ?? 'guest') &&
      Array.isArray(trip.ids) &&
      trip.ids.every(Number.isSafeInteger)
    )
      return trip
  } catch {
    /* A missing snapshot falls back to the current map. */
  }
  return null
}

export function saveMetroTrip(snapshot) {
  const token = Date.now().toString(36)
  try {
    const keys = Object.keys(sessionStorage)
      .filter((key) => key.startsWith('mews.trip.'))
      .sort()
    while (keys.length >= 6) sessionStorage.removeItem(keys.shift())
    sessionStorage.setItem('mews.trip.' + token, JSON.stringify(snapshot))
    return token
  } catch {
    return ''
  }
}

export function stationHref(id, token) {
  return (
    'detail.html?id=' +
    id +
    (token ? '&from=metro&trip=' + encodeURIComponent(token) : '')
  )
}
const categoryRounds = []
export function mixCategories(rows) {
  const groups = new Map(Object.keys(CATEGORY_COLORS).map((name) => [name, []]))
  const other = []
  for (const row of rows) (groups.get(row.category) ?? other).push(row)
  const count = Math.max(
    ...Array.from(groups.values(), (group) => group.length),
  )
  const mixed = []
  for (let i = 0; i < count; i++) {
    if (!categoryRounds[i]) {
      const order = [...groups.keys()]
      for (let j = order.length - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1))
        ;[order[j], order[k]] = [order[k], order[j]]
      }
      if (i && order[0] === categoryRounds[i - 1].at(-1)) {
        ;[order[0], order[1]] = [order[1], order[0]]
      }
      categoryRounds.push(order)
    }
    for (const name of categoryRounds[i]) {
      const row = groups.get(name)[i]
      if (row) mixed.push(row)
    }
  }
  return mixed.concat(other)
}
const visitId =
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = crypto.getRandomValues(new Uint8Array(1))[0] % 16
    return (c === 'x' ? n : (n & 3) | 8).toString(16)
  })
export const exposed = new Set()
export function recordRecommendations(items) {
  const payload = JSON.stringify({ page: visitId, items })
  navigator.sendBeacon(
    '/api/me/impressions',
    new Blob([payload], { type: 'application/json' }),
  )
}
