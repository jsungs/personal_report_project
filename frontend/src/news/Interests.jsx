import InterestPopup from './InterestPopup'
import { useData } from './hooks'
import { useMemo } from 'react'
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
function Bar({ title, score, category }) {
  return (
    <span className="preference-bar" style={{ '--cat': catColor(category) }}>
      <span>{title}</span>
      <b>{score}%</b>
      <span className="preference-track">
        <i style={{ width: score + '%' }} />
      </span>
    </span>
  )
}
export default function Interests({
  user,
  rows,
  tags,
  category,
  choose,
  hot,
  rev,
  blocked,
}) {
  const { data: counts, error } = useData(
    '/api/me/reading-distribution',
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
      ).sort((a, b) => b.tenths - a.tenths)
    : []
  const picks = useMemo(() => {
    const unread = rows
      .filter((a) => !a.read)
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
    <section className="box interests" id="interests">
      <InterestPopup {...{ user, rows, picks, visit, blocked }} />
      <div className="extra-head">
        <h2>나의 뉴스 취향</h2>
        <small>{rows[0]?.model}</small>
      </div>
      <p className="sub-text">
        {tags.length
          ? tags.map((t) => '#' + t).join('  ')
          : '관심 태그를 고르거나 기사를 읽으면 추천에 반영됩니다.'}
      </p>
      <div className="interest-grid">
        <div>
          <h3>선호 분야</h3>
          <p className="sub-text" role="status">
            {error ||
              (!counts
                ? '열람 기록 확인 중…'
                : total
                  ? '기사 열람 ' + total.toLocaleString() + '회 기준'
                  : '첫 열람 전에는 25%씩 표시합니다.')}
          </p>
          {categories.map((c) => (
            <button
              key={c.name}
              aria-pressed={category === c.name}
              onClick={() => choose(category === c.name ? '전체' : c.name)}
            >
              <Bar title={c.name} score={c.tenths / 10} category={c.name} />
            </button>
          ))}
        </div>
        <div>
          <h3>추천 기사</h3>
          {picks.length > 0 && (
            <p className="sub-text">
              {picks[0].interest > 0
                ? '추천 기사 ' + picks.length + '건의 관심 점수 비율'
                : '관심 기록이 없어 최신 기사를 균등하게 표시합니다.'}
            </p>
          )}
          {picks.length ? (
            picks.map((a, i) => (
              <a
                key={a.id}
                title={a.title}
                href={stationHref(a.id)}
                onClick={(e) => visit(e, i)}
              >
                <Bar
                  title={a.title}
                  score={a.tenths / 10}
                  category={a.category}
                />
              </a>
            ))
          ) : (
            <p className="sub-text">아직 읽지 않은 기사가 없습니다.</p>
          )}
        </div>
      </div>
      <details>
        <summary>점수는 어떻게 계산하나요?</summary>
        <p>
          선호 분야는 네 분야의 전체 기사 열람 횟수 중 각 분야가 차지하는
          비율입니다. 같은 기사를 다시 열면 한 번 더 집계합니다. 분야 버튼은
          목록만 필터링합니다. 추천 기사 비율은 미열람 기사 상위 4건의 관심 점수
          합을 100%로 계산합니다. 관심 점수는 관심 태그, 열람 시간과 횟수,
          북마크를 반영합니다. KNN은 내용과 태그, 분야가 가까운 열람·저장 기사
          최대 5개를 비교합니다.
        </p>
      </details>
    </section>
  )
}
