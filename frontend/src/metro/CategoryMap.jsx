import { useLayoutEffect, useRef, useState } from 'react'
import { catColor } from '../news/util'
import { LINES, MODES, timeAgo, comma } from './metroData'

// 지도 좌표 (viewBox 1200 × 600). 노선마다 자기 줄 + 다 같이 45° 꺾임
const ROWS = ['hot', '정치', '경제', '사회', '문화']
const ROW_Y = { hot: 62, 정치: 202, 경제: 308, 사회: 414, 문화: 520 }
const LINE_NO = { hot: 'H', 정치: 1, 경제: 2, 사회: 3, 문화: 4 }
const X0 = 190,
  X1 = 1110,
  BEND = 34

function lineName(name) {
  return name === 'hot' ? '핫이슈' : name + '선'
}
function lineColor(name) {
  return LINES.find((c) => c.name === name).color
}
function gapFor(name, count) {
  return (X1 - X0) / (name === 'hot' ? 5 : count === 3 ? 3 : 6)
}
function bendIndex(count) {
  return count === 3 ? 2 : 3
}

function geometry(name, count) {
  const y = ROW_Y[name],
    gap = gapFor(name, count),
    turn = bendIndex(count)
  const points = []
  for (let i = 0; i < count; i++)
    points.push({
      x: X0 + gap * (i + 0.5),
      y: y + (name !== 'hot' && i >= turn ? BEND : 0),
    })
  if (name === 'hot')
    return { points, path: 'M' + (X0 - 50) + ' ' + y + ' H' + (X1 + 40) }
  const bx = X0 + gap * turn
  return {
    points,
    path:
      'M' +
      (X0 - 50) +
      ' ' +
      y +
      ' H' +
      (bx - BEND / 2) +
      ' L' +
      (bx + BEND / 2) +
      ' ' +
      (y + BEND) +
      ' H' +
      (X1 + 40),
  }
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

// 환승 점선: 위쪽 역 → 아래쪽 역 (같은 열이면 옆으로 휘어서)
function connector(a, b) {
  const top = a.y < b.y ? a : b,
    bottom = a.y < b.y ? b : a
  if (Math.abs(top.x - bottom.x) < 2)
    return (
      'M' +
      (top.x + 24) +
      ' ' +
      (top.y + 12) +
      ' C' +
      (top.x + 56) +
      ' ' +
      (top.y + 50) +
      ' ' +
      (bottom.x + 56) +
      ' ' +
      (bottom.y - 50) +
      ' ' +
      (bottom.x + 24) +
      ' ' +
      (bottom.y - 12)
    )
  return (
    'M' +
    top.x +
    ' ' +
    (top.y + 25) +
    ' C' +
    top.x +
    ' ' +
    (top.y + 74) +
    ' ' +
    bottom.x +
    ' ' +
    (top.y + 74) +
    ' ' +
    bottom.x +
    ' ' +
    (bottom.y - 25)
  )
}

// 환승 이름표가 역 제목 · 역 동그라미 · 노선 선과 겹치지 않는 자리인지
function labelFree(x, y, w, points) {
  for (const p of points) {
    if (Math.abs(p.x - x) < w / 2 + 55 && Math.abs(p.y + 51 - y) < 26)
      return false
    if (Math.abs(p.x - x) < w / 2 + 26 && Math.abs(p.y - y) < 36) return false
  }
  for (const name of ROWS)
    if (Math.abs(ROW_Y[name] - y) < 18 || Math.abs(ROW_Y[name] + BEND - y) < 18)
      return false
  return true
}

// 이웃한 노선의 가까운 역끼리만, 최대 5개. 선은 항상 그리고 이름표만 빈자리로
function visibleTransfers(lines, links) {
  const positions = new Map(),
    all = []
  for (const line of lines)
    line.ids.forEach((id, i) => {
      positions.set(line.name + '-' + id, line.points[i])
      all.push(line.points[i])
    })
  const pairs = []
  for (const link of links) {
    const { a, b } = link
    const start = positions.get(a.key),
      end = positions.get(b.key)
    if (!start || !end) continue
    if (Math.abs(ROWS.indexOf(a.name) - ROWS.indexOf(b.name)) !== 1) continue
    if (Math.abs(start.x - end.x) > gapFor('정치', 6) * 1.2) continue
    pairs.push({
      ...link,
      start,
      end,
      length: Math.hypot(start.x - end.x, start.y - end.y),
    })
  }
  pairs.sort((a, b) => b.score - a.score || a.length - b.length)
  const used = new Set(),
    shown = []
  for (const pair of pairs) {
    const { a, b, start, end } = pair
    if (used.has(a.key) || used.has(b.key)) continue
    const band = Math.min(start.y, end.y),
      mid = (start.x + end.x) / 2
    if (shown.some((s) => s.band === band && Math.abs(s.mid - mid) < 150))
      continue
    const label = pair.reason.split(' ↔ ')[0]
    const w = Array.from(label).length * 12 + 26
    const base = Math.abs(start.x - end.x) < 2 ? start.x + 50 + w / 2 : mid
    let lx = null
    for (const dx of [0, 70, -70, 130, -130])
      if (labelFree(base + dx, band + 79, w, all)) {
        lx = base + dx
        break
      }
    used.add(a.key)
    used.add(b.key)
    shown.push({ ...pair, band, mid, label, w, lx, ly: band + 79 })
    if (shown.length === 5) break
  }
  return shown
}

// 지도에 실제로 그려지는 환승 (역 카드의 환승 기사도 이것만 보여 줌)
export function mapTransfers(routes, links) {
  const lines = ROWS.map((name) => ({
    name,
    ids: routes[name],
    ...geometry(name, routes[name].length),
  }))
  return visibleTransfers(lines, links)
}

// 제목을 두 줄로 (한 줄 최대 9자, 띄어쓰기에서 나눔)
function twoLines(title) {
  const chars = Array.from(title)
  if (chars.length <= 9) return [title]
  let best = -1
  for (let i = 3; i < chars.length - 2; i++)
    if (
      chars[i] === ' ' &&
      (best < 0 ||
        Math.abs(i - chars.length / 2) < Math.abs(best - chars.length / 2))
    )
      best = i
  const cut = (part) =>
    Array.from(part).length > 10
      ? Array.from(part).slice(0, 9).join('') + '…'
      : part
  if (best < 0)
    return [chars.slice(0, 9).join(''), cut(chars.slice(9).join(''))]
  return [
    cut(chars.slice(0, best).join('')),
    cut(chars.slice(best + 1).join('')),
  ]
}

function Train({ point, parked }) {
  return (
    <g
      pointerEvents="none"
      className={parked ? 'parked' : ''}
      transform={'translate(' + point.x + ' ' + point.y + ')'}
    >
      <rect
        x="-15"
        y="-10"
        width="30"
        height="20"
        rx="6"
        fill="#192333"
        stroke="#fff"
        strokeWidth="2.5"
      />
      <rect x="-10" y="-5" width="8" height="7" rx="1.5" fill="#ffd27a" />
      <rect x="2" y="-5" width="8" height="7" rx="1.5" fill="#ffd27a" />
    </g>
  )
}

function smallGeometry(name, count) {
  const y = ROW_Y[name] + 12
  const points = Array.from({ length: count }, (_, i) => ({
    x: 156 + (i * 442) / Math.max(1, count - 1),
    y,
  }))
  return { points, path: 'M112 ' + y + ' H610' }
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
  onClear,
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
  const compact = width < 760
  const lines = ROWS.map((name) => ({
    name,
    color: lineColor(name),
    ids: routes[name],
    ...(compact ? smallGeometry : geometry)(name, routes[name].length),
  }))
  const connections = mapTransfers(routes, links)
  const ringed = new Set()
  for (const { a, b } of connections) {
    ringed.add(a.key)
    ringed.add(b.key)
  }
  const moving = card && !card.shown
  const target = moving ? card.ids[card.index] : null
  const readCount = (line) => line.ids.filter((id) => d.isRead(id)).length
  // 노선만 골랐을 때는 다른 노선을 많이, 역을 타고 있을 때는 조금 흐리게
  function fade(name) {
    if (card) return card.line === name ? '' : 'soft'
    if (filter) return filter === name ? '' : 'dimmed'
    return ''
  }
  // 열차 자리: 타고 있는 역 → 아니면 마지막으로 읽은 역
  function trainPoint(line) {
    if (card?.line === line.name && card.shown)
      return line.points[line.ids.indexOf(card.ids[card.index])]
    let last = -1
    line.ids.forEach((id, i) => {
      if (d.isRead(id)) last = i
    })
    return last >= 0 ? line.points[last] : null
  }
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
      const mid = (from.y + point.y) / 2
      const bend = from.x === point.x ? 56 : 0
      track.setAttribute(
        'd',
        `M${from.x} ${from.y} C${from.x + bend} ${mid} ${point.x + bend} ${mid} ${point.x} ${point.y}`,
      )
      endAt = track.getTotalLength()
    }
    const distance = Math.abs(endAt - startAt)
    if (!distance) {
      onArrive(target)
      return
    }
    const duration = Math.min(800, 300 + distance * 0.6)
    const start = performance.now()
    let frame
    function step(now) {
      const t = duration
        ? Math.min(1, Math.max(0, (now - start) / duration))
        : 1
      const length = startAt + (endAt - startAt) * t * t * (3 - 2 * t)
      const p = track.getPointAtLength(length)
      marker.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ')')
      if (t < 1) frame = requestAnimationFrame(step)
      else onArrive(target)
    }
    step(start)
    return () => cancelAnimationFrame(frame)
  }, [target, width, height])
  return (
    <div className="route-canvas" ref={box}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          viewBox={compact ? '0 24 650 570' : '0 24 1200 600'}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            className="map-ground"
            x="-600"
            y="-200"
            width="2400"
            height="1100"
            onClick={onClear}
          />
          <path
            className="map-river"
            d="M0 148 C 200 128, 380 170, 600 146 S 980 128, 1200 150"
          />
          <text className="map-river-name" x="1186" y="132">
            한강
          </text>
          {compact
            ? lines.map(
                (c) =>
                  c.ids.length > 0 && (
                    <g key={c.name} className={'route-line ' + fade(c.name)}>
                      <path
                        className="line-color"
                        ref={(el) => {
                          paths.current[c.name] = el
                        }}
                        d={c.path}
                        stroke={c.color}
                      />
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={lineName(c.name)}
                        className="line-badge"
                        onClick={() => choose(c.name)}
                        onKeyDown={(e) => e.key === 'Enter' && choose(c.name)}
                      >
                        <rect
                          x={3}
                          y={ROW_Y[c.name] - 16}
                          width={112}
                          height={56}
                          rx={28}
                          fill={c.color}
                        />
                        <text
                          x={59}
                          y={ROW_Y[c.name] + 12}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="white"
                          fontSize={24}
                          fontWeight={700}
                        >
                          {lineName(c.name)}
                        </text>
                      </g>
                    </g>
                  ),
              )
            : lines.map((c) => {
                const count = c.ids.length
                if (!count) return null
                const done = readCount(c) === count
                const end = c.points[count - 1]
                const flagX = X1 + 40,
                  flagY = end.y
                return (
                  <g key={c.name} className={'route-line ' + fade(c.name)}>
                    <path d={c.path} className="line-under" />
                    <path
                      d={c.path}
                      ref={(el) => {
                        paths.current[c.name] = el
                      }}
                      className="line-color"
                      stroke={c.color}
                    />
                    {filter === c.name && !card && (
                      <path d={c.path} className="line-flow" />
                    )}
                    <path
                      d={c.path}
                      className="line-hit"
                      onClick={() => choose(c.name)}
                    >
                      <title>누르면 오른쪽에 이 노선 기사 목록</title>
                    </path>
                    <g
                      className="line-badge"
                      role="button"
                      tabIndex="0"
                      aria-label={lineName(c.name) + ' 기사 목록'}
                      onClick={() => choose(c.name)}
                      onKeyDown={(e) => e.key === 'Enter' && choose(c.name)}
                    >
                      <rect
                        x="12"
                        y={ROW_Y[c.name] - 18}
                        width="112"
                        height="36"
                        rx="18"
                        fill={c.color}
                      />
                      <circle cx="31" cy={ROW_Y[c.name]} r="13" fill="#fff" />
                      <text
                        className="badge-no"
                        x="31"
                        y={ROW_Y[c.name]}
                        fill={c.color}
                      >
                        {LINE_NO[c.name]}
                      </text>
                      <text className="badge-name" x="82" y={ROW_Y[c.name]}>
                        {lineName(c.name)}
                      </text>
                      <rect
                        x="30"
                        y={ROW_Y[c.name] + 22}
                        width="76"
                        height="20"
                        rx="10"
                        fill={done ? c.color : '#fff'}
                        stroke={c.color}
                        strokeWidth="1.5"
                      />
                      <text
                        className="badge-progress"
                        x="68"
                        y={ROW_Y[c.name] + 32}
                        fill={done ? '#fff' : c.color}
                      >
                        {done
                          ? '✓ 완주'
                          : '출발 · ' + readCount(c) + '/' + count}
                      </text>
                    </g>
                    <line
                      x1={flagX}
                      y1={flagY + 12}
                      x2={flagX}
                      y2={flagY - 30}
                      stroke={c.color}
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <path
                      className={done ? 'flag-wave' : ''}
                      d={
                        'M' +
                        flagX +
                        ' ' +
                        (flagY - 30) +
                        ' h26 l-7 8 l7 8 h-26 z'
                      }
                      fill={done ? c.color : '#fff'}
                      stroke={c.color}
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    />
                    <text
                      className="flag-name"
                      x={flagX + 2}
                      y={flagY + 28}
                      fill={done ? c.color : '#64748b'}
                    >
                      {done ? '도착!' : '도착'}
                    </text>
                  </g>
                )
              })}
          {compact
            ? connections.map(({ a, b }) => {
                const from = lines.find((c) => c.name === a.name).points[
                  a.index
                ]
                const to = lines.find((c) => c.name === b.name).points[b.index]
                return (
                  <path
                    className="transfer-dash"
                    key={a.key + b.key}
                    d={'M' + from.x + ' ' + from.y + ' L' + to.x + ' ' + to.y}
                  />
                )
              })
            : connections.map((link) => {
                const d = connector(link.start, link.end)
                const faded =
                  fade(link.a.name) && fade(link.b.name)
                    ? fade(link.a.name)
                    : ''
                return (
                  <g
                    key={link.a.key + link.b.key}
                    className={'transfer-link ' + faded}
                  >
                    <title>{link.reason}</title>
                    <path d={d} className="transfer-under" />
                    <path d={d} className="transfer-dash" />
                    {link.lx !== null && (
                      <>
                        <rect
                          className="transfer-tag"
                          x={link.lx - link.w / 2}
                          y={link.ly - 11}
                          width={link.w}
                          height="22"
                          rx="11"
                        />
                        <text className="transfer-name" x={link.lx} y={link.ly}>
                          ⇄ {link.label}
                        </text>
                      </>
                    )}
                  </g>
                )
              })}
          {lines.map((c) => (
            <g
              key={c.name}
              role="group"
              aria-label={lineName(c.name)}
              data-route={c.name}
              className={fade(c.name)}
            >
              {c.ids.map((id, index) => {
                const { x, y } = c.points[index]
                const a = d.find(id)
                const color = c.name === 'hot' ? catColor(a.category) : c.color
                const mine = a.tags.some((t) => d.myTags.includes(t))
                const read = d.isRead(id)
                const here =
                  card?.line === c.name && card.ids[card.index] === id
                const last = index === c.ids.length - 1 && c.name !== 'hot'
                const titles = twoLines(a.title)
                return (
                  <g
                    key={id}
                    data-station={id}
                    className={
                      'route-stop' +
                      (mine ? ' mine' : '') +
                      (read ? ' read' : '')
                    }
                    style={{ '--line': color }}
                    role="button"
                    tabIndex="0"
                    aria-current={here ? 'step' : undefined}
                    aria-label={
                      lineName(c.name) +
                      ' ' +
                      (index + 1) +
                      '번역 ' +
                      (ringed.has(c.name + '-' + id) ? '환승 ' : '') +
                      a.title
                    }
                    onClick={() => onOpen(c.name, c.ids, index)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && onOpen(c.name, c.ids, index)
                    }
                  >
                    <title>{a.title}</title>
                    <rect
                      x={x - (compact ? 40 : 67)}
                      y={y - 34}
                      width={compact ? 80 : 134}
                      height={compact ? 74 : 102}
                      fill="transparent"
                    />
                    {here && (
                      <circle className="stop-halo" cx={x} cy={y} r="31" />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r="25"
                      className={
                        'stop-base' +
                        (ringed.has(c.name + '-' + id) ? ' transfer' : '')
                      }
                    />
                    <circle className="stop-ring" cx={x} cy={y} r="20" />
                    <text className="stop-no" x={x} y={y}>
                      {index + 1}
                    </text>
                    {!compact && last && (
                      <>
                        <circle className="stop-end" cx={x} cy={y} r="30" />
                        <rect
                          className="end-plate"
                          x={x - 78}
                          y={y - 36}
                          width="44"
                          height="18"
                          rx="9"
                        />
                        <text className="end-name" x={x - 56} y={y - 27}>
                          종점역
                        </text>
                      </>
                    )}
                    {read && (
                      <>
                        <circle
                          className="stop-read"
                          cx={x + 18}
                          cy={y - 18}
                          r="9"
                        />
                        <text className="stop-check" x={x + 18} y={y - 18}>
                          ✓
                        </text>
                      </>
                    )}
                    {!compact && (
                      <text className="stop-title" x={x} y={y + 42}>
                        {titles.map((t, k) => (
                          <tspan key={k} x={x} dy={k ? 18 : 0}>
                            {t}
                          </tspan>
                        ))}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          ))}
          {lines.map((c) => {
            if (moving && card.line === c.name) return null
            const point = trainPoint(c)
            return (
              point && (
                <Train
                  key={c.name}
                  point={point}
                  parked={card?.line !== c.name}
                />
              )
            )
          })}
          {moving && (
            <g className="route-train" ref={train}>
              <Train point={{ x: 0, y: 0 }} />
            </g>
          )}
        </svg>
      )}
    </div>
  )
}

// 오른쪽 노선 목록: 처음 열 때만 선이 위에서 아래로 그려지고 역이 하나씩 내려옴
export function RouteIndex({ name, ids, d, card, mode, onOpen, onClose }) {
  const readCount = ids.filter((id) => d.isRead(id)).length
  return (
    <aside
      className="route-index"
      style={{ '--line': lineColor(name) }}
      aria-label={lineName(name) + ' 기사 목록'}
    >
      <header>
        <b className="index-badge">{LINE_NO[name]}</b>
        <div>
          <h3>{lineName(name)}</h3>
          <small>
            {MODES[mode].train} 순서 · {readCount}/{ids.length} 읽음
          </small>
        </div>
        <button type="button" aria-label="목록 닫기" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="index-list">
        {ids.map((id, i) => {
          const a = d.find(id)
          const mine = a.tags.filter((t) => d.myTags.includes(t))
          const here = card?.line === name && card.index === i
          return (
            <button
              key={id}
              style={{ '--i': i }}
              className={(here ? 'here ' : '') + (d.isRead(id) ? 'read' : '')}
              onClick={() => onOpen(name, ids, i)}
            >
              <i className={mine.length ? 'mine' : ''} />
              <span>
                <b>
                  {i + 1}. {a.title}
                  {d.isRead(id) && <em className="ok">읽음</em>}
                  {i === ids.length - 1 && name !== 'hot' && (
                    <em className="end">종점역</em>
                  )}
                </b>
                <small>
                  {mine.length > 0 && (
                    <span>{mine.map((t) => '#' + t).join(' ')} · </span>
                  )}
                  {a.source} · {timeAgo(a.publishedAt)} · 조회 {comma(a.views)}
                </small>
              </span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
