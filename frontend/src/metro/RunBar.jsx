import { LINES } from './metroData'

function lineName(name) {
  return name === 'hot' ? '핫이슈' : name + '선'
}

// 위쪽 운행 패널: 제목은 지도에 있으니 '어디쯤인지'와 이동 버튼만
export default function RunBar({ line, ids, index, d, onStep, onCurrent }) {
  function ripple(e) {
    const button = e.currentTarget,
      r = button.getBoundingClientRect(),
      size = Math.max(r.width, r.height)
    const wave = document.createElement('span')
    wave.className = 'ripple'
    wave.style.width = wave.style.height = size + 'px'
    wave.style.left = e.clientX - r.left - size / 2 + 'px'
    wave.style.top = e.clientY - r.top - size / 2 + 'px'
    button.appendChild(wave)
    setTimeout(() => wave.remove(), 520)
  }
  if (!line)
    return (
      <div className="run-bar" style={{ '--run': '#94a3b8' }}>
        <button type="button" className="run prev" disabled>
          <i>◀</i>
          <span>
            <small>이전역</small>
            <b>이전역</b>
          </span>
        </button>
        <div className="run-now">
          <em>노선 선택 전</em>
          <span className="run-msg">
            지도에서 노선이나 역을 눌러 출발하세요
          </span>
        </div>
        <button type="button" className="run next" disabled>
          <span>
            <small>다음역</small>
            <b>—</b>
          </span>
          <i>▶</i>
        </button>
      </div>
    )
  const read = ids.filter((id) => d.isRead(id)).length
  const done = ids.length > 0 && read === ids.length
  let lastRead = -1
  ids.forEach((id, i) => {
    if (d.isRead(id)) lastRead = i
  })
  const last = index === ids.length - 1
  const startAt = lastRead >= 0 ? Math.min(lastRead + 1, ids.length - 1) : 0
  const message =
    index >= 0
      ? index +
        1 +
        '번역' +
        (last ? ' · 종점역' : '') +
        (d.isRead(ids[index]) ? ' · 읽음' : '')
      : done
        ? '완주했어요 · ' + ids.length + '개 역을 모두 읽었어요'
        : lastRead >= 0
          ? lastRead + 1 + '번역까지 읽었어요'
          : ids.length + '개 역 · 출발 전'
  return (
    <div
      className="run-bar"
      style={{ '--run': LINES.find((c) => c.name === line).color }}
    >
      <button
        type="button"
        className="run prev"
        disabled={index <= 0}
        onClick={(e) => {
          ripple(e)
          onStep(-1)
        }}
      >
        <i>◀</i>
        <span>
          <small>이전역</small>
          <b>{index > 0 ? index + '번역' : '출발역'}</b>
        </span>
      </button>
      <div
        className="run-now"
        role="button"
        tabIndex="0"
        onClick={onCurrent}
        onKeyDown={(e) => e.key === 'Enter' && onCurrent()}
      >
        <em>{lineName(line)}</em>
        <span key={line + index} className="run-msg">
          {message}
        </span>
        <span className="run-track" aria-hidden="true">
          {ids.map((id, i) => (
            <span key={id}>
              {i > 0 && (
                <u className={i <= Math.max(index, lastRead) ? 'done' : ''} />
              )}
              <s
                className={i === index ? 'here' : d.isRead(id) ? 'read' : ''}
              />
            </span>
          ))}
          <b>{done ? '🏁' : '⚑'}</b>
        </span>
        <small>
          {read}/{ids.length} 읽음
        </small>
      </div>
      <button
        type="button"
        className={'run next' + (index < 0 && !done ? ' ready' : '')}
        disabled={index >= 0 ? last : done || !ids.length}
        onClick={(e) => {
          ripple(e)
          onStep(1)
        }}
      >
        <span>
          <small>
            {index >= 0
              ? last
                ? '종점'
                : '다음역'
              : done
                ? '도착'
                : lastRead >= 0
                  ? '이어서'
                  : '출발'}
          </small>
          <b>
            {index >= 0
              ? last
                ? '도착'
                : index + 2 + '번역'
              : done
                ? '완주'
                : startAt + 1 + '번역 ▸'}
          </b>
        </span>
        <i>▶</i>
      </button>
    </div>
  )
}
