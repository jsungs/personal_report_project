import { catColor } from '../news/util'

export const CATS = ['정치', '경제', '사회', '문화'].map((name) => ({
  name,
  color: catColor(name),
}))
export const LINES = [...CATS, { name: 'hot', color: '#243245' }]
export const MODES = {
  출근: {
    label: '출근길',
    train: '출근길 열차',
    en: 'MORNING',
    color: '#F59E0B',
    soft: '#FEF3C7',
    paint: 'linear-gradient(135deg, #FBBF24, #F97316)',
    rules: ['내 태그 기사 먼저', '짧은 최신 기사', '그다음 그 밖의 기사'],
  },
  퇴근: {
    label: '퇴근길',
    train: '퇴근길 열차',
    en: 'EVENING',
    color: '#818CF8',
    soft: '#E0E7FF',
    paint: 'linear-gradient(135deg, #4338CA, #7C3AED)',
    rules: ['내 태그 기사 먼저', '오늘의 반응순', '그다음 그 밖의 기사'],
  },
  북마크: {
    label: '북마크',
    train: '북마크',
    en: 'BOOKMARK',
    color: '#334155',
    soft: '#E2E8F0',
    paint: 'linear-gradient(135deg, #334155, #0F172A)',
    rules: ['내가 북마크한 기사', '최신 기사 순'],
  },
}
// 처음 여는 탭: 오후 4~9시는 퇴근길, 그 밖은 출근길
export function startMode() {
  const hour = new Date().getHours()
  return hour >= 16 && hour < 21 ? '퇴근' : '출근'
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
  const interest = (a) => a.tags.filter((t) => d.myTags.includes(t)).length
  const newest = (a, b) =>
    b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id
  const morning = (a) =>
    (a.interest || 0) +
    20 / Math.max(1, a.minutes || 1) +
    25 *
      Math.pow(
        0.5,
        Math.max(
          0,
          Date.now() - new Date(a.publishedAt.replace(' ', 'T')).getTime(),
        ) / 43200000,
      )
  const sort = (a, b) =>
    Number(d.isRead(a.id)) - Number(d.isRead(b.id)) ||
    (mode === '퇴근'
      ? (b.heat || 0) - (a.heat || 0) || (b.interest || 0) - (a.interest || 0)
      : morning(b) - morning(a)) ||
    newest(a, b)
  for (const { name } of CATS) {
    const list = d.news.filter(
      (a) => a.category === name && !a.hidden && !a.duplicate && matches(a),
    )
    const mine = list.filter((a) => interest(a) > 0).sort(sort)
    const rest = list.filter((a) => !interest(a)).sort(sort)
    const ids = [...mine, ...rest].map((a) => a.id)
    const previous = (pinned?.[name] || []).filter(
      (id) => d.find(id)?.category === name,
    )
    routes[name] = [...new Set([...previous, ...ids])].slice(0, 6)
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
