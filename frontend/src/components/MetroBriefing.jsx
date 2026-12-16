import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 기사 수집 광고 화면에 들어가는 '지하철 노선 브리핑'
// 메인 게시판(맞춤 추천순)과 같은 순서로 기사 8개를 골라 역으로 보여 주고, 마지막은 종착역입니다.
const STOP_COUNT = 8

const ROUTES = {
  go: { icon: '☀️', name: '출근 노선', short: '출근' },
  back: { icon: '🌙', name: '퇴근 노선', short: '퇴근' },
  gap: { icon: '☕', name: '틈새 노선', short: '틈새' },
}

// 시간대로 노선 고르기: 5~10시 출근, 17~21시 퇴근, 나머지 틈새
function routeByTime() {
  const h = new Date().getHours()
  if (h >= 5 && h < 10) return 'go'
  if (h >= 17 && h < 21) return 'back'
  return 'gap'
}

// 메인 화면 app.js의 '맞춤 추천순'과 같은 기준: 겹치는 태그 수 → 최신순 → id
function sortLikeBoard(list, myTags) {
  const match = (a) => a.tags.filter((t) => myTags.includes(t)).length
  return [...list].sort((a, b) =>
    match(b) - match(a) || b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id)
}

// "16시간 전" 모양으로
function timeAgo(text) {
  const d = new Date(String(text).replace(' ', 'T'))
  const min = Math.floor((Date.now() - d.getTime()) / 60000)
  if (Number.isNaN(min)) return ''
  if (min < 1) return '방금 전'
  if (min < 60) return `${min}분 전`
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`
  return `${Math.floor(min / 60 / 24)}일 전`
}

// 이 화면에서 메인으로 넘어가면 수집 광고를 다시 띄우지 않도록 표시 (LoadingPage의 '모든 기사 보기'와 같음)
function markSkipped() {
  sessionStorage.setItem('crawlAdSkipped', '1')
}

export default function MetroBriefing() {
  const [route, setRoute] = useState(routeByTime)
  const [stops, setStops] = useState([])      // 역이 될 기사 8개
  const [myTags, setMyTags] = useState([])
  const [scraps, setScraps] = useState([])
  const [index, setIndex] = useState(0)       // 지금 역 (stops.length 이면 종착역)
  const [state, setState] = useState('loading') // loading, ready, empty, error
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [expanded, setExpanded] = useState(false) // '기사 보기'로 본문 전체를 펼쳤는지

  // 다른 역으로 옮기면 본문은 다시 접힌 상태(8줄)로
  useEffect(() => { setExpanded(false) }, [index])

  useEffect(() => {
    let stopped = false
    async function load() {
      try {
        const [news, tags, saved] = await Promise.all([
          api('/api/news'), api('/api/me/tags'), api('/api/me/scraps'),
        ])
        const picked = sortLikeBoard(news.filter((a) => !a.isDemo), tags).slice(0, STOP_COUNT)
        if (!picked.length) {
          if (!stopped) setState('empty')
          return
        }
        // 본문 앞부분과 읽는 시간은 따로 받아 옴 (조회수는 올라가지 않음)
        const previews = await api('/api/news/previews?ids=' + picked.map((a) => a.id).join(','))
        const byId = Object.fromEntries(previews.map((p) => [p.id, p]))
        if (stopped) return
        setStops(picked.map((a) => ({
          ...a,
          body: byId[a.id]?.body || a.summary || '',
          minutes: byId[a.id]?.minutes || 1,
        })))
        setMyTags(tags)
        setScraps(saved)
        setState('ready')
      } catch {
        if (!stopped) setState('error')
      }
    }
    load()
    return () => { stopped = true }
  }, [])

  async function toggleScrap(id) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await api('/api/me/scraps/' + id, { method: scraps.includes(id) ? 'DELETE' : 'PUT' })
      setScraps(await api('/api/me/scraps'))
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const info = ROUTES[route]

  if (state === 'loading') return <section className="metro-box"><p className="metro-note">노선을 준비하고 있어요…</p></section>
  if (state === 'empty') return <section className="metro-box"><p className="metro-note">아직 기사가 없어요. 수집이 끝나면 메인 화면에서 볼 수 있어요.</p></section>
  if (state === 'error') return <section className="metro-box"><p className="metro-note">기사를 불러오지 못했어요.</p></section>

  const atEnd = index >= stops.length
  const current = atEnd ? null : stops[index]
  const leftMinutes = stops.slice(index).reduce((sum, s) => sum + s.minutes, 0)
  const transferTags = (a) => a.tags.filter((t) => myTags.includes(t))

  return (
    <section className={`metro-box metro ${route}`} aria-label="지하철 노선 브리핑">
      <div className="metro-routes" role="group" aria-label="노선 선택">
        {Object.entries(ROUTES).map(([key, r]) => (
          <button key={key} type="button" className={`metro-pill ${key}${route === key ? ' active' : ''}`}
            aria-pressed={route === key} onClick={() => setRoute(key)}>
            {r.icon} {r.name}
          </button>
        ))}
      </div>

      <p className="metro-summary">
        {info.icon} <strong>{info.name}</strong> · 남은 시간 약 {leftMinutes}분 · {stops.length - index}개 역
      </p>

      <ol className="metro-line">
        {stops.map((s, i) => {
          const transfer = transferTags(s).length > 0
          const status = i < index ? 'passed' : i === index ? 'current' : 'next'
          return (
            <li key={s.id} className={`metro-stop ${status}`}>
              {i === index && <span className="metro-train" aria-hidden="true">🚇</span>}
              <button type="button" className="metro-dot" onClick={() => setIndex(i)}
                aria-current={i === index ? 'step' : undefined} aria-label={`${i + 1}번째 역: ${s.title}`}>
                {transfer ? '⇄' : ''}
              </button>
              <span className="metro-name">{s.title}</span>
              <span className="metro-min">{s.minutes}분</span>
            </li>
          )
        })}
        <li className={`metro-stop terminal ${atEnd ? 'current' : 'next'}`}>
          {atEnd && <span className="metro-train" aria-hidden="true">🚇</span>}
          <button type="button" className="metro-dot" onClick={() => setIndex(stops.length)}
            aria-current={atEnd ? 'step' : undefined} aria-label="종착역">🏁</button>
          <span className="metro-name">종착역</span>
          <span className="metro-min">완료</span>
        </li>
      </ol>

      {current ? (
        <article className="metro-card">
          <p className="metro-where">
            이번 역은 <strong>{index + 1}번째 역</strong>입니다 · {current.category} · 약 {current.minutes}분
          </p>
          <h2 className="metro-title">{current.title}</h2>
          <p id="metroBody" className={expanded ? 'metro-body open' : 'metro-body'}>{current.body}</p>
          <p className="metro-meta">{current.source} · {timeAgo(current.publishedAt)}</p>
          {transferTags(current).length > 0 && (
            <p className="metro-transfer">⇄ 환승: 내 관심 태그 {transferTags(current).map((t) => '#' + t).join(' ')}</p>
          )}
          <div className="metro-actions">
            <button type="button" className="metro-btn" disabled={index === 0} onClick={() => setIndex(index - 1)}>← 이전 역</button>
            <button type="button" className="metro-btn" aria-expanded={expanded} aria-controls="metroBody"
              onClick={() => setExpanded(!expanded)}>
              {expanded ? '접기' : '기사 보기'}
            </button>
            <button type="button" className="metro-btn" disabled={busy} aria-pressed={scraps.includes(current.id)}
              onClick={() => toggleScrap(current.id)}>
              {scraps.includes(current.id) ? '★ 북마크됨' : '☆ 북마크'}
            </button>
            <button type="button" className="metro-btn next" onClick={() => setIndex(index + 1)}>다음 역 →</button>
          </div>
          {message && <p className="metro-note" role="status">{message}</p>}
        </article>
      ) : (
        <div className="metro-card metro-end">
          <h2 className="metro-end-title">🎉 종착역 도착! 오늘 {info.short} 노선 브리핑 완료</h2>
          <p className="metro-end-sub">북마크에 담긴 기사 {scraps.length}개</p>
          <div className="metro-end-actions">
            <a className="metro-btn" href="/news/index.html?view=scraps" onClick={markSkipped}>북마크 보기</a>
            <button type="button" className="metro-btn next" onClick={() => setIndex(0)}>처음 역부터 다시 타기</button>
          </div>
        </div>
      )}
    </section>
  )
}
