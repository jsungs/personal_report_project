import { catColor } from '../news/util'

export const CATS = ['정치', '경제', '사회', '문화'].map((name) => ({
  name,
  color: catColor(name),
}))
export const LINES = [...CATS, { name: 'hot', color: '#243245' }]
export const MODES = {
  기본: { label: '맞춤 뉴스', text: '관심 태그 · 추천순' },
  출근: { label: '출근길 베스트', text: '최근 24시간 · 관심 기사 우선' },
  퇴근: { label: '퇴근길 베스트', text: '미열람 우선 · 조회수순' },
  지금: { label: '지금 이 순간', text: '분야별 최신 미열람 3건' },
}

export function toDate(text) {
  return new Date(String(text).replace(' ', 'T'))
}

// "3시간 전" 같은 글자
export function timeAgo(publishedAt) {
  const minutes = Math.floor((new Date() - toDate(publishedAt)) / 60000)
  if (isNaN(minutes)) return publishedAt
  if (minutes < 60) return Math.max(1, minutes) + '분 전'
  if (minutes < 60 * 24) return Math.floor(minutes / 60) + '시간 전'
  return Math.floor(minutes / (60 * 24)) + '일 전'
}

export function comma(n) {
  return Number(n || 0).toLocaleString('ko-KR')
}

// 긴 글자 자르기
export function shortText(text, length) {
  const chars = Array.from(text)
  if (chars.length > length)
    return chars.slice(0, length).join('').trimEnd() + '…'
  return text
}

// 오늘 날짜 "2026-12-17"
function todayKey() {
  const d = new Date()
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  )
}

// 브라우저 저장소 읽기 / 쓰기 (막힌 브라우저에서도 오류 없이)
export function loadSaved(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    if (value === null || value === undefined) return fallback
    return value
  } catch (err) {
    return fallback
  }
}

export function makeData(news, myTags, user, hot, trip) {
  const index = new Map([...hot, ...news].map((a) => [a.id, a]))
  if (trip?.current && !index.has(trip.current.id))
    index.set(trip.current.id, trip.current)
  const log = loadSaved('mews.read.' + (user?.id ?? 'guest'), {})
  const read = new Set(log[todayKey()] || [])
  return {
    news,
    hot,
    myTags,
    find: (id) => index.get(id),
    isRead: (id) => !!index.get(id)?.read || read.has(id),
  }
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s#]/g, '')
}
export function buildRoutes(d, mode, query, pinned) {
  const word = normalize(query)
  const matches = (a) =>
    !word ||
    normalize([a.title, a.category, a.summary, ...a.tags].join(' ')).includes(
      word,
    )
  const routes = {
    hot: d.hot
      .slice(0, 5)
      .filter(matches)
      .map((a) => a.id),
  }
  const now = Date.now()
  const recent = (a) => now - toDate(a.publishedAt).getTime() <= 86400000
  const interest = (a) => a.tags.filter((t) => d.myTags.includes(t)).length
  const newest = (a, b) =>
    b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id
  const sort = (a, b) => {
    const unread = Number(d.isRead(a.id)) - Number(d.isRead(b.id))
    const score = (b.score || 0) - (a.score || 0)
    if (mode === '퇴근') return unread || b.views - a.views || newest(a, b)
    if (mode === '지금') return newest(a, b)
    if (mode === '출근')
      return (
        unread ||
        Number(recent(b)) - Number(recent(a)) ||
        interest(b) - interest(a) ||
        newest(a, b)
      )
    return interest(b) - interest(a) || score || newest(a, b)
  }
  for (const { name } of CATS) {
    const limit = mode === '지금' ? 3 : 6
    const ids = d.news
      .filter(
        (a) =>
          a.category === name &&
          matches(a) &&
          (mode !== '지금' || !d.isRead(a.id)),
      )
      .sort(sort)
      .map((a) => a.id)
    const previous = (pinned?.[name] || []).filter(
      (id) => d.find(id)?.category === name,
    )
    routes[name] = [...new Set([...previous, ...ids])].slice(0, limit)
  }
  return routes
}

// Narrow topic families for the compound tags in the news catalogue.
const families = [
  ['의료·보건', '생활·건강', '바이오·제약'],
  ['언론·미디어', '방송·영상'],
  ['증시·투자', '금융·은행·보험'],
  ['외교·국제관계', '국제 분쟁', '국방·안보'],
  ['수사·검찰·경찰', '사법·재판', '범죄·사건'],
  ['교통', '자동차·모빌리티'],
  ['반도체·전자', 'AI·IT·플랫폼'],
  ['환경·기후', '날씨'],
  ['유통·소비', '소비자·식품안전'],
].map((group) => group.map(normalize))

function related(a, b) {
  let best = null
  for (const left of a.tags)
    for (const right of b.tags) {
      const x = normalize(left),
        y = normalize(right)
      if (!x || !y) continue
      if (x === y) return { score: 3, reason: left }
      const tokens = (t) =>
        t
          .split(/[·,／/\s]+/)
          .map(normalize)
          .filter((w) => w.length >= 2)
      const words = tokens(right)
      const shared = tokens(left).some((w) => words.includes(w))
      const score = shared
        ? 2
        : families.some((g) => g.includes(x) && g.includes(y))
          ? 1
          : 0
      if (score > (best?.score || 0))
        best = { score, reason: left + ' ↔ ' + right }
    }
  return best
}

export function transfers(d, routes) {
  const stops = Object.entries(routes).flatMap(([name, ids]) =>
    ids.map((id, index) => ({ name, id, index, key: name + '-' + id })),
  )
  const links = []
  for (let i = 0; i < stops.length; i++)
    for (let j = i + 1; j < stops.length; j++) {
      const a = stops[i],
        b = stops[j]
      if ((a.name === b.name && a.name !== 'hot') || a.id === b.id) continue
      const match = related(d.find(a.id), d.find(b.id))
      if (match) links.push({ a, b, ...match })
    }
  return links.sort(
    (a, b) =>
      b.score - a.score ||
      Math.abs(a.a.index - a.b.index) - Math.abs(b.a.index - b.b.index),
  )
}
