import { Report, Resume, Hide } from './Insights'
import Interests from './Interests'
import { useEffect, useState, useRef } from 'react'
import { api, useData } from './hooks'
import {
  catColor,
  mixCategories,
  saveMetroTrip,
  stationHref,
  exposed,
  recordRecommendations,
} from './util'
import { Ad } from './Panels'
export function Tags({ tags }) {
  return tags?.map((t) => (
    <span key={t} className="badge-tag">
      #{t}
    </span>
  ))
}
export function SymbolRoute() {
  return (
    <>
      <span className="route-symbol" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <strong>뉴스 노선도</strong>
    </>
  )
}
// required면 마지막 남은 태그는 해제할 수 없다
export function Picker({ choices, tags, change, busy, required }) {
  return choices.map(({ name }) => {
    const on = tags.includes(name)
    return (
      <button
        key={name}
        className={'keyword-btn ' + (on ? 'selected' : '')}
        aria-pressed={on}
        disabled={
          busy || (on ? required && tags.length === 1 : tags.length >= 5)
        }
        onClick={() =>
          change(on ? tags.filter((t) => t !== name) : [...tags, name])
        }
      >
        {name}
      </button>
    )
  })
}
function Modal({ id, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog id={id} ref={ref} onCancel={close}>
      {children}
    </dialog>
  )
}
export function MetroDialog({ category, hash, close }) {
  return (
    <Modal id="metroDialog" close={close}>
      <div className="extra-head">
        <h2>MEWS 뉴스 노선도</h2>
        <button className="btn-gray" id="metroClose" onClick={close}>
          닫기 ×
        </button>
      </div>
      <iframe
        title="뉴스 노선도 탐색"
        id="metroFrame"
        src={
          'metro.html?category=' +
          encodeURIComponent(category) +
          (location.pathname.endsWith('detail.html') ? '&article=1' : '') +
          hash
        }
      />
    </Modal>
  )
}
// 관심 태그가 없는 회원에게 뜨는 창. 1개 이상 저장해야 뉴스 화면이 열린다
export function TagGate({ choices, save, error }) {
  const ref = useRef()
  const [draft, edit] = useState([]),
    [busy, set] = useState(false)
  useEffect(() => {
    ref.current.showModal()
    if (location.search.includes('welcome'))
      history.replaceState(null, '', location.pathname + location.hash)
  }, [])
  async function apply() {
    set(true)
    if (!(await save(draft))) set(false)
  }
  return (
    <dialog
      id="welcome"
      closedby="none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.preventDefault()
      }}
      ref={ref}
      aria-labelledby="welcomeTitle"
      onCancel={(e) => e.preventDefault()}
      onClose={() => ref.current?.showModal()}
    >
      <h2 id="welcomeTitle">어떤 뉴스에 관심이 있나요?</h2>
      <p>
        관심 태그를 1개 이상 골라야 시작할 수 있어요. 최대 5개까지 고르고,
        나중에 바꿀 수 있습니다.
      </p>
      <div className="keyword-box" id="welcomeTags">
        <Picker choices={choices} tags={draft} change={edit} busy={busy} />
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="welcome-actions">
        <button
          className="btn-gray"
          id="gateLogout"
          disabled={busy}
          onClick={async () => {
            await api('/api/logout', { method: 'POST' })
            location.replace('/')
          }}
        >
          로그아웃
        </button>
        <button
          className="btn-blue"
          id="applyTags"
          disabled={!draft.length || busy}
          onClick={apply}
        >
          맞춤 뉴스 보기 · {draft.length}/5
        </button>
      </div>
    </dialog>
  )
}
export function Member({
  user,
  tags,
  choices,
  rows,
  scraps,
  save,
  navigate,
  feed,
}) {
  const [open, toggle] = useState(false),
    [busy, set] = useState(false)
  async function change(next) {
    set(true)
    if (await save(next)) navigate('recommended')
    set(false)
  }
  return (
    <>
      <section className="box" id="memberCard">
        <div className="profile-top">
          <div className="profile-avatar">{user.username[0]}</div>
          <div className="profile-info">
            <p className="profile-name">{user.username} ✓</p>
            <ul className="profile-stats">
              {[rows, scraps, tags].map((v, i) => (
                <li key={i}>
                  <strong id={['statArticles', 'statScraps', 'statTags'][i]}>
                    {v.length}
                  </strong>
                  <span>{['기사', '북마크', '관심 태그'][i]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="profile-actions">
          <button
            className="profile-btn primary"
            id="profileTagBtn"
            onClick={() => toggle(true)}
          >
            관심 태그 설정
          </button>
          <button
            className="profile-btn"
            onClick={async () => {
              const [pick] = await api('/api/news/recommended')
              if (pick) location.href = stationHref(pick.id)
            }}
          >
            맞춤 기사 한 편
          </button>
          <button
            className="profile-btn"
            aria-pressed={feed === 'scraps'}
            onClick={() => navigate(feed === 'scraps' ? 'all' : 'scraps')}
          >
            북마크
          </button>
        </div>
      </section>
      <section id="tagPanel" className="box extra-panel">
        <div className="extra-head">
          <h2>관심 태그 {tags.length}/5</h2>
          <button
            className="btn-gray"
            id="tagToggle"
            onClick={() => toggle(!open)}
          >
            태그 선택
          </button>
        </div>
        <div id="myTagBox" className="keyword-box">
          <Tags tags={tags} />
        </div>
        {open && (
          <div id="tagPicker">
            <p className="sub-text">
              1~5개 · 선택하면 자동 저장됩니다. 마지막 태그를 바꾸려면 새 태그를
              먼저 고르세요.
            </p>
            <div className="keyword-box" id="tagBox">
              <Picker {...{ choices, tags, busy, change }} required />
            </div>
            <div className="extra-actions">
              <button className="btn-blue" onClick={() => toggle(false)}>
                완료
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  )
}
export function Profile({ user, tags, scraps, navigate, rev, refresh }) {
  const { data: activity } = useData('/api/me/activity', 0, undefined, rev)
  const { data: s } = useData('/api/me/recommendation-stats', 0, undefined, rev)
  const [msg, say] = useState('')
  async function submit(e) {
    e.preventDefault()
    const remove = e.nativeEvent.submitter.id === 'withdraw',
      body = Object.fromEntries(new FormData(e.target))
    if (
      remove &&
      !confirm('계정과 북마크, 관심 태그 및 종목을 영구 삭제할까요?')
    )
      return
    try {
      await api('/api/me', {
        method: remove ? 'DELETE' : 'PUT',
        body: remove ? { current_password: body.current_password } : body,
      })
      if (remove) location.replace('/')
      else location.reload()
    } catch (e) {
      say(e.message)
    }
  }
  return (
    <section id="profile">
      <div className="extra-head">
        <h1>마이페이지</h1>
        <button
          className="btn-gray"
          id="closeProfile"
          onClick={() => navigate('all')}
        >
          뉴스로 돌아가기
        </button>
      </div>
      <div className="box profile-summary">
        <h2 id="profileName">{user.username}님</h2>
        <p id="profileDetails">
          회원 번호 {user.id} · 북마크 {scraps.length}건
        </p>
        {!!user.is_admin && (
          <a id="profileAdmin" href="/?page=admin">
            관리자 모드 →
          </a>
        )}
        <h3>내 관심 태그</h3>
        <Tags tags={tags} />
      </div>
      <Report {...{ user, rev, refresh }} />
      <section className="box model-summary">
        <h2>내 추천 분석</h2>
        {s && (
          <>
            <p id="modelStats">
              최근 30일 · 추천 노출 {s.impressions}건 · 클릭 {s.clicks}건 ·
              클릭률{' '}
              {s.impressions
                ? ((100 * s.clicks) / s.impressions).toFixed(1) + '%'
                : '집계 전'}
            </p>
            <details>
              <summary>추천 모델과 항목별 최대 점수</summary>
              <strong id="modelName">{s.model}</strong>
              <p id="modelWeights">
                체류 {s.weights.dwell}점 · 완독 {s.weights.completion}점 ·
                북마크 {s.weights.saves}점 · 태그 {s.weights.explicit}점 · KNN{' '}
                {s.weights.neighbors}점 · 분야 {s.weights.category}점
              </p>
              <p>
                읽은 시간과 재열람, 북마크를 반영합니다. 추천순에서 절반 이상
                보이거나 클릭한 기사만 페이지당 한 번 집계합니다.
              </p>
            </details>
          </>
        )}
      </section>
      <div className="profile-activity">
        {['reads', 'scraps'].map((k, i) => (
          <section className="box" key={k}>
            <h2>{i ? '북마크한' : '최근 읽은'} 기사</h2>
            <ul id={i ? 'recentScraps' : 'recentReads'}>
              {activity?.[k].map((a) => (
                <li key={a.id}>
                  <a
                    style={{ '--cat': catColor(a.category) }}
                    href={stationHref(a.id)}
                  >
                    <small>
                      {a.category} · {a.source}
                    </small>
                    {a.title}
                  </a>
                </li>
              ))}
              {!activity?.[k].length && <li>아직 기록이 없습니다.</li>}
            </ul>
          </section>
        ))}
      </div>
      <form className="box" id="profileForm" onSubmit={submit}>
        <h2>회원정보 수정</h2>
        <label>
          아이디
          <input
            name="username"
            defaultValue={user.username}
            required
            maxLength={50}
          />
        </label>
        <label>
          현재 비밀번호
          <input name="current_password" type="password" required />
        </label>
        <label>
          새 비밀번호 (변경 시에만 입력)
          <input type="password" minLength={8} name="new_password" />
        </label>
        <p role="status">{msg}</p>
        <div>
          <button className="btn-blue">변경 저장</button>
          {!user.is_admin && (
            <button className="btn-gray" id="withdraw">
              회원 탈퇴
            </button>
          )}
        </div>
      </form>
    </section>
  )
}
function Crawl({ ad, refresh }) {
  const { data } = useData('/api/crawl/status', 5000)
  const [skip, set] = useState(sessionStorage.getItem('crawlAdSkipped') === '1')
  const running = useRef(false)
  useEffect(() => {
    if (!data) return
    if (!data.running) {
      if (running.current) refresh()
      set(false)
      sessionStorage.removeItem('crawlAdSkipped')
    }
    running.current = data.running
  }, [data])
  return (
    data?.running &&
    !skip && (
      <section id="crawlAd" className="box extra-ad">
        <div id="crawlAdContent">
          <Ad ad={ad} />
        </div>
        <h2>새 기사를 모으고 있어요</h2>
        <button className="btn-gray" onClick={() => set(true)}>
          기다리지 않고 기사 보기
        </button>
      </section>
    )
  )
}
// Keep the old items mounted during fade-out, without delaying a filter change.
function useNewsTransition(items, context, ref) {
  const signature = items.map(a => [a.id, a.title]).flat().join('|')
  const [shown, setShown] = useState({items, context, signature})
  const changed = shown.context === context && shown.signature !== signature &&
    shown.items.length > 0 && items.length > 0
  useEffect(() => {
    const node = ref.current
    const next = {items, context, signature}
    if (!changed || !node?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(next)
      return
    }
    const fade = node.animate([{opacity:1}, {opacity:0}], {duration:150, fill:'forwards'})
    fade.onfinish = () => setShown(next)
    return () => {
      fade.cancel()
      if (node.isConnected) node.animate([{opacity:0}, {opacity:1}], {duration:240})
    }
  }, [context, signature, changed])
  return changed ? shown.items : items
}

export function Feed({
  user,
  rows,
  hot,
  category,
  choose,
  tags,
  feed,

  rev,
  hash,
  ad,
  refresh,
}) {
  const [sort, order] = useState(user ? 'match' : 'mix'),
    [board, view] = useState(false),
    [q, search] = useState(''),
    [page, go] = useState(1)
  const archive = Boolean(q && feed !== 'scraps')
  const recommended = !archive && feed === 'recommended',
    track = recommended && sort === 'match'
  const params = new URLSearchParams({
    sort,
    category: category === '전체' ? '' : category,
    board,
    q,
  })
  const { data: remote, error } = useData(
    archive
      ? '/api/news/search?' + params + '&page=' + page
      : recommended
        ? '/api/news/recommended?' + params
        : feed === 'scraps'
          ? '/api/me/scraps/articles'
          : null,
    60000,
    undefined,
    rev,
  )
  let list = archive
    ? remote?.items || []
    : recommended
      ? remote || []
      : (feed === 'scraps' ? remote || [] : rows).filter(
          (a) =>
            (category === '전체' ||
              (a.category === category &&
                (!user ||
                  feed === 'scraps' ||
                  a.tags.some((t) => tags.includes(t))))) &&
            [a.title, a.source, ...a.tags]
              .join(' ')
              .toLowerCase()
              .includes(q.toLowerCase()),
        )
  if (!recommended && !archive) {
    list.sort(
      (a, b) =>
        (sort === 'match'
          ? b.score - a.score
          : sort === 'views'
            ? b.views - a.views
            : 0) ||
        b.publishedAt.localeCompare(a.publishedAt) ||
        b.id - a.id,
    )
    if (
      feed === 'all' &&
      category === '전체' &&
      !q &&
      ['match', 'mix'].includes(sort)
    )
      list = mixCategories(list)
  }
  const ref = useRef(), hotRef = useRef()
  const visibleHot = useNewsTransition(hot.slice(0, 4), 'hot', hotRef)
  list = useNewsTransition(list, JSON.stringify([feed, category, sort, q, page, board]), ref)
  const total = archive ? remote?.total || 0 : list.length
  const last = Math.max(1, Math.ceil(total / 9)),
    current = Math.min(page, last),
    offset = archive ? 0 : (current - 1) * 9
  function turn(n) {
    go(n)
    ref.current.closest('.feed-block').scrollIntoView({
      block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    })
  }
  const modal = hash.startsWith('#metro')
  useEffect(() => {
    if (!track || modal) return
    const observer = new IntersectionObserver(
      (entries) => {
        const items = []
        for (const entry of entries) {
          const { id, position } = entry.target.dataset
          if (
            entry.intersectionRatio >= 0.5 &&
            !document.hidden &&
            !document.querySelector('dialog[open]') &&
            !exposed.has(id)
          ) {
            exposed.add(id)
            items.push({ id, position })
          }
        }
        if (items.length) recordRecommendations(items)
      },
      { threshold: 0.5 },
    )
    ref.current
      .querySelectorAll('a[data-id]')
      .forEach((a) => observer.observe(a))
    return () => observer.disconnect()
  }, [track, modal, remote, current, board, list.slice(offset, offset+9).map(a => a.id).join()])
  function link(a, index, isHot = false) {
    const key = isHot
      ? 'hot'
      : q
        ? 'search'
        : feed === 'scraps'
          ? 'scraps'
          : category === '전체'
            ? 'feed'
            : category
    function start(e) {
      if (e.type === 'auxclick' && e.button !== 1) return
      const token = saveMetroTrip({
        owner: user?.id ?? 'guest',
        embedded: true,
        fromFeed: true,
        key,
        ids: (isHot ? hot : list).map((r) => r.id),
        index,
        category,
        hot,
        searchWord: q,
      })
      e.currentTarget.href = stationHref(a.id, token)
      if (track && !isHot)
        recordRecommendations([
          { id: a.id, position: index + 1, clicked: true },
        ])
    }
    return {
      href: stationHref(a.id),
      'data-id': a.id,
      'data-position': index + 1,
      onClick: start,
      onAuxClick: start,
    }
  }
  function tile(a, i) {
    const style = { '--cat': catColor(a.category) }
    const title = (
      <>
        {a.read && <small className="read-label">읽음 · </small>}
        {a.title}
        {recommended && a.reason && (
          <span className="recommend-reason">
            {a.reason} · 적합도 {Math.round(a.interest)}점
          </span>
        )}
      </>
    )
    return board ? (
      <tr key={a.id} style={style}>
        <td>{a.id}</td>
        <td>{a.category}</td>
        <td>
          <a {...link(a, i + offset)}>{title}</a>
          {recommended && <Hide article={a} refresh={refresh} />}
          <div className="tag-line">
            <Tags tags={a.tags} />
          </div>
        </td>
        <td>{a.source}</td>
        <td>{a.views}</td>
        <td>{a.publishedAt}</td>
      </tr>
    ) : (
      <article key={a.id} className="feed-tile" style={style}>
        <a className="feed-link" {...link(a, i + offset)}>
          <span className="feed-title">{title}</span>
          <span className="tile-category">{a.category}</span>
          <span className="feed-meta">
            {a.source} · 조회 {a.views}
          </span>
          <span className="feed-tags">
            <Tags tags={a.tags} />
          </span>
        </a>
        <div className="feed-icons">
          {recommended ? (
            <Hide article={a} refresh={refresh} />
          ) : (
            !!a.personal && <span className="feed-star">★</span>
          )}
        </div>
      </article>
    )
  }
  const tiles = list.slice(offset, offset + 9).map(tile)
  function close() {
    location.hash = ''
  }
  return (
    <div className="main-feed" id="newsFeed">
      <section id="commuteBox" className="box suggest">
        <div className="suggest-head">
          <h2>핫이슈</h2>
          <span className="sub-text">전체 기사 · 최근 24시간 반응</span>
        </div>
        <ul ref={hotRef} id="commuteList" className="suggest-list">
          {visibleHot.map((a, i) => (
            <li
              key={a.id}
              className="suggest-card"
              style={{ '--cat': catColor(a.category) }}
            >
              <span className="suggest-ring">
                <span className="suggest-avatar">{a.source?.[0]}</span>
              </span>
              <small className="trend-change">
                {i + 1}위 ·{' '}
                {a.delta == null
                  ? '신규'
                  : a.delta === 0
                    ? '―'
                    : (a.delta > 0 ? '▲' : '▼') + Math.abs(a.delta)}{' '}
                {a.rising && '급상승'}
              </small>
              <p className="suggest-title">{a.title}</p>
              <div className="headline-tags">
                <Tags tags={a.tags} />
              </div>
              <p className="suggest-src">
                {a.source} · 조회 {a.views}
              </p>
              <a
                {...link(a, i, true)}
                className="suggest-btn"
                aria-label={a.title}
              >
                보기
              </a>
            </li>
          ))}
        </ul>
      </section>
      <Crawl {...{ ad, refresh }} />
      <button id="metroOpen" onClick={() => (location.hash = 'metro')}>
        <SymbolRoute />
        <span id="routeLabel">
          {category} · {user ? '내 맞춤 기사' : '최신 뉴스'}
        </span>
        <span>→</span>
      </button>
      {modal && <MetroDialog {...{ category, hash, close }} />}
      <section id="profileBox" className="box profile">
        <div id="edition">
          <h1>오늘의 뉴스</h1>
          <time>
            {new Date().toLocaleDateString('ko-KR', { dateStyle: 'full' })}
          </time>
        </div>
        <div className="story-row">
          {['전체', '정치', '사회', '경제', '문화'].map((c) => (
            <button
              key={c}
              className={'story-btn ' + (category === c ? 'active' : '')}
              aria-pressed={category === c}
              onClick={() => {
                choose(c)
                go(1)
              }}
            >
              <span className="story-circle" style={{ '--cat': catColor(c) }}>
                {c[0]}
              </span>
              {c}
            </button>
          ))}
        </div>
      </section>
      {user && (
        <>
          <Resume rev={rev} />
          <Interests
            blocked={modal}
            {...{ user, rows, tags, category, hot, rev, refresh }}
            choose={(c) => {
              choose(c)
              go(1)
            }}
          />
        </>
      )}
      <section className="box feed-block">
        <a className="rail-link" href="#newsSidebar">
          날씨 · 운세 · 주식 · 환율 보기 ↓
        </a>
        <section className="filter-row">
          <div className="sort-row">
            <select
              id="sortMode"
              aria-label="정렬"
              value={sort}
              onChange={(e) => {
                order(e.target.value)
                go(1)
              }}
            >
              <option value={user ? 'match' : 'mix'}>
                {archive
                  ? user
                    ? '제목 우선'
                    : '최신순'
                  : user
                    ? '맞춤 추천순'
                    : '분야별 혼합'}
              </option>
              <option value="date">최신순</option>
              <option value="views">조회수순</option>
            </select>
            <button
              className="btn-gray"
              id="viewToggle"
              onClick={() => view(!board)}
            >
              {board ? '카드형' : '게시판형'}
            </button>
          </div>
          <form
            className="search-row"
            onSubmit={(e) => {
              e.preventDefault()
              search(e.target.elements.keyword.value.trim())
              go(1)
            }}
            onReset={() => {
              search('')
              go(1)
            }}
          >
            <input
              name="keyword"
              id="searchInput"
              maxLength={100}
              placeholder={feed === 'scraps' ? '북마크 검색' : '전체 기사 검색'}
            />
            <button className="btn-blue" id="searchBtn">
              검색
            </button>
            <button className="btn-gray" type="reset" id="searchResetBtn">
              초기화
            </button>
          </form>
        </section>
        <div className="feed-heading">
          <h2 id="feedHeading">
            {archive
              ? '전체 기사 검색 결과'
              : recommended
                ? '맞춤 추천'
                : feed === 'scraps'
                  ? '북마크'
                  : '전체 뉴스'}
          </h2>
          <div className="feed-pager">
            <span id="feedCount">{total}건</span>
            <button aria-label="이전 페이지" disabled={current === 1} onClick={() => turn(current - 1)}>←</button>
            <span aria-live="polite">{current} / {last}</span>
            <button aria-label="다음 페이지" disabled={current === last} onClick={() => turn(current + 1)}>→</button>
          </div>
        </div>
        <section
          ref={ref}
          id="newsList"
          className={'news-list ' + (!board && tiles.length ? 'feed-grid' : '')}
        >
          {!tiles.length ? (
            <div className="empty-box">
              {error ||
                (user && !tags.length && category !== '전체'
                  ? '분야별 기사를 보려면 관심 태그를 선택하세요.'
                  : '조건에 맞는 기사가 없습니다.')}
            </div>
          ) : board ? (
            <div className="table-scroll">
              <table className="news-table">
                <thead>
                  <tr>
                    {['번호', '분류', '제목', '언론사', '조회', '작성일'].map(
                      (t) => (
                        <th key={t}>{t}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>{tiles}</tbody>
              </table>
            </div>
          ) : (
            tiles
          )}
        </section>
        <nav id="pageBox" className="page-box" aria-label="기사 페이지">
          <button disabled={current === 1} onClick={() => turn(current - 1)}>← 이전</button>
          {Array.from({length:Math.min(last,3)}, (_,i) =>
            Math.max(1, Math.min(last - 2, current - 1)) + i
          ).map(n => (
            <button key={n} aria-label={n + '페이지'} aria-current={n === current ? 'page' : undefined}
              onClick={() => turn(n)}>{n}</button>
          ))}
          <button disabled={current === last} onClick={() => turn(current + 1)}>다음 →</button>
        </nav>
      </section>
    </div>
  )
}
