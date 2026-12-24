import { useRef, useLayoutEffect } from 'react'

// 안내 전광판: 핫이슈선과 겹치지 않게 '지금 필요한 안내'를 번갈아 보여 줌
export default function DepartureBoard({ items, rank, onSelect, paused }) {
  const screen = useRef(null)
  const item = items[rank]
  useLayoutEffect(() => {
    if (!item) return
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
  }, [item?.text])
  return (
    <button
      type="button"
      className="metro-board departure"
      disabled={!item || paused}
      onClick={() => onSelect(item)}
      aria-label={item ? item.tag + ' ' + item.text : '안내 없음'}
    >
      <span className="departure-rank">{item?.tag}</span>
      <span className="departure-screen" ref={screen}>
        <span key={item?.text} className="departure-headline">
          {Array.from(item?.text || '등록된 기사가 없습니다.').map((ch, i) => (
            <span key={i} style={{ '--delay': Math.min(i, 24) * 17 + 'ms' }}>
              {ch}
            </span>
          ))}
        </span>
      </span>
      <span className="departure-dots">
        {items.map((_, i) => (
          <i key={i} className={i === rank ? 'active' : ''} />
        ))}
      </span>
    </button>
  )
}
