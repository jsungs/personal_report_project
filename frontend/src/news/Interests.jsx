import { Hide } from './Insights'
import InterestPopup from './InterestPopup'
import { useData } from './hooks'
import { useMemo, useState } from 'react'
import { catColor, saveMetroTrip, stationHref } from './util'

const sections = ['정치', '경제', '사회', '문화']
// Allocate the remaining tenths to the largest remainders so the labels sum to 100%.
function shares(items, weight) {
  if (!items.length) return []
  const weights = items.map(weight)
  const total = weights.reduce((sum, value) => sum + value, 0)
  const divisor = total || items.length
  const parts = items.map((item, i) => {
    const units = (total ? weights[i] : 1) * 1000
    return {
      ...item,
      tenths: Math.floor(units / divisor),
      remainder: units % divisor,
    }
  })
  const left = 1000 - parts.reduce((sum, c) => sum + c.tenths, 0)
  const byRemainder = [...parts].sort((a, b) => b.remainder - a.remainder)
  for (let i = 0; i < left; i++) byRemainder[i].tenths++
  return parts
}
// Fixed category order keeps the similar green and pink apart around the ring.
function Donut({ items, total, category, choose }) {
  const [hovered, hover] = useState(null)
  const visible = items.filter((c) => c.tenths > 0)
  const gap = visible.length > 1 ? 8 : 0
  const active = items.find((c) => c.name === (hovered || category))
  const toggle = (name) => choose(category === name ? '전체' : name)
  let start = 0
  return (
    <div className="preference-donut" onMouseLeave={() => hover(null)}>
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={
          '선호 분야 비율: ' +
          items.map((c) => c.name + ' ' + c.tenths / 10 + '%').join(', ')
        }
      >
        {visible.map((c) => {
          const offset = -start
          start += c.tenths
          return (
            <circle
              key={c.name}
              cx="60"
              cy="60"
              r="48"
              pathLength="1000"
              transform="rotate(-90 60 60)"
              strokeDasharray={Math.max(2, c.tenths - gap) + ' 1000'}
              strokeDashoffset={offset}
              style={{ stroke: catColor(c.name) }}
              className={active && active.name !== c.name ? 'dim' : undefined}
              onMouseEnter={() => hover(c.name)}
              onClick={() => toggle(c.name)}
            />
          )
        })}
        <text x="60" y="55" className="donut-label">
          {active ? active.name : '총 열람'}
        </text>
        <text x="60" y="74" className="donut-value">
          {active ? active.tenths / 10 + '%' : total.toLocaleString() + '회'}
        </text>
      </svg>
      <div>
        {items.map((c) => (
          <button
            key={c.name}
            aria-pressed={category === c.name}
            onMouseEnter={() => hover(c.name)}
            onFocus={() => hover(c.name)}
            onBlur={() => hover(null)}
            onClick={() => toggle(c.name)}
          >
            <i style={{ background: catColor(c.name) }} />
            <span>{c.name}</span>
            <b>{c.tenths / 10}%</b>
          </button>
        ))}
      </div>
    </div>
  )
}
export default function Interests({
  user,
  rows,
  category,
  choose,
  hot,
  rev,
  blocked,
  refresh,
}) {
  const [days, setDays] = useState(0)
  const { data: counts, error } = useData(
    '/api/me/reading-distribution' + (days ? '?days=' + days : ''),
    60000,
    undefined,
    rev,
  )
  const total = counts
    ? sections.reduce((sum, name) => sum + counts[name], 0)
    : 0
  const categories = counts
    ? shares(
        sections.map((name) => ({ name })),
        (c) => counts[c.name],
      )
    : []
  const picks = useMemo(() => {
    const unread = rows
      .filter((a) => !a.read && !a.hidden && !a.duplicate)
      .sort(
        (a, b) =>
          b.interest - a.interest || b.publishedAt.localeCompare(a.publishedAt),
      )
      .slice(0, 4)
    // The model returns scores with two decimal places.
    return shares(unread, (a) => Math.round((a.interest || 0) * 100))
  }, [rows])
  function visit(e, index) {
    const token = saveMetroTrip({
      owner: user.id,
      embedded: true,
      fromFeed: true,
      key: 'feed',
      category: '전체',
      hot,
      ids: picks.map((a) => a.id),
      index,
    })
    e.currentTarget.href = stationHref(picks[index].id, token)
  }
  return (
    <section
      className="box interests"
      id="interests"
      aria-label="나의 뉴스 취향"
    >
      <InterestPopup {...{ user, rows, picks, visit, blocked }} />
      <div className="interest-grid">
        <div>
          <h3>
            선호 분야{' '}
            <select
              aria-label="선호도 기간"
              value={days}
              onChange={(e) => setDays(+e.target.value)}
            >
              <option value="0">전체</option>
              <option value="1">오늘</option>
              <option value="7">7일</option>
              <option value="30">30일</option>
            </select>
          </h3>
          {(error || !total) && (
            <p className="sub-text" role="status">
              {error ||
                (counts
                  ? '열람 기록이 없으면 25%씩 표시합니다.'
                  : '열람 기록 확인 중…')}
            </p>
          )}
          {categories.length > 0 && (
            <Donut {...{ items: categories, total, category, choose }} />
          )}
        </div>
        <div>
          <div className="pick-head">
            <h3>추천 기사</h3>
            <small>{rows[0]?.model}</small>
          </div>
          {picks.length > 0 && !(picks[0].interest > 0) && (
            <p className="sub-text">관심 기록이 없어 최신 기사를 표시합니다.</p>
          )}
          {picks.length ? (
            <div className="pick-list">
              {picks.map((a, i) => (
                <div className="pick-line" key={a.id}>
                  <a
                    className="pick-card"
                    style={{ '--cat': catColor(a.category) }}
                    title={
                      a.title + ' · ' + a.reason + ' · ' + a.interest + '점'
                    }
                    href={stationHref(a.id)}
                    onClick={(e) => visit(e, i)}
                  >
                    <span className="pick-cat">{a.category}</span>
                    <strong>{a.title}</strong>
                    <b className="pick-share">{a.tenths / 10}%</b>
                  </a>
                  <Hide article={a} refresh={refresh} />
                </div>
              ))}
            </div>
          ) : (
            <p className="sub-text">아직 읽지 않은 기사가 없습니다.</p>
          )}
        </div>
      </div>
      <details>
        <summary>점수는 어떻게 계산하나요?</summary>
        <p>
          선호 분야는 네 분야의 전체 기사 열람 횟수 중 각 분야가 차지하는
          비율입니다. 30분 이내의 동일 기사 재열람은 한 번만 집계합니다. 분야
          버튼은 목록만 필터링합니다. 추천 기사는 아직 읽지 않은 기사 중 관심
          점수가 가장 높은 4건입니다. 관심 점수는 관심 태그, 열람 시간과 횟수,
          북마크와 완독률을 반영합니다. 적합도는 100점 기준이며 클릭 확률과
          다릅니다. KNN은 내용과 태그, 분야가 가까운 열람·저장 기사 최대 5개를
          비교합니다.
        </p>
      </details>
    </section>
  )
}
