import { useLayoutEffect, useRef } from 'react'
import { shortText, timeAgo, comma } from './metroData'
import { catColor } from '../news/util'

export default function StationCard({
  d,
  card,
  options,
  onTransfer,
  error,
  saved,
  onGo,
  onClose,
  onOpen,
  onLater,
}) {
  const ref = useRef(null)
  const id = card.ids[card.index]
  const article = d.find(id)

  const prev = d.find(card.ids[card.index - 1])
  const next = d.find(card.ids[card.index + 1])
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      id="stationCard"
      className="metro-card"
      data-id={id}
      data-line={card.line}
      style={{ '--cat': catColor(article.category) }}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      aria-labelledby="stationTitle"
    >
      <header className="station-face">
        <button
          type="button"
          className="metro-x"
          aria-label="기사 창 닫기"
          onClick={onClose}
        >
          ×
        </button>
        <div className="metro-card-line">
          <b>{article.category}</b>
          {card.line === 'hot'
            ? '핫이슈 ' + (card.index + 1) + '위'
            : card.index + 1 + '번역'}
        </div>
        <h2
          className="metro-card-title"
          id="stationTitle"
          aria-label={article.title}
        >
          {shortText(article.title, 22)}
        </h2>
        <div className="metro-card-info">
          {article.source} · {timeAgo(article.publishedAt)} · 조회{' '}
          {comma(article.views)}
        </div>
      </header>
      <div className="station-body">
        {article.tags.length > 0 && (
          <div className="station-tags">
            {article.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
        )}
        {options.length > 0 && (
          <section className="transfer-options">
            <h3>⇄ 환승 기사</h3>
            {options.map((stop) => (
              <button
                key={stop.key}
                onClick={() => onTransfer(stop)}
                style={{ '--destination': catColor(d.find(stop.id).category) }}
              >
                <strong>
                  {stop.name === 'hot' ? '핫이슈' : stop.name} {stop.index + 1}
                  번 · {stop.reason}
                </strong>
                <span>{shortText(d.find(stop.id).title, 28)}</span>
              </button>
            ))}
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="station-nav">
          <button
            type="button"
            disabled={!prev}
            title={prev?.title}
            onClick={() => onGo(-1)}
          >
            ← 이전역
          </button>
          <strong>
            {card.index + 1} / {card.ids.length}
          </strong>
          <button
            type="button"
            disabled={!next}
            title={next?.title}
            onClick={() => onGo(1)}
          >
            다음역 →
          </button>
        </div>
        <div className="metro-card-btns">
          <button type="button" onClick={onOpen}>
            기사 보기
          </button>
          <button
            type="button"
            className="later"
            aria-pressed={saved}
            onClick={() => onLater(id)}
          >
            {saved ? '★ 북마크 해제' : '☆ 북마크'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
