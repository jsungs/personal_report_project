import { useLayoutEffect, useRef, useState } from 'react'
import { timeAgo, comma, shortText } from './metroData'
import { catColor } from '../news/util'
import { useData } from '../news/hooks'

export const RIBBON = (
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
)
const PAPER = (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </svg>
)

// 미리 만든 요약(prepared)이나 저장된 요약이 있으면 바로 보여 주고, 없으면 버튼으로 만든다.
function CardSummary({ id, prepared }) {
  const [expanded, expand] = useState(false)
  const [attempt, retry] = useState(0)
  const path = '/api/articles/' + id + '/summary'
  const cached = useData(path)
  const generated = useData(attempt ? path : null, 0, {}, attempt)
  const text = generated.data?.summary || cached.data?.summary || prepared
  const lines = text?.split('\n') || []
  const pending = attempt && !text && !generated.error
  function request() {
    expand(true)
    retry((n) => n + 1)
  }
  if (!text && !attempt)
    return (
      <button type="button" className="summary-open" onClick={request}>
        ✦ AI 요약 보기
      </button>
    )
  return (
    <section className="station-summary" aria-live="polite">
      <h3>
        AI 핵심 요약
        {lines.length > 2 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? '접기' : '3줄 전체 보기'}
          </button>
        )}
      </h3>
      {text ? (
        <ol
          className={
            expanded || lines.length <= 2 ? undefined : 'summary-preview'
          }
        >
          {lines.slice(0, expanded ? 3 : 2).map((line, i) => (
            <li key={i}>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      ) : pending ? (
        <p className="loading">
          요약을 준비하고 있어요
          <progress />
        </p>
      ) : (
        <p>
          {generated.error}{' '}
          <button type="button" onClick={request}>
            다시 시도
          </button>
        </p>
      )}
    </section>
  )
}

export default function StationCard({
  d,
  card,
  options,
  onTransfer,
  error,
  saved,
  summary,
  onGo,
  onClose,
  onOpen,
  onLater,
}) {
  const id = card.ids[card.index]
  const article = d.find(id)
  const color = catColor(article.category)
  const last = card.index === card.ids.length - 1
  const mine = article.tags.some((t) => d.myTags.includes(t))
  const read = d.isRead(id)
  const shared = options.map((stop) => stop.reason.split(' ↔ ')[0])
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      id="stationCard"
      className="metro-card"
      data-id={id}
      data-line={card.line}
      style={{
        '--cat': catColor(article.category),
        '--face': color,
      }}
      aria-labelledby="stationTitle"
    >
      <div className="station-scroll">
        <header className="station-face">
          <button
            type="button"
            className="metro-x"
            aria-label="기사 창 닫기"
            onClick={onClose}
          >
            ✕
          </button>
          <div className="metro-card-line">
            <b>
              {card.line === 'hot'
                ? '핫이슈 ' + (card.index + 1) + '위'
                : card.line +
                  '선 ' +
                  (card.index + 1) +
                  ' / ' +
                  card.ids.length +
                  (last ? ' · 종점역' : '')}
            </b>
            {mine && <span className="mine">★ 내 태그 기사</span>}
            <span className={read ? '' : 'unread'}>
              {read ? '✓ 읽음' : '안 읽음'}
            </span>
            {saved && (
              <span className="saved">
                {RIBBON}
                북마크됨
              </span>
            )}
          </div>
          <h2
            className="metro-card-title"
            id="stationTitle"
            aria-label={article.title}
          >
            {shortText(article.title, 22)}
          </h2>
          <div className="metro-card-info">
            {article.source} · 약 {article.minutes || 1}분 ·{' '}
            {timeAgo(article.publishedAt)} · 조회 {comma(article.views)}
          </div>
        </header>
        <div className="station-body">
          {article.bodyState === 'missing' ||
          article.bodyState === 'excerpt' ? (
            <p className="body-notice">
              {article.bodyState === 'excerpt'
                ? '기사 일부만 제공됩니다.'
                : '본문을 받지 못했습니다.'}{' '}
              전체 내용은 원문에서 확인하세요.
            </p>
          ) : (
            <CardSummary id={id} prepared={summary} />
          )}
          {article.tags.length > 0 && (
            <div className="station-tags">
              {article.tags.map((t) => (
                <span
                  key={t}
                  className={
                    (d.myTags.includes(t) ? 'mine ' : '') +
                    (shared.includes(t) ? 'shared' : '')
                  }
                >
                  {shared.includes(t) ? '⇄ ' : ''}#{t}
                </span>
              ))}
            </div>
          )}
          {options.length > 0 && (
            <section className="transfer-options" aria-label="환승 기사">
              {options.map((stop) => (
                <button
                  key={stop.key}
                  onClick={() => onTransfer(stop)}
                  style={{
                    '--destination':
                      stop.name === 'hot'
                        ? catColor(d.find(stop.id).category)
                        : catColor(stop.name),
                  }}
                >
                  <strong>
                    ⇄ <em>#{stop.reason}</em>
                    <b>
                      {stop.name === 'hot' ? '핫이슈선' : stop.name + '선'}{' '}
                      {stop.index + 1}번역
                    </b>
                    →
                  </strong>
                  <span>{d.find(stop.id).title}</span>
                </button>
              ))}
            </section>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      <div className="station-actions">
        <div className="station-nav">
          <button
            type="button"
            className="go-prev"
            disabled={card.index === 0}
            onClick={() => onGo(-1)}
          >
            <i>◀</i>이전역
          </button>
          <button
            type="button"
            className="go-next"
            disabled={last}
            onClick={() => onGo(1)}
          >
            {last ? '종점역이에요' : '다음역'}
            <i>▶</i>
          </button>
        </div>
        <div className="metro-card-btns">
          <button type="button" className="read-btn" onClick={onOpen}>
            {PAPER}
            기사 보기
          </button>
          <button
            type="button"
            className="later"
            aria-pressed={saved}
            onClick={() => onLater(id)}
          >
            {RIBBON}
            {saved ? '북마크됨' : '북마크'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
