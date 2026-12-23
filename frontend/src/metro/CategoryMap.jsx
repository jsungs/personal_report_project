import { useLayoutEffect, useRef, useState } from 'react'
import { catColor } from '../news/util'
import { CATS, LINES } from './metroData'

// Station columns run left to right. Adjacent tracks trade lanes between stops.
const lanes = {
  정치: [0, 0, 1, 1, 2, 2],
  경제: [1, 1, 0, 0, 0, 1],
  사회: [2, 3, 3, 2, 1, 0],
  문화: [3, 2, 2, 3, 3, 3],
}

function geometry(name, width, height, single, count) {
  const hot = name === 'hot'
  const columns = hot ? 5 : count === 3 ? 3 : 6
  const dx = width / columns,
    dy = height / (single ? 4 : 5)
  const rows = hot
    ? [0, 0, 0, 0, 0]
    : columns === 3
      ? [lanes[name][0], lanes[name][2], lanes[name][5]]
      : lanes[name]
  const points = rows.map((row, i) => ({
    x: dx * (i + 0.5),
    y: hot ? (single ? height / 2 : dy / 2) : dy * (row + (single ? 0.5 : 1.5)),
  }))
  const margin = Math.min(24, dx * 0.23)
  let path = 'M' + margin + ' ' + points[0].y
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (a.y === b.y) continue
    const mid = (a.x + b.x) / 2
    const bend = Math.min(dx * 0.31, dy * 0.5)
    const radius = Math.min(10, bend * 0.35)
    const slope = Math.sign(b.y - a.y)
    path +=
      ' H' +
      (mid - bend - radius) +
      ' Q' +
      (mid - bend) +
      ' ' +
      a.y +
      ' ' +
      (mid - bend + radius) +
      ' ' +
      (a.y + slope * radius)
    path +=
      ' L' +
      (mid + bend - radius) +
      ' ' +
      (b.y - slope * radius) +
      ' Q' +
      (mid + bend) +
      ' ' +
      b.y +
      ' ' +
      (mid + bend + radius) +
      ' ' +
      b.y
  }
  return { points, path: path + ' H' + (width - margin) }
}

function positionAt(path, x) {
  let lo = 0,
    hi = path.getTotalLength()
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2
    if (path.getPointAtLength(mid).x < x) lo = mid
    else hi = mid
  }
  return lo
}

// Shared article pairs use the same connector for the map and the train.
function connector(a, b) {
  const mid = (a.y + b.y) / 2
  if (Math.abs(a.y - b.y) < 1)
    return (
      'M' +
      a.x +
      ' ' +
      a.y +
      ' Q' +
      (a.x + b.x) / 2 +
      ' ' +
      (a.y + 68) +
      ' ' +
      b.x +
      ' ' +
      b.y
    )
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' C' +
    a.x +
    ' ' +
    mid +
    ' ' +
    b.x +
    ' ' +
    mid +
    ' ' +
    b.x +
    ' ' +
    b.y
  )
}

function visibleTransfers(lines, links, selected) {
  const positions = new Map()
  for (const line of lines)
    line.ids.forEach((id, i) =>
      positions.set(line.name + '-' + id, line.points[i]),
    )
  const pairs = []
  for (const link of links) {
    const { a, b } = link
    const start = positions.get(a.key),
      end = positions.get(b.key)
    if (!start || !end) continue
    pairs.push({
      ...link,
      start,
      end,
      length: Math.hypot(start.x - end.x, start.y - end.y),
    })
  }
  pairs.sort((a, b) => b.score - a.score || a.length - b.length)
  if (selected) {
    const related = pairs.filter(
      ({ a, b }) => a.key === selected || b.key === selected,
    )
    if (related.length) return related.slice(0, 5)
  }
  const used = new Set()
  return pairs
    .filter(({ a, b }) => {
      if (used.has(a.key) || used.has(b.key)) return false
      used.add(a.key)
      used.add(b.key)
      return true
    })
    .slice(0, 5)
}

export default function CategoryMap({
  routes,
  links,
  filter,
  choose,
  d,
  card,
  onOpen,
  onArrive,
  origin,
}) {
  const box = useRef(null),
    train = useRef(null),
    paths = useRef({})
  const [{ width, height }, resize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      resize({ width, height })
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  const [hover, setHover] = useState(null)
  const lines = LINES.filter((c) => !filter || filter === c.name).map((c) => ({
    ...c,
    ...geometry(c.name, width, height, !!filter, routes[c.name].length),
    ids: routes[c.name],
  }))
  const focus =
    hover && lines.some((l) => l.ids.some((id) => l.name + '-' + id === hover))
      ? hover
      : null
  const connections = visibleTransfers(lines, links, card ? null : focus)
  const peers = new Map()
  if (filter)
    for (const { a, b } of links) {
      if (!peers.has(a.key)) peers.set(a.key, b)
      if (!peers.has(b.key)) peers.set(b.key, a)
    }
  for (const { a, b } of connections) {
    peers.set(a.key, b)
    peers.set(b.key, a)
  }
  const moving = card && !card.shown
  const target = moving ? card.ids[card.index] : null
  useLayoutEffect(() => {
    if (!target || !width || !height) return
    const line = lines.find((c) => c.name === card.line)
    const path = paths.current[card.line],
      marker = train.current
    const point = line?.points[line.ids.indexOf(target)]
    if (
      !point ||
      !path ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onArrive(target)
      return
    }
    const last = origin.current
    const prior = lines.find((c) => c.name === last?.name)
    const from = prior?.points[last?.index]
    let track = path
    let startAt = 0,
      endAt = positionAt(path, point.x)
    if (from && prior === line) startAt = positionAt(path, from.x)
    else if (from) {
      track = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      track.setAttribute('d', connector(from, point))
      endAt = track.getTotalLength()
    }
    const distance = Math.abs(endAt - startAt)
    if (!distance) {
      onArrive(target)
      return
    }
    const duration = 380 + Math.min(1050, distance * 0.75)
    const start = performance.now()
    let frame
    function step(now) {
      const t = duration
        ? Math.min(1, Math.max(0, (now - start) / duration))
        : 1
      const length = startAt + (endAt - startAt) * t * t * (3 - 2 * t)
      const p = track.getPointAtLength(length),
        q = track.getPointAtLength(length + 1)
      marker.setAttribute(
        'transform',
        'translate(' +
          p.x +
          ' ' +
          p.y +
          ') rotate(' +
          (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI +
          ')',
      )
      if (t < 1) frame = requestAnimationFrame(step)
      else onArrive(target)
    }
    step(start)
    return () => cancelAnimationFrame(frame)
  }, [target, width, height])
  return (
    <div className="route-layout">
      <nav aria-label="카테고리 노선" className="route-menu">
        <button
          className="route-all"
          aria-pressed={!filter}
          onClick={() => {
            setHover(null)
            choose('')
          }}
        >
          전체 보기
        </button>
        {CATS.map((c) => (
          <button
            key={c.name}
            className={'story-btn ' + (filter === c.name ? 'active' : '')}
            aria-label={c.name}
            aria-pressed={filter === c.name}
            onClick={() => {
              setHover(null)
              choose(c.name)
            }}
          >
            <span
              aria-hidden="true"
              className="story-circle"
              style={{ '--cat': c.color }}
            >
              {c.name[0]}
            </span>
            {c.name}
          </button>
        ))}
        <button
          className="hot-choice"
          aria-pressed={filter === 'hot'}
          onClick={() => choose('hot')}
        >
          핫이슈
        </button>
      </nav>
      <div className={'route-view' + (filter ? ' single' : '')}>
        <div className="route-canvas" ref={box}>
          {width > 0 && (
            <>
              {!lines.some((c) => c.ids.length) && (
                <p className="map-empty">표시할 기사가 없습니다.</p>
              )}
              <svg width={width} height={height} aria-hidden="true">
                {lines.map((c) => (
                  <g
                    key={c.name}
                    opacity={c.ids.length ? 1 : 0}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path
                      d={c.path}
                      stroke="white"
                      strokeWidth={width < 550 ? 9 : 13}
                    />
                    <path
                      d={c.path}
                      ref={(el) => {
                        paths.current[c.name] = el
                      }}
                      stroke={c.color}
                      strokeWidth={width < 550 ? 5 : 7}
                    />
                  </g>
                ))}
                {connections.map(({ a, b, start, end, reason }, i) => (
                  <g key={a.key + b.key} className="transfer-link" fill="none">
                    <title>{reason}</title>
                    <defs>
                      <linearGradient
                        id={'pair' + i}
                        gradientUnits="userSpaceOnUse"
                        x1={start.x}
                        y1={start.y}
                        x2={end.x}
                        y2={end.y}
                      >
                        <stop
                          offset="0%"
                          stopColor={LINES.find((c) => c.name === a.name).color}
                        />
                        <stop
                          offset="100%"
                          stopColor={LINES.find((c) => c.name === b.name).color}
                        />
                      </linearGradient>
                    </defs>
                    <path
                      d={connector(start, end)}
                      stroke="#fff"
                      strokeWidth="11"
                    />
                    <path
                      d={connector(start, end)}
                      stroke={'url(#pair' + i + ')'}
                      strokeWidth="6"
                    />
                    <path
                      d={connector(start, end)}
                      stroke="white"
                      strokeWidth="2.5"
                      strokeDasharray="3 5"
                      strokeLinecap="round"
                    />
                  </g>
                ))}
              </svg>
              {lines.map((c) => (
                <div
                  key={c.name}
                  role="group"
                  aria-label={c.name === 'hot' ? '핫이슈' : c.name + '선'}
                  data-route={c.name}
                  style={{ '--line': c.color }}
                >
                  {c.ids.map((id, index) => {
                    const { x, y } = c.points[index]
                    const title = d.find(id).title
                    const key = c.name + '-' + id
                    const peer = peers.get(key)
                    const lineColor = (name) =>
                      LINES.find((l) => l.name === name).color
                    return (
                      <button
                        key={id}
                        data-station={id}
                        className="route-stop"
                        aria-current={
                          origin.current?.name === c.name &&
                          origin.current.index === index
                            ? 'step'
                            : undefined
                        }
                        data-transfer={peer?.key}
                        onMouseEnter={() => setHover(key)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(key)}
                        onBlur={() => setHover(null)}
                        style={{
                          left: x,
                          top: y,
                          '--line':
                            c.name === 'hot'
                              ? catColor(d.find(id).category)
                              : c.color,
                          '--peer': peer ? lineColor(peer.name) : undefined,
                        }}
                        aria-label={
                          (c.name === 'hot' ? '핫이슈' : c.name) +
                          ' ' +
                          (index + 1) +
                          '번역 ' +
                          (peer ? '환승 ' : '') +
                          title
                        }
                        title={title}
                        onClick={() => onOpen(c.name, c.ids, index)}
                      >
                        <b>{index + 1}</b>
                        {peer && <i aria-hidden="true">⇄</i>}
                      </button>
                    )
                  })}
                </div>
              ))}
              {moving && (
                <svg
                  className="route-train"
                  width={width}
                  height={height}
                  aria-hidden="true"
                >
                  <g ref={train}>
                    <rect
                      x="-18"
                      y="-10"
                      width="36"
                      height="20"
                      rx="7"
                      fill="#182436"
                      stroke="white"
                      strokeWidth="2"
                    />
                    <path
                      d="M-12 -1h6m3 0h6m3 0h6"
                      stroke="#ffdd87"
                      strokeWidth="7"
                    />
                  </g>
                </svg>
              )}
            </>
          )}
        </div>
        {filter && (
          <div className="route-index" style={{ '--line': lines[0].color }}>
            {routes[filter].map((id, i) => (
              <button
                key={id}
                onClick={() => onOpen(filter, routes[filter], i)}
              >
                <b>{i + 1}</b>
                <span>{d.find(id).title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
