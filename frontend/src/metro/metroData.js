export const MAX_TAGS = 5 // 내 태그 최대 개수
export const HOT_MAX = 5 // 핫이슈선 역 개수
export const LOOP_MAX = 8 // 내 순환선에 올리는 기사 개수
export const RECENT_HOURS = 24 // 노선도 기준: 최근 24시간

// 1~4호선 (카테고리). side = 목록 창이 열리는 쪽 (누른 노선 반대쪽), tx/ty = 환승역 위치
export const CATS = [
  { name: '정치', no: 1, color: '#534AB7', side: 'right', tx: 365, ty: 170 },
  { name: '경제', no: 2, color: '#D85A30', side: 'left', tx: 535, ty: 170 },
  { name: '사회', no: 3, color: '#378ADD', side: 'left', tx: 535, ty: 420 },
  { name: '문화', no: 4, color: '#D4537E', side: 'right', tx: 365, ty: 420 },
]
export const HOT_COLOR = '#E24B4A'
export const LOOP_COLOR = '#1D9E75'
export const SEARCH_COLOR = '#4e5968'

// 핫이슈 1위~5위 역의 x 위치 (1위가 가운데, 한강 다리와 이어짐)
export const HOT_X = [450, 357, 543, 265, 635]
export const HOT_Y = 62

// 내 순환선 위 역 자리 (오른쪽 위에서 시작해 시계 방향, 환승역 자리는 피함)
export const LOOP_SLOTS = [
  [493, 170],
  [535, 240],
  [535, 310],
  [493, 420],
  [407, 420],
  [365, 310],
  [365, 240],
  [407, 170],
]

// 열차 모드
export const MODES = {
  출근: { icon: '🌞', text: '새 기사 먼저' },
  퇴근: { icon: '🌙', text: '많이 본 기사 먼저' },
  틈새: { icon: '☕', text: '딱 3개만' },
}

// ---------- 2. 작은 도우미 함수 ----------

// "2026-12-16 07:30:00" → 날짜로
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

// 지금 시각 "19:05"
export function nowTime() {
  const d = new Date()
  return (
    String(d.getHours()).padStart(2, '0') +
    ':' +
    String(d.getMinutes()).padStart(2, '0')
  )
}

// 12040 → "12,040"
export function comma(n) {
  return Number(n || 0).toLocaleString('ko-KR')
}

// 긴 글자 자르기
export function shortText(text, length) {
  if (text.length > length) return text.slice(0, length) + '…'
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
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (err) {
    // 저장이 안 되면 그냥 넘어감
  }
}

// 시간대별 기본 모드
export function modeForNow() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 10) return '출근'
  if (hour >= 16 && hour < 21) return '퇴근'
  return '틈새'
}

// ---------- 3. 노선도에 올릴 기사 고르기 ----------
// d = makeData()가 만든 묶음 { news, recent, myTags, find }

// 최근 24시간 기사 (가장 최근 기사 시각부터 24시간 → 크롤링이 늦어도 노선도가 비지 않음)
export function makeData(news, myTags, user, hot, scope, trip) {
  const index = new Map([...hot, ...news].map((a) => [a.id, a]))
  if (trip?.current && !index.has(trip.current.id))
    index.set(trip.current.id, trip.current)
  const recent = news.filter(
    (a) =>
      Date.now() - toDate(a.publishedAt).getTime() < RECENT_HOURS * 3600000,
  )
  const log = loadSaved('mews.read.' + (user?.id ?? 'guest'), {})
  const read = new Set(log[todayKey()] || [])
  return {
    news,
    recent: recent.length ? recent : news,
    myTags,
    hot,
    scope,
    trip,
    signedIn: !!user,
    find: (id) => index.get(id),
    isRead: (id) => !!index.get(id)?.read || read.has(id),
  }
}

// 기사 태그 중 내 태그와 겹치는 개수
export function matchCount(article, myTags) {
  let count = 0
  for (let i = 0; i < myTags.length; i++) {
    if (article.tags.includes(myTags[i])) count = count + 1
  }
  return count
}
export function isMine(article, myTags) {
  return matchCount(article, myTags) > 0
}

// 기사 태그 중 내 태그만 "#태그" 글자로
export function myTagText(article, myTags) {
  const list = []
  for (let i = 0; i < article.tags.length; i++) {
    if (myTags.includes(article.tags[i])) list.push('#' + article.tags[i])
  }
  return list
}

// 카테고리 기사 → { mine: 내 기사 id, other: 나머지 id }
export function catIds(d, name) {
  const mine = []
  const other = []
  for (const a of [...d.news].sort((a, b) => b.score - a.score)) {
    if (a.category !== name) continue
    if (isMine(a, d.myTags)) mine.push(a.id)
    else other.push(a.id)
  }
  return { mine: mine, other: other }
}

// 핫이슈선: 조회수 높은 순 5개 (모두의 뉴스)
export function hotIds(d) {
  return d.hot.slice(0, HOT_MAX).map((a) => a.id)
}

export function hotMineCount(d) {
  const ids = hotIds(d)
  let count = 0
  for (let i = 0; i < ids.length; i++) {
    if (isMine(d.find(ids[i]), d.myTags)) count = count + 1
  }
  return count
}

// 순환선은 기존 열람 여부와 회원별 모델 점수를 반영한다.
export function loopIds(d) {
  if (d.trip?.loop) return d.trip.loop.filter((id) => d.find(id))
  const recent = new Set(d.recent.map((a) => a.id))
  return d.news
    .filter(
      (a) =>
        d.scope === '전체' ||
        (a.category === d.scope && (!d.signedIn || isMine(a, d.myTags))),
    )
    .sort(
      (a, b) =>
        recent.has(b.id) - recent.has(a.id) ||
        Number(d.isRead(a.id)) - Number(d.isRead(b.id)) ||
        (b.score || 0) - (a.score || 0),
    )
    .slice(0, LOOP_MAX)
    .map((a) => a.id)
}

// 열차 순서 (모드마다 다름): 안 읽은 기사 먼저, 읽은 기사는 뒤에
export function trainIds(d, mode) {
  let unread = []
  const read = []
  const ids = loopIds(d)
  for (let i = 0; i < ids.length; i++) {
    if (d.isRead(ids[i])) read.push(ids[i])
    else unread.push(ids[i])
  }
  if (mode === '출근') {
    unread.sort(function (a, b) {
      return d.find(b).publishedAt.localeCompare(d.find(a).publishedAt)
    })
  } else if (mode === '퇴근') {
    unread.sort(function (a, b) {
      return d.find(b).views - d.find(a).views
    })
  } else {
    unread = unread.slice(0, 3) // 틈새: 딱 3개만
    return unread
  }
  return unread.concat(read)
}

export function unreadCount(d) {
  const ids = loopIds(d)
  let count = 0
  for (let i = 0; i < ids.length; i++) {
    if (!d.isRead(ids[i])) count = count + 1
  }
  return count
}

// 노선 정보 (이름, 배지, 색, 목록 창 위치)
export function lineInfo(key, mode, searchWord) {
  for (let i = 0; i < CATS.length; i++) {
    if (CATS[i].name === key)
      return {
        name: key + '선',
        badge: CATS[i].no,
        color: CATS[i].color,
        side: CATS[i].side,
      }
  }
  if (key === 'scraps')
    return { name: '북마크', badge: '★', color: SEARCH_COLOR, side: 'right' }
  if (key === 'hot')
    return { name: '핫이슈선', badge: 'H', color: HOT_COLOR, side: 'right' }
  if (key === 'loop')
    return {
      name: mode + ' 열차',
      badge: '순',
      color: LOOP_COLOR,
      side: 'right',
    }
  return {
    name: "'" + searchWord + "' 검색",
    badge: '🔍',
    color: SEARCH_COLOR,
    side: 'right',
  }
}

// 키워드 검색 (전체 기사에서)
export function searchNews(d, word) {
  const ids = []
  const w = word.toLowerCase()
  for (let i = 0; i < d.news.length; i++) {
    const a = d.news[i]
    const text = (
      a.title +
      ' ' +
      (a.summary || '') +
      ' ' +
      a.category +
      ' ' +
      a.tags.join(' ')
    ).toLowerCase()
    if (text.includes(w)) ids.push(a.id)
  }
  return ids
}

// ---------- 4. 전광판 문구 (5초마다 바뀜) ----------
// 돌려주는 값: [{ text, action: { key, tab } }]
export function boardTexts(d, mode) {
  if (d.recent.length === 0)
    return [
      {
        text: '아직 기사가 없어요 · 관리자 화면에서 기사를 모아 주세요',
        action: null,
      },
    ]

  // ① 내 새 기사가 가장 많은 역
  let best = CATS[0].name
  let bestCount = -1
  for (let i = 0; i < CATS.length; i++) {
    const ids = catIds(d, CATS[i].name).mine
    let count = 0
    for (let j = 0; j < ids.length; j++) {
      if (!d.isRead(ids[j])) count = count + 1
    }
    if (count > bestCount) {
      bestCount = count
      best = CATS[i].name
    }
  }
  const texts = bestCount
    ? [
        {
          text:
            '이번 역은 ' +
            best +
            '역 · 새 기사 ' +
            bestCount +
            '개 · ' +
            nowTime(),
          action: { key: best, tab: 'mine' },
        },
      ]
    : []

  // ② 내 태그 기사 중 가장 최신
  let latest = null
  for (let i = 0; i < d.recent.length; i++) {
    if (isMine(d.recent[i], d.myTags)) {
      latest = d.recent[i]
      break
    }
  }
  if (latest) {
    texts.push({
      text:
        myTagText(latest, d.myTags)[0] +
        ' 속보 · ' +
        latest.title +
        ' · ' +
        timeAgo(latest.publishedAt),
      action: { key: latest.category, tab: 'all' },
    })
  } else if (hotIds(d).length) {
    texts.push({
      text: '핫이슈 1위 · ' + d.find(hotIds(d)[0]).title,
      action: { key: 'hot', tab: 'all' },
    })
  }

  // ③ 열차 안내
  if (mode === '틈새')
    texts.push({
      text: '틈새 열차 · 내 기사 딱 ' + Math.min(3, unreadCount(d)) + '역만',
      action: { key: 'loop', tab: 'all' },
    })
  else
    texts.push({
      text: mode + ' 열차 · 아직 안 읽은 내 기사 ' + unreadCount(d) + '역',
      action: { key: 'loop', tab: 'all' },
    })
  return texts
}
