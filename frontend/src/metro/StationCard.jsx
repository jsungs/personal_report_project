import { useLayoutEffect, useRef } from 'react'
import { lineInfo, myTagText, timeAgo, comma } from './metroData.js'

// =======================================================
// 🚇 역 카드 (동그라미를 누르면 역 근처에 열림)
//  - 기사 제목만 크게 (요약은 상세 화면에서만)
//  - 지하철 표지판: ‹ 이전 기사 | 3 / 6 | 다음 기사 ›
//  - 내 태그 · 출처 · 시간 · 조회수
//  - [기사 보기] [나중에]
// =======================================================

export default function StationCard({
  d,
  card,
  mode,
  saved,
  stageRef,
  onGo,
  onClose,
  onOpen,
  onLater,
}) {
  const cardRef = useRef(null)
  const id = card.ids[card.index]
  const a = d.find(id)
  const info = lineInfo(card.line, mode, '')
  const prev = card.ids[card.index - 1]
  const next = card.ids[card.index + 1]
  const rank = card.line === 'hot' ? ' · ' + (card.index + 1) + '위' : ''

  // 카드를 역 바로 아래(공간이 없으면 위)에 놓기
  useLayoutEffect(
    function () {
      const box = cardRef.current
      const stage = stageRef.current.getBoundingClientRect()
      const station = document.getElementById('st-' + card.line + '-' + id)
      const w = box.offsetWidth
      const h = box.offsetHeight
      let x = (stage.width - w) / 2
      let y = 60
      if (station) {
        const r = station.getBoundingClientRect()
        x = r.left + r.width / 2 - stage.left - w / 2
        y = r.bottom - stage.top + 12
        if (y + h > stage.height - 8) y = r.top - stage.top - h - 12
      }
      x = Math.max(10, Math.min(stage.width - w - 10, x))
      y = Math.max(50, Math.min(stage.height - h - 8, y))
      box.style.left = x + 'px'
      box.style.top = y + 'px'
    },
    [id, card.line],
  )

  const tags = myTagText(a, d.myTags)

  return (
    <div
      id="stationCard"
      data-id={id}
      data-line={card.line}
      ref={cardRef}
      className="metro-card"
    >
      <button type="button" className="metro-x" onClick={onClose} title="닫기">
        ✕
      </button>
      <div className="metro-card-title">
        {d.isRead(id) ? '✓ ' : ''}
        {a.title}
      </div>
      <div className="metro-card-line" style={{ color: info.color }}>
        {info.name}
        {rank}
      </div>

      {/* 지하철 표지판 */}
      <div className="metro-sign" style={{ background: info.color }}>
        <span
          onClick={function () {
            onGo(-1)
          }}
          style={{ opacity: prev ? 1 : 0.55 }}
        >
          ‹ {prev ? d.find(prev)?.title : '시점'}
        </span>
        <strong style={{ borderColor: info.color, color: info.color }}>
          {card.index + 1} / {card.ids.length}
        </strong>
        <span
          onClick={function () {
            onGo(1)
          }}
          style={{ textAlign: 'right', opacity: next ? 1 : 0.55 }}
        >
          {next ? d.find(next)?.title : '종점'} ›
        </span>
      </div>

      {/* 태그 · 출처 · 시간 · 조회수 */}
      <div className="metro-card-info">
        {tags.map(function (t) {
          return (
            <span key={t} className="metro-tag">
              {t}
            </span>
          )
        })}
        <span>{a.source}</span>
        <span>{timeAgo(a.publishedAt)}</span>
        <span>조회 {comma(a.views)}</span>
      </div>

      <div className="metro-card-btns">
        <button
          type="button"
          style={{ background: info.color, color: '#fff' }}
          onClick={onOpen}
        >
          기사 보기
        </button>
        <button
          type="button"
          className="later"
          aria-pressed={saved}
          onClick={function () {
            onLater(id)
          }}
        >
          {saved ? '🔖 저장됨' : '🔖 나중에'}
        </button>
      </div>
    </div>
  )
}
