import BookmarkList from './BookmarkList'
import { useData } from '../news/hooks'
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import { metroTrip, saveMetroTrip, stationHref } from '../news/util'

import {
  CATS,
  LINES,
  MODES,
  startMode,
  makeData,
  buildRoutes,
  transfers,
} from './metroData'
import CategoryMap, { RouteIndex } from './CategoryMap'
import DepartureBoard from './DepartureBoard'
import StationCard from './StationCard'
import RunBar from './RunBar'
import { usePreparedSummaries } from './prepareSummaries'

import TagPicker from './TagPicker'

const articlePopup = new URLSearchParams(location.search).has('article')
const embedded = window !== window.top

const ICONS = {
  출근: (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 4v3M5.6 8.6l2 2M18.4 8.6l-2 2" />
    </svg>
  ),
  퇴근: (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
    </svg>
  ),
  북마크: (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M6 3h12v18l-6-4.5L6 21z" />
    </svg>
  ),
}

function SelectedTags({ tags }) {
  const row = useRef(null)
  const [count, setCount] = useState(tags.length)
  useLayoutEffect(() => {
    const container = row.current
    const [measure, ...chips] = container.querySelectorAll('[data-measure]')
    function fit() {
      const gap = parseFloat(getComputedStyle(container).columnGap)
      const width = container.getBoundingClientRect().width
      const widths = chips.map(
        (chip) => chip.getBoundingClientRect().width + gap,
      )
      let used = widths.reduce((sum, w) => sum + w, 0)
      let n = chips.length
      if (used - gap > width) {
        used += measure.getBoundingClientRect().width
        while (n && used > width) used -= widths[--n]
      }
      setCount(n)
    }
    fit()
    const observer = new ResizeObserver(fit)
    for (const el of [container, measure, ...chips]) observer.observe(el)
    return () => observer.disconnect()
  }, [tags])
  const hidden = tags.slice(count)
  return (
    <div className="selected-tags" ref={row} aria-label="선택한 태그">
      <div className="tag-measure" aria-hidden="true">
        <span data-measure className="tag-extra">
          {tags.length}개 더 선택됨
        </span>
        {tags.map((tag) => (
          <span data-measure className="tag-chip" key={tag}>
            #{tag}
          </span>
        ))}
      </div>
      {tags.slice(0, count).map((tag) => (
        <span className="tag-chip" key={tag}>
          #{tag}
        </span>
      ))}
      {hidden.length > 0 && (
        <span className="tag-extra" title={hidden.join(', ')}>
          {hidden.length}개 더 선택됨
        </span>
      )}
    </div>
  )
}

function lineName(name) {
  return name === 'hot' ? '핫이슈' : name + '선'
}

export default function MetroPage({
  user,
  rows,
  hot,
  category,
  tags,
  choices,
  scraps,
  bookmark,
  save,
  error,
}) {
  const [trip, restore] = useState(() =>
    metroTrip(location.hash.split('-')[1], user),
  )
  const [view, setView] = useState(() =>
    LINES.some((c) => c.name === trip?.mapView)
      ? trip.mapView
      : articlePopup && trip?.fromFeed
        ? trip.key === 'hot'
          ? 'hot'
          : trip.current?.category || ''
        : '',
  )
  const [mode, setMode] = useState(() =>
    Object.hasOwn(MODES, trip?.mode) ? trip.mode : startMode(),
  )
  const [boardIndex, setBoardIndex] = useState(trip?.boardIndex || 0)
  const [snapshot, freeze] = useState(null)
  const [picking, pick] = useState(false)
  const [notice, toast] = useState('')
  const pending = useRef(null)
  const { data: saved, error: saveError } = useData(
    user && mode === '북마크' ? '/api/me/scraps/articles' : null,
    0,
    undefined,
    scraps.length,
  )
  async function applyTags(list) {
    if (!(await save(list))) return false
    reset()
    clear()
    return true
  }
  const origin = useRef(trip?.origin || null)
  const [query, setQuery] = useState(trip?.searchWord || '')
  const live = useMemo(
    () => makeData(rows, tags, user, trip?.hot || hot, trip),
    [rows, tags, user, hot, trip],
  )
  const d = snapshot || live
  const routes = useMemo(() => {
    const pinned =
      trip?.fromFeed && trip.current && trip.key !== 'hot'
        ? { [trip.current.category]: [trip.current.id] }
        : trip?.routes
    return buildRoutes(d, mode, query, pinned)
  }, [d, mode, trip, query])
  const links = useMemo(() => transfers(d, routes), [d, routes])
  const summaries = usePreparedSummaries(routes, mode !== '북마크')
  const [card, setCard] = useState(() => {
    if (!trip) return null
    const selected = trip.ids[trip.index]
    const line = routes[trip.key] ? trip.key : d.find(selected)?.category
    const ids = routes[line]?.includes(selected)
      ? routes[line]
      : trip.ids.filter((id) => d.find(id))
    const index = ids.indexOf(trip.ids[trip.index])
    return index < 0
      ? null
      : { line, ids, index, shown: true, open: !articlePopup }
  })
  useEffect(() => {
    if (!pending.current) return
    const { name, index } = pending.current
    pending.current = null
    openCard(name, routes[name], index)
  }, [mode])
  // 지금 타고 있는 노선 (역을 골랐으면 그 노선, 아니면 고른 노선)
  const line = card
    ? routes[card.line]
      ? card.line
      : d.find(card.ids[card.index])?.category
    : view
  const board = d.hot.slice(0, 5).map((a, i) => ({
    tag:
      '핫이슈 ' +
      (i + 1) +
      '위' +
      (a.rising ? ' ↑' : a.delta < 0 ? ' ▼' : a.delta > 0 ? ' ▲' : ''),
    text: a.title,
    index: i,
  }))
  const rank = board.length ? boardIndex % board.length : 0
  useEffect(() => {
    if (card?.open || board.length < 2) return
    const timer = setTimeout(() => setBoardIndex((n) => n + 1), 7000)
    return () => clearTimeout(timer)
  }, [card, boardIndex, board.length])
  useEffect(() => {
    if (card && !snapshot) {
      freeze(live)
      const id = card.ids[card.index]
      const name = routes[card.line] ? card.line : d.find(id)?.category
      const index = routes[name]?.indexOf(id)
      if (index >= 0) origin.current = { name, index }
    }
  }, [card])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => toast(''), 2400)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function keys(event) {
      if (
        card?.open ||
        mode === '북마크' ||
        picking ||
        event.target.matches('input,select,textarea')
      )
        return
      if (event.key === 'ArrowRight') step(1)
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'Escape') clear()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })

  function reset() {
    restore(null)
    origin.current = null
  }
  // 역으로 가기: 열차가 움직인 뒤 open 이면 카드를 띄움
  function openCard(name, ids, index, open = true) {
    const id = ids[index]
    if (!d.find(id)) return
    freeze(d)
    setView(routes[name] ? name : d.find(id).category)
    const animate = routes[name]?.includes(id)
    setCard({ line: name, ids, index, shown: !animate, open })
  }
  // 이전역 · 다음역 (역을 고르기 전이면 마지막으로 읽은 다음 역부터)
  function step(dir) {
    if (!line || !routes[line]?.length) return
    const ids = card ? card.ids : routes[line]
    let index = card ? card.index + dir : 0
    if (!card)
      ids.forEach((id, i) => {
        if (d.isRead(id)) index = Math.min(i + 1, ids.length - 1)
      })
    if (index < 0 || index >= ids.length) return
    openCard(line, ids, index, false)
  }
  function onArrive(id) {
    if (!card || card.ids[card.index] !== id) return
    origin.current = { name: card.line, index: routes[card.line].indexOf(id) }
    setCard({ ...card, shown: true })
  }
  function closeCard() {
    if (card) setCard({ ...card, open: false })
  }
  // 노선 고르기 (목록 열기)
  function choose(name) {
    setCard(null)
    freeze(null)
    setView(name)
  }
  // 빈 곳이나 다른 버튼: 목록 · 선택 모두 닫기
  function clear() {
    setCard(null)
    freeze(null)
    setView('')
  }
  function changeMode(next) {
    reset()
    clear()
    setQuery('')
    setMode(next)
  }
  async function toggleSave(id) {
    const on = scraps.includes(id)
    if (await bookmark(id))
      toast(
        on
          ? '북마크를 해제했어요'
          : "북마크했어요 · 메인 피드의 '북마크'에서 다시 볼 수 있어요",
      )
  }
  function readSaved(id) {
    const host = embedded ? window.parent : window
    host.location.assign(stationHref(id))
  }
  function selectBoard(item) {
    if (mode === '북마크') setMode(startMode())
    setQuery('')
    openCard(
      'hot',
      d.hot.slice(0, 5).map((a) => a.id),
      item.index,
    )
  }
  function goArticle() {
    const { line: key, ids, index } = card
    const host = embedded ? window.parent : window
    if (
      articlePopup &&
      Number(new URL(host.location.href).searchParams.get('id')) === ids[index]
    ) {
      if (host.history.state?.articleMap) host.history.back()
      else host.location.hash = ''
      return
    }
    const token = saveMetroTrip({
      owner: user?.id ?? 'guest',
      embedded,
      key,
      ids,
      index,
      category,
      hot: d.hot,
      mode,
      boardIndex,
      searchWord: query,
      mapView: view,
      routes,
      origin: origin.current,
      current: d.find(ids[index]),
    })
    if (!articlePopup) host.history.replaceState(null, '', '#metro-' + token)
    host.location.assign(stationHref(ids[index], token))
  }
  const id = card?.ids[card.index]
  const options = []
  if (card)
    for (const { a, b, reason } of links) {
      const other =
        a.id === id && a.name === line
          ? b
          : b.id === id && b.name === line
            ? a
            : null
      if (other) options.push({ ...other, reason })
    }
  const theme = MODES[mode]
  return (
    <div
      id="protectedMain"
      className="metro-page metro-main"
      data-travel={card ? (card.shown ? 'arrived' : 'moving') : 'idle'}
      data-mode={mode}
      style={{
        '--mode': theme.color,
        '--mode-soft': theme.soft,
        '--mode-paint': theme.paint,
      }}
    >
      {card && !card.shown && (
        <div className="travel-lock" aria-hidden="true" />
      )}
      {error && !card && <p role="alert">{error}</p>}
      <div className="metro-toolbar">
        <div className="metro-mytags">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              if (!user) {
                toast('로그인 후 태그를 선택할 수 있어요')
                return
              }
              clear()
              pick(true)
            }}
          >
            태그 선택
          </button>
          {user && tags.length > 0 && <SelectedTags tags={tags} />}
        </div>
        {!embedded && (
          <a className="metro-dark-btn" id="metroHome" href="index.html">
            MEWS 홈
          </a>
        )}
        {mode !== '북마크' && (
          <input
            className="map-search"
            type="search"
            aria-label="기사 검색"
            placeholder="기사 검색"
            value={query}
            onChange={(e) => {
              reset()
              clear()
              setQuery(e.target.value)
            }}
          />
        )}
        <nav className="metro-modes" aria-label="열차 고르기">
          {Object.entries(MODES).map(([key, item]) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              style={{
                '--tab': item.color,
                '--tab-soft': item.soft,
                '--tab-paint': item.paint,
              }}
              onClick={() => changeMode(key)}
            >
              <span>{ICONS[key]}</span>
              {item.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="metro-stage">
        <DepartureBoard
          items={board}
          rank={rank}
          onSelect={selectBoard}
          paused={!!card?.open}
        />
        {mode === '북마크' ? (
          <div className="metro-mapbox bookmark-mapbox">
            {!user || saveError || !saved ? (
              <p className="bookmark-empty" role="status">
                {!user
                  ? '로그인 후 북마크를 확인할 수 있어요'
                  : saveError || '북마크 확인 중…'}
              </p>
            ) : (
              <BookmarkList
                d={d}
                articles={saved || []}
                scraps={scraps}
                routesFor={(m) => buildRoutes(d, m, '')}
                onGo={(m, name, index) => {
                  pending.current = { name, index }
                  changeMode(m)
                }}
                onRead={readSaved}
                onLater={toggleSave}
              />
            )}
          </div>
        ) : (
          <div className="metro-layout">
            <div className="metro-view">
              <RunBar
                line={line}
                ids={line ? card?.ids || routes[line] : []}
                index={card ? card.index : -1}
                d={d}
                onStep={step}
                onCurrent={() =>
                  card ? setCard({ ...card, open: true }) : step(1)
                }
              />
              <div
                className="metro-mapbox category-box"
                onClick={(e) => e.target === e.currentTarget && clear()}
              >
                {!Object.values(routes).some((list) => list.length) && (
                  <p className="empty-map">일치하는 기사가 없습니다.</p>
                )}
                <CategoryMap
                  routes={routes}
                  links={links}
                  d={d}
                  filter={view}
                  choose={choose}
                  card={card}
                  onOpen={openCard}
                  onArrive={onArrive}
                  onClear={clear}
                  origin={origin}
                />
                {card?.shown && card.open && (
                  <StationCard
                    key={id}
                    d={d}
                    card={{ ...card, line }}
                    saved={scraps.includes(id)}
                    summary={summaries[id]}
                    onGo={(step) =>
                      openCard(card.line, card.ids, card.index + step)
                    }
                    onClose={closeCard}
                    onOpen={goArticle}
                    onLater={toggleSave}
                    options={options}
                    onTransfer={(stop) =>
                      openCard(stop.name, routes[stop.name], stop.index)
                    }
                    error={error}
                  />
                )}
              </div>
            </div>
            {view && routes[view] && (
              <RouteIndex
                key={view + mode}
                name={view}
                ids={routes[view]}
                d={d}
                card={card}
                mode={mode}
                onOpen={openCard}
                onClose={clear}
              />
            )}
          </div>
        )}{' '}
        {mode !== '북마크' && (
          <footer className="route-legend" onClick={clear}>
            <span className="legend-head">
              <i>{ICONS[mode]}</i>
              <span>
                <small>{theme.en}</small>
                <b>{theme.train} 운행 중</b>
              </span>
            </span>
            <span className="legend-rules">
              <small>기사 기준</small>
              {theme.rules.map((rule, i) => (
                <span key={rule}>
                  {i > 0 && <i>›</i>}
                  <em>{rule}</em>
                </span>
              ))}
            </span>
            <span className="legend-keys">
              <span>
                <i className="key-mine" />꽉 찬 역 = 내 태그 기사
              </span>
              <span>
                <i className="key-other" />빈 역 = 그 밖의 기사
              </span>
              <span>
                <i className="key-read">✓</i>읽음
              </span>
              <span>
                <i className="key-transfer" />
                같은 주제 환승
              </span>
            </span>
          </footer>
        )}
      </div>
      {picking && (
        <TagPicker
          tags={tags}
          choices={choices}
          save={applyTags}
          error={error}
          close={() => pick(false)}
        />
      )}
      {notice && (
        <p className="metro-toast" role="status">
          {notice}
        </p>
      )}
    </div>
  )
}
