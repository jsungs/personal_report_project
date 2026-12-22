import { useEffect, useRef, useState } from 'react'
import {
  CATS,
  HOT_COLOR,
  LOOP_COLOR,
  HOT_X as wideX,
  HOT_Y,
  LOOP_SLOTS,
  catIds,
  hotIds,
  hotMineCount,
  loopIds,
  trainIds,
  unreadCount,
  shortText,
} from './metroData.js'

// =======================================================
// 🚇 노선도 지도 (SVG)
//  - 위쪽 핫이슈선, 가운데 한강, 아래쪽 내 순환선, 네 모서리 1~4호선
//  - 열차 움직임: 노선을 누르면 미끄러져 들어와 정차 / 역을 누르면 그 역까지 달려감
//
//  train 값으로 열차를 움직여요 (MetroPage가 바꿔 줌)
//   { kind: 'line', key, n }        노선을 눌렀을 때
//   { kind: 'station', key, id, n } 역을 눌렀을 때 → 도착하면 onArrive(id)
//   { kind: 'park', n }             열차 치우기
//   n 은 같은 요청을 다시 보낼 때 구분하는 번호
// =======================================================

// 내 순환선 선로 모양
const LOOP_D =
  'M450 170 H495 A40 40 0 0 1 535 210 V380 A40 40 0 0 1 495 420 H405 A40 40 0 0 1 365 380 V210 A40 40 0 0 1 405 170 Z'

// 선로에서 (x, y)에 가장 가까운 위치 (선로 길이 기준)
function lengthAt(path, x, y) {
  const total = path.getTotalLength()
  let best = 0
  let bestGap = 999999
  for (let length = 0; length <= total; length = length + 2) {
    const p = path.getPointAtLength(length)
    const gap = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y)
    if (gap < bestGap) {
      bestGap = gap
      best = length
    }
  }
  return best
}

export default function MetroMap({
  d,
  mode,
  focusLine,
  routeOn,
  selectedId,
  fontScale,
  train,
  onLine,
  onTransfer,
  onHot,
  onLoop,
  onPicker,
  onArrive,
}) {
  // ---------- 1. 화면 요소 기억 (열차 움직임에 필요) ----------
  const [small, resize] = useState(
    () => matchMedia('(max-width:720px)').matches,
  )
  useEffect(() => {
    const media = matchMedia('(max-width:720px)')
    const update = () => resize(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const HOT_X = small ? [450, 380, 520, 310, 590] : wideX
  const paths = useRef({}) // 노선별 선로 <path>
  const loopRef = useRef(null) // 내 순환선 <path>
  const moverRef = useRef(null) // 움직이는 열차
  const streakRef = useRef(null) // 열차 뒤 빛줄기
  const timer = useRef(null)
  const moverLine = useRef('') // 지금 움직이는 열차가 있는 노선
  const moverLength = useRef(0) // 그 노선에서 열차 위치
  const [loopReady, setLoopReady] = useState(false) // 순환선 길이를 잴 수 있는지
  const [hideProgress, setHideProgress] = useState(false) // 열차가 한 대만 보이게
  const [hover, setHover] = useState(null) // 마우스를 올린 역 { x, y, title }

  useEffect(function () {
    setLoopReady(true)
  }, [])

  // ---------- 2. 열차 움직임 ----------
  function putMover(point) {
    const mover = moverRef.current
    mover.style.display = ''
    mover.setAttribute(
      'transform',
      'translate(' + point.x + ' ' + point.y + ')',
    )
  }

  function parkTrain() {
    cancelAnimationFrame(timer.current)
    moverLine.current = ''
    moverRef.current.style.display = 'none'
    streakRef.current.setAttribute('opacity', 0)
    setHideProgress(false)
  }

  // 2-1. 노선을 누르면: 열차가 미끄러지듯 들어와 정차 (카테고리선은 가운데, 핫이슈선은 1위역)
  function runTrain(key) {
    cancelAnimationFrame(timer.current)
    const path = paths.current[key]
    if (!path) {
      // 순환선·검색은 열차 없이 점선 경로만
      parkTrain()
      return
    }
    const total = path.getTotalLength()
    const stop = key === 'hot' ? total * 0.5 : total * 0.45
    moverLine.current = key
    moverLength.current = stop
    setHideProgress(false)

    const streak = streakRef.current
    streak.setAttribute('d', path.getAttribute('d'))
    streak.setAttribute('stroke-dasharray', '60 ' + (total + 60))

    const start = performance.now()
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 1
      : 900
    function step(now) {
      const t = Math.min(1, (now - start) / duration)
      const ease = 1 - Math.pow(1 - t, 3) // 처음엔 빠르고 끝에서 천천히
      const length = stop * ease
      putMover(path.getPointAtLength(length))
      streak.setAttribute('stroke-dashoffset', -(length - 60))
      streak.setAttribute('opacity', 0.6 * (1 - t))
      if (t < 1) timer.current = requestAnimationFrame(step)
    }
    timer.current = requestAnimationFrame(step)
  }

  // 2-2. 역을 누르면: 열차가 선로를 따라 그 역까지 달려간 뒤 onArrive(id)
  function moveTo(key, id) {
    cancelAnimationFrame(timer.current)
    const loop = key === 'loop'
    const path = loop ? loopRef.current : paths.current.hot
    const total = path.getTotalLength()
    const station = loop
      ? LOOP_SLOTS[loopIds(d).indexOf(id)]
      : [HOT_X[hotIds(d).indexOf(id)], HOT_Y]
    const target = lengthAt(path, station[0], station[1])

    // 출발 위치: 같은 노선에 열차가 있으면 거기서, 아니면
    // 핫이슈선은 한강 다리(1위역), 순환선은 '읽은 만큼 간 열차' 자리에서
    let from = 0
    if (moverLine.current === key) {
      from = moverLength.current
    } else if (loop) {
      const p = progressPoint()
      from = p ? lengthAt(path, p.x, p.y) : 0
    } else {
      from = HOT_X[0] - (small ? 310 : 215)
    }

    let distance = target - from
    if (loop) distance = (target - from + total) % total // 순환선은 앞으로만 달림
    moverLine.current = key
    moverLength.current = target
    streakRef.current.setAttribute('opacity', 0)
    if (loop) setHideProgress(true)

    const reduce =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (Math.abs(distance) < 1 || reduce) {
      putMover(path.getPointAtLength(target))
      onArrive(id)
      return
    }

    const start = performance.now()
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 1
      : Math.min(800, 250 + Math.abs(distance) * 2.2) // 멀어도 0.8초
    function step(now) {
      const t = Math.min(1, (now - start) / duration)
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 // 천천히 출발 → 천천히 정차
      let length = from + distance * ease
      if (loop) length = ((length % total) + total) % total
      putMover(path.getPointAtLength(length))
      if (t < 1) timer.current = requestAnimationFrame(step)
      else onArrive(id)
    }
    timer.current = requestAnimationFrame(step)
  }

  // MetroPage가 train 값을 바꾸면 열차를 움직임
  useEffect(
    function () {
      if (!train) return
      if (train.kind === 'line') runTrain(train.key)
      else if (train.kind === 'station') moveTo(train.key, train.id)
      else parkTrain()
    },
    [train],
  )

  // 화면을 떠날 때 움직임 멈춤
  useEffect(function () {
    return function () {
      cancelAnimationFrame(timer.current)
    }
  }, [])

  // ---------- 3. 읽은 만큼 앞으로 간 열차 위치 ----------
  function progressPoint() {
    const path = loopRef.current
    if (!path) return null
    const ids = loopIds(d)
    const total = path.getTotalLength()
    const rate = ids.length ? (ids.length - unreadCount(d)) / ids.length : 0
    return path.getPointAtLength(total * Math.min(rate, 0.97) + total * 0.04)
  }

  // ---------- 4. 그리기에 필요한 숫자 ----------
  const hot = hotIds(d)
  const loop = loopIds(d)
  const order = routeOn ? trainIds(d, mode) : []
  const progress = loopReady ? progressPoint() : null

  // 고른 노선만 진하게, 나머지는 흐리게
  function lineOpacity(key) {
    return focusLine === '' || focusLine === key ? 1 : 0.18
  }
  function stationOpacity(key) {
    return focusLine === '' || focusLine === key ? 1 : 0.25
  }

  function showHover(x, y, id) {
    setHover({ x: x, y: y, title: shortText(d.find(id).title, 16) })
  }

  // ⇄ 환승역 하나 (컴포넌트가 아니라 그냥 함수: 열차가 달리는 중에 지도가 다시 만들어지지 않게)
  function transfer(lineKey, x, y, count, red) {
    const half = count >= 10 ? 23 : 19 // 두 자리 숫자면 조금 넓게
    const fill = red ? HOT_COLOR : '#fff'
    const stroke = count > 0 ? '#191f28' : '#c4c8ce'
    const color = red ? '#fff' : count > 0 ? '#191f28' : '#a0a8b3'
    return (
      <g
        key={'t-' + lineKey}
        data-transfer={lineKey}
        style={{ opacity: stationOpacity(lineKey) }}
        onClick={function () {
          onTransfer(lineKey)
        }}
      >
        <rect
          x={x - half}
          y={y - 10}
          width={half * 2}
          height="20"
          rx="10"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.6"
        />
        <text
          className="m-small"
          x={x}
          y={y + 4}
          textAnchor="middle"
          style={{ fill: color }}
        >
          ⇄ {count}
        </text>
      </g>
    )
  }

  // 1~4호선 하나
  function catLine(c) {
    const left = c.tx < 450 // 왼쪽 노선이면 이름이 왼쪽
    const endX = small ? (left ? 310 : 590) : left ? 275 : 625 // 노선 끝(번호 동그라미)
    const labelX = small ? endX : left ? 254 : 646
    const anchor = small ? 'middle' : left ? 'end' : 'start'
    const ids = catIds(d, c.name)
    return (
      <g
        key={c.name}
        data-line={c.name}
        style={{ opacity: lineOpacity(c.name) }}
        onClick={function () {
          onLine(c.name)
        }}
      >
        <path
          ref={function (el) {
            paths.current[c.name] = el
          }}
          d={'M' + endX + ' ' + c.ty + ' H' + c.tx}
          stroke={c.color}
          strokeWidth="5"
        />
        <circle cx={endX} cy={c.ty} r="11" fill={c.color} />
        <text className="m-num" x={endX} y={c.ty + 4} textAnchor="middle">
          {c.no}
        </text>
        <text
          className="m-label"
          x={labelX}
          y={small ? c.ty - 22 : c.ty}
          textAnchor={anchor}
        >
          {c.name}
        </text>
        <text
          className="m-count"
          x={labelX}
          y={c.ty + (small ? 32 : 16)}
          textAnchor={anchor}
        >
          {d.signedIn ? ids.mine.length : ids.other.length}건
        </text>
      </g>
    )
  }

  // ---------- 5. 화면 ----------
  return (
    <svg
      id="metroMap"
      className="metro-svg"
      viewBox={small ? '276 0 348 476' : '125 30 650 418'}
      role="img"
      aria-label="뉴스 노선도"
      style={{ '--fs': fontScale }}
    >
      {/* 한강 */}
      <path
        d="M120 112 C 260 94, 360 130, 470 110 S 660 96, 790 112"
        stroke="#E6F0FA"
        strokeWidth="18"
        fill="none"
      />
      <text className="m-caption" x="760" y="100" textAnchor="end">
        한강
      </text>

      {/* 핫이슈선 */}
      <g
        data-line="hot"
        style={{ opacity: lineOpacity('hot') }}
        onClick={function () {
          onLine('hot')
        }}
      >
        <path
          ref={function (el) {
            paths.current.hot = el
          }}
          d={small ? 'M310 62 H590' : 'M215 62 H685'}
          stroke={HOT_COLOR}
          strokeWidth="5"
          fill="none"
        />
        <path d="M450 62 V170" stroke={HOT_COLOR} strokeWidth="5" fill="none" />
        <text
          className="m-label"
          x={small ? 450 : 200}
          y={small ? 28 : 67}
          textAnchor={small ? 'middle' : 'end'}
          style={{ fill: '#c0392b' }}
        >
          핫이슈
        </text>
      </g>

      {/* 핫이슈 역 1~5위 */}
      <g id="hotStations" style={{ opacity: stationOpacity('hot') }}>
        {hot.map(function (id, i) {
          const x = HOT_X[i]
          const first = i === 0
          return (
            <g
              key={id}
              data-station={id}
              id={'st-hot-' + id}
              onClick={function (e) {
                e.stopPropagation()
                onHot(i)
              }}
              onMouseEnter={function () {
                showHover(x, HOT_Y - 18, id)
              }}
              onMouseLeave={function () {
                setHover(null)
              }}
            >
              {selectedId === id && (
                <circle className="m-halo" cx={x} cy={HOT_Y} r="17" />
              )}
              <g className="m-st">
                <circle
                  cx={x}
                  cy={HOT_Y}
                  r={first ? 12 : 10}
                  fill={first ? HOT_COLOR : '#fff'}
                  stroke={HOT_COLOR}
                  strokeWidth="2.5"
                />
                <text
                  className="m-small"
                  x={x}
                  y={HOT_Y + 4}
                  textAnchor="middle"
                  style={{ fill: first ? '#fff' : '#c0392b' }}
                >
                  {i + 1}
                </text>
              </g>
            </g>
          )
        })}
      </g>

      {/* 1~4호선 */}
      {CATS.map(catLine)}

      {/* 내 순환선 + 가운데 글자 */}
      <g
        data-line="loop"
        style={{ opacity: lineOpacity('loop') }}
        onClick={function () {
          onLine('loop')
        }}
      >
        <path
          ref={loopRef}
          d={LOOP_D}
          fill="none"
          stroke={LOOP_COLOR}
          strokeWidth="6"
        />
        <LoopInside d={d} loopCount={loop.length} onPicker={onPicker} />
      </g>

      {/* 열차를 타면 선로를 따라 흐르는 점선 */}
      {routeOn && <path className="m-route" d={LOOP_D} />}

      {/* 읽은 만큼 앞으로 간 열차 */}
      {progress && !hideProgress && (
        <g transform={'translate(' + progress.x + ' ' + progress.y + ')'}>
          <title>읽은 만큼 앞으로 가요</title>
          <rect x="-8" y="-8" width="16" height="16" rx="4" fill="#3b3f46" />
          <rect x="-5" y="-5" width="4" height="5" rx="1" fill="#f5c26b" />
          <rect x="1" y="-5" width="4" height="5" rx="1" fill="#f5c26b" />
        </g>
      )}

      {/* 내 순환선 역 (초록 점). 열차를 탔으면 읽을 순서 번호 */}
      <g id="loopStations" style={{ opacity: stationOpacity('loop') }}>
        {loop.map(function (id, i) {
          const x = LOOP_SLOTS[i][0]
          const y = LOOP_SLOTS[i][1]
          const read = d.isRead(id)
          const no = order.indexOf(id)
          const numbered = routeOn && no >= 0 && !read
          return (
            <g
              key={id}
              data-station={id}
              id={'st-loop-' + id}
              onClick={function (e) {
                e.stopPropagation()
                onLoop(id)
              }}
              onMouseEnter={function () {
                showHover(x, y - 16, id)
              }}
              onMouseLeave={function () {
                setHover(null)
              }}
            >
              {selectedId === id && (
                <circle className="m-halo" cx={x} cy={y} r="14" />
              )}
              {selectedId !== id && numbered && (
                <circle className="m-halo still" cx={x} cy={y} r="14" />
              )}
              <g className="m-st">
                {numbered ? (
                  <>
                    <circle
                      cx={x}
                      cy={y}
                      r="9"
                      fill="#191f28"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <text
                      x={x}
                      y={y + 4}
                      textAnchor="middle"
                      style={{
                        fill: '#fff',
                        fontSize: '10px',
                        fontWeight: 800,
                      }}
                    >
                      {no + 1}
                    </text>
                  </>
                ) : (
                  <>
                    <circle
                      cx={x}
                      cy={y}
                      r="6.5"
                      fill={read ? LOOP_COLOR : '#fff'}
                      stroke={LOOP_COLOR}
                      strokeWidth="2.5"
                    />
                    {read && (
                      <text
                        x={x}
                        y={y + 3}
                        textAnchor="middle"
                        style={{
                          fill: '#fff',
                          fontSize: '8px',
                          fontWeight: 800,
                        }}
                      >
                        ✓
                      </text>
                    )}
                  </>
                )}
              </g>
            </g>
          )
        })}
      </g>

      {/* ⇄ 환승역 (그 노선의 내 기사 수) */}
      {CATS.map(function (c) {
        return transfer(
          c.name,
          c.tx,
          c.ty,
          catIds(d, c.name).mine.length,
          false,
        )
      })}
      {transfer('hot', 450, 170, hotMineCount(d), true)}

      {/* 노선·역을 누르면 움직이는 열차 */}
      <path
        ref={streakRef}
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0"
        style={{ pointerEvents: 'none' }}
      />
      <g ref={moverRef} style={{ display: 'none', pointerEvents: 'none' }}>
        <rect
          x="-9"
          y="-9"
          width="18"
          height="18"
          rx="5"
          fill="#191f28"
          stroke="#fff"
          strokeWidth="2"
        />
        <rect x="-6" y="-6" width="5" height="6" rx="1.2" fill="#f5c26b" />
        <rect x="1" y="-6" width="5" height="6" rx="1.2" fill="#f5c26b" />
      </g>

      {/* 마우스를 올리면 기사 제목 */}
      {hover && (
        <text className="m-hover" x={hover.x} y={hover.y} textAnchor="middle">
          {hover.title}
        </text>
      )}
    </svg>
  )
}

// 내 순환선 가운데: 내 순환선 / 내 태그(한 줄에 하나) / 오늘 내 기사 N
function LoopInside({ d, loopCount, onPicker }) {
  if (d.myTags.length === 0) {
    return (
      <>
        <text className="m-label" x="450" y="285" textAnchor="middle">
          내 순환선
        </text>
        <g
          onClick={function (e) {
            e.stopPropagation()
            onPicker()
          }}
        >
          <rect
            x="396"
            y="300"
            width="108"
            height="24"
            rx="12"
            fill={LOOP_COLOR}
          />
          <text
            className="m-small"
            x="450"
            y="316"
            textAnchor="middle"
            style={{ fill: '#fff' }}
          >
            내 태그 고르기
          </text>
        </g>
      </>
    )
  }
  const top = 292 - d.myTags.length * 8
  const pillY = top + 20 + d.myTags.length * 15
  return (
    <>
      <text className="m-label" x="450" y={top} textAnchor="middle">
        내 순환선
      </text>
      {d.myTags.map(function (tag, i) {
        return (
          <text
            key={tag}
            className="m-count"
            x="450"
            y={top + 20 + i * 15}
            textAnchor="middle"
          >
            #{tag}
          </text>
        )
      })}
      <rect
        x="400"
        y={pillY}
        width="100"
        height="23"
        rx="11.5"
        fill="#E8F6F0"
      />
      <text
        className="m-small"
        x="450"
        y={pillY + 16}
        textAnchor="middle"
        style={{ fill: '#0F6E56' }}
      >
        오늘 내 기사 {loopCount}
      </text>
    </>
  )
}
