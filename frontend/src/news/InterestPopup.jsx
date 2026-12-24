import { useEffect, useRef, useState } from 'react'
import { catColor, stationHref } from './util'

const interval = 5
const key = (id) => 'mews.interestPopup.' + id

export function recordArticleOpen(userId, articleId) {
  try {
    const old = JSON.parse(localStorage.getItem(key(userId)) || '{}')
    localStorage.setItem(
      key(userId),
      JSON.stringify({ opens: (old.opens || 0) + 1, articleId }),
    )
  } catch {
    /* Reading still works when storage is unavailable. */
  }
}

// Draw one of the four recommended articles, weighted by its share (tenths of a percent).
export default function InterestPopup({ user, rows, picks, visit, blocked }) {
  const ref = useRef(null)
  const [selection, set] = useState(null)
  useEffect(() => {
    if (
      blocked ||
      selection ||
      !picks.length ||
      document.hidden ||
      document.querySelector('dialog[open]')
    )
      return
    try {
      const state = JSON.parse(localStorage.getItem(key(user.id)) || '{}')
      if (
        !(state.opens >= interval) ||
        rows.some((a) => a.id === state.articleId && !a.read)
      )
        return
      let draw = Math.random() * 1000
      const index = picks.findIndex((a) => (draw -= a.tenths) < 0)
      if (index < 0) return
      localStorage.setItem(
        key(user.id),
        JSON.stringify({ opens: state.opens % interval }),
      )
      set({ article: picks[index], index, visit })
    } catch {
      /* Storage is optional. */
    }
  }, [user.id, blocked, picks, rows, selection, visit])
  useEffect(() => {
    if (selection && !blocked && !ref.current.open) ref.current.showModal()
  }, [selection, blocked])
  if (!selection || blocked) return null
  const a = selection.article
  return (
    <dialog
      ref={ref}
      id="interestPopup"
      aria-labelledby="interestTitle"
      onClose={() => set(null)}
    >
      <article className="feed-tile" style={{ '--cat': catColor(a.category) }}>
        <button
          type="button"
          aria-label="추천 닫기"
          onClick={() => ref.current.close()}
        >
          ×
        </button>
        <a
          className="feed-link"
          href={stationHref(a.id)}
          onClick={(e) => {
            selection.visit(e, selection.index)
            ref.current.close()
          }}
        >
          <span className="tile-category">{a.category}</span>
          <span className="pick-label">
            나를 위한 기사 · 추천 비중 {a.tenths / 10}%
          </span>
          <strong className="feed-title" id="interestTitle">
            {a.title}
          </strong>
          <span className="feed-meta">
            {a.source} · 조회 {a.views}
          </span>
          <span className="pick-arrow">기사 읽기 →</span>
        </a>
      </article>
    </dialog>
  )
}
