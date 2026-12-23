import { useEffect, useMemo, useRef, useState } from 'react'
import { metroTrip, saveMetroTrip, stationHref } from '../news/util'
import { LINES, MODES, makeData, buildRoutes, transfers } from './metroData'
import CategoryMap from './CategoryMap'
import DepartureBoard from './DepartureBoard'
import StationCard from './StationCard'

const embedded = window !== window.top

export default function MetroPage({
  user,
  rows,
  hot,
  category,
  tags,
  scraps,
  bookmark,
  error,
}) {
  const [trip, restore] = useState(() =>
    metroTrip(location.hash.split('-')[1], user),
  )
  const [view, setView] = useState(() =>
    LINES.some((c) => c.name === trip?.mapView) ? trip.mapView : '',
  )
  const [mode, setMode] = useState(() =>
    Object.hasOwn(MODES, trip?.mode) ? trip.mode : '기본',
  )
  const [query, setQuery] = useState(trip?.searchWord || '')
  const [boardIndex, setBoardIndex] = useState(trip?.boardIndex || 0)
  const [snapshot, freeze] = useState(null)
  const origin = useRef(trip?.origin || null)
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
  }, [d, mode, query, trip])
  const links = useMemo(() => transfers(d, routes), [d, routes])
  const [card, setCard] = useState(() => {
    if (!trip) return null
    const ids = trip.ids.filter((id) => d.find(id))
    const index = ids.indexOf(trip.ids[trip.index])
    return index < 0 ? null : { line: trip.key, ids, index, shown: true }
  })
  const board = d.hot.slice(0, 5)
  const rank = board.length ? boardIndex % board.length : 0
  useEffect(() => {
    if (card || board.length < 2) return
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
    if (!card || card.shown) return
    function cancel(event) {
      if (event.key === 'Escape') closeCard()
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [card])

  function reset() {
    restore(null)
    origin.current = null
  }
  function openCard(line, ids, index) {
    const id = ids[index]
    if (!d.find(id)) return
    freeze(d)
    if (view && view !== line) setView('')
    const animate = routes[line]?.includes(id)
    setCard({ line, ids, index, shown: !animate })
  }
  function selectHot() {
    if (!board.length) return
    setQuery('')
    if (view && view !== 'hot') setView('')
    freeze(d)
    setCard({
      line: 'hot',
      ids: board.map((a) => a.id),
      index: rank,
      shown: false,
    })
  }
  function onArrive(id) {
    if (!card || card.ids[card.index] !== id) return
    origin.current = { name: card.line, index: routes[card.line].indexOf(id) }
    setCard({ ...card, shown: true })
  }
  function closeCard() {
    setCard(null)
    freeze(null)
  }
  function goArticle() {
    const { line: key, ids, index } = card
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
    const host = embedded ? window.parent : window
    host.history.replaceState(null, '', '#metro-' + token)
    host.location.assign(stationHref(ids[index], token))
  }
  const id = card?.ids[card.index]
  const sourceLine = routes[card?.line] ? card.line : d.find(id)?.category
  const options = []
  if (card)
    for (const { a, b, reason } of links) {
      const other =
        a.id === id && a.name === sourceLine
          ? b
          : b.id === id && b.name === sourceLine
            ? a
            : null
      if (other && !options.some((item) => item.id === other.id))
        options.push({ ...other, reason })
    }
  return (
    <div
      id="protectedMain"
      className="metro-page metro-main"
      data-travel={card ? (card.shown ? 'arrived' : 'moving') : 'idle'}
    >
      {card && !card.shown && (
        <div className="travel-lock" aria-hidden="true" />
      )}
      {error && !card && <p role="alert">{error}</p>}
      <div className="metro-toolbar" inert={card ? '' : undefined}>
        {!embedded && (
          <a className="metro-dark-btn" id="metroHome" href="index.html">
            MEWS 홈
          </a>
        )}
        <label className="metro-search">
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            aria-label="기사 검색"
            placeholder="기사 검색"
            value={query}
            onChange={(e) => {
              reset()
              setQuery(e.target.value)
              setView('')
            }}
          />
        </label>
        <label className="mode-select">
          <select
            aria-label="추천 모드"
            value={mode}
            onChange={(e) => {
              reset()
              setMode(e.target.value)
              setView('')
              setQuery('')
            }}
          >
            {Object.entries(MODES).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="metro-stage">
        <DepartureBoard
          article={board[rank]}
          rank={rank}
          count={board.length}
          onSelect={selectHot}
          paused={!!card}
        />
        <div
          className="metro-mapbox category-box"
          inert={card ? '' : undefined}
        >
          <CategoryMap
            routes={routes}
            links={links}
            d={d}
            filter={view}
            choose={setView}
            onOpen={openCard}
            card={card}
            onArrive={onArrive}
            origin={origin}
          />
        </div>
        {card?.shown && (
          <StationCard
            key={id}
            d={d}
            card={card}
            saved={scraps.includes(id)}
            onGo={(step) => openCard(card.line, card.ids, card.index + step)}
            onClose={closeCard}
            onOpen={goArticle}
            onLater={bookmark}
            options={options}
            onTransfer={(stop) =>
              openCard(stop.name, routes[stop.name], stop.index)
            }
            error={error}
          />
        )}
      </div>
      <footer className="route-legend">
        <span>
          {query.trim()
            ? '검색 결과 ' + Object.values(routes).flat().length + '역'
            : MODES[mode].text}
        </span>
        <span>⇄ 태그 환승</span>
      </footer>
    </div>
  )
}
