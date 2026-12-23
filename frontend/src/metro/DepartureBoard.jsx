import { useRef, useLayoutEffect } from 'react'
import { catColor } from '../news/util'

export default function DepartureBoard({
  article,
  rank,
  count,
  onSelect,
  paused,
}) {
  const screen = useRef(null)
  useLayoutEffect(() => {
    if (!article) return
    const box = screen.current
    function measure() {
      const overflow = Math.max(
        0,
        box.firstElementChild.scrollWidth - box.clientWidth,
      )
      box.style.setProperty('--travel', -overflow + 'px')
    }
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    measure()
    return () => observer.disconnect()
  }, [article])
  return (
    <button
      type="button"
      className="metro-board departure"
      disabled={!article || paused}
      onClick={onSelect}
      aria-label={
        article ? '핫이슈 ' + (rank + 1) + '위 ' + article.title : '핫이슈 없음'
      }
    >
      <span className="departure-rank">
        핫이슈 <b>{String(rank + 1).padStart(2, '0')}</b>
      </span>
      {article && (
        <span
          className="departure-category"
          style={{ '--cat': catColor(article.category) }}
        >
          {article.category}
        </span>
      )}
      <span className="departure-screen" ref={screen}>
        <span key={article?.id} className="departure-headline">
          {Array.from(article?.title || '등록된 기사가 없습니다.').map(
            (ch, i) => (
              <span key={i} style={{ '--delay': Math.min(i, 24) * 17 + 'ms' }}>
                {ch}
              </span>
            ),
          )}
        </span>
      </span>
      <span className="departure-dots">
        {Array.from({ length: count }, (_, i) => (
          <i key={i} className={i === rank ? 'active' : ''} />
        ))}
      </span>
    </button>
  )
}
