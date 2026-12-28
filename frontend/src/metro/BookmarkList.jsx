import { useState } from 'react'
import { catColor } from '../news/util'
import { CATS, MODES, timeAgo } from './metroData'
import { RIBBON } from './StationCard'

// 북마크 탭: 노선도 대신 세로 목록 (15분마다 새 기사가 들어와 노선에서 밀려나도 여기 남음)
export default function BookmarkList({
  d,
  articles,
  scraps,
  routesFor,
  onGo,
  onRead,
  onLater,
}) {
  const [q, search] = useState(''),
    [sort, order] = useState('date')
  const [only, pick] = useState('전체')
  const list = scraps
    .map((id) => d.find(id) || articles.find((a) => a.id === id))
    .filter(Boolean)
    .sort(
      (a, b) =>
        (sort === 'views' ? b.views - a.views : 0) ||
        b.publishedAt.localeCompare(a.publishedAt) ||
        b.id - a.id,
    )
  const routes = { 출근: routesFor('출근'), 퇴근: routesFor('퇴근') }
  // 이 기사가 지금 어느 노선 몇 번 역에 있는지
  function whereNow(id) {
    for (const mode of ['출근', '퇴근'])
      for (const { name } of CATS) {
        const index = routes[mode][name].indexOf(id)
        if (index >= 0) return { mode, name, index }
      }
    return null
  }
  const shown = list.filter(
    (a) =>
      (only === '전체' || a.category === only) &&
      [a.title, a.source, ...a.tags]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <section className="bookmark-box" aria-label="북마크 목록">
      <header>
        <span className="bookmark-icon">{RIBBON}</span>
        <div>
          <h2>북마크 {list.length}개</h2>
          <small>노선에서 밀려나도 여기 남아요</small>
        </div>
        <nav aria-label="분야">
          {['전체', ...CATS.map((c) => c.name)].map((name) => (
            <button
              key={name}
              aria-pressed={only === name}
              style={{ '--cat': name === '전체' ? '#1b2430' : catColor(name) }}
              onClick={() => pick(name)}
            >
              {name}{' '}
              {name === '전체'
                ? list.length
                : list.filter((a) => a.category === name).length}
            </button>
          ))}
        </nav>
      </header>
      <div className="bookmark-filter">
        <input
          type="search"
          className="map-search"
          aria-label="북마크 검색"
          placeholder="북마크 검색"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="북마크 정렬"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="date">최신순</option>
          <option value="views">조회수순</option>
        </select>
      </div>
      <div className="bookmark-list">
        {!shown.length && (
          <div className="bookmark-empty">
            {RIBBON}
            <b>아직 북마크한 기사가 없어요</b>
            <span>
              출근길·퇴근길 노선에서 역을 누르고 <em>북마크</em>를 눌러 보세요
            </span>
          </div>
        )}
        {shown.map((a, i) => {
          const where = whereNow(a.id)
          const read = d.isRead(a.id)
          return (
            <div
              key={a.id}
              className={'bookmark-item' + (read ? ' read' : '')}
              style={{ '--cat': catColor(a.category), '--i': i }}
            >
              <i aria-hidden="true" />
              <div>
                <b>
                  {read ? '✓ ' : ''}
                  {a.title}
                </b>
                <small>
                  <em>{a.category}</em> · {a.source} · {timeAgo(a.publishedAt)}{' '}
                  ·{' '}
                  {where ? (
                    <button
                      onClick={() => onGo(where.mode, where.name, where.index)}
                    >
                      지금 {MODES[where.mode].label} {where.name}선{' '}
                      {where.index + 1}번역 →
                    </button>
                  ) : (
                    <span className="gone">노선에서 내려감</span>
                  )}
                </small>
              </div>
              <button className="bookmark-read" onClick={() => onRead(a.id)}>
                {read ? '다시 보기' : '기사 보기'}
              </button>
              <button
                className="bookmark-off"
                aria-label="북마크 해제"
                title="북마크 해제"
                onClick={() => onLater(a.id)}
              >
                {RIBBON}
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
