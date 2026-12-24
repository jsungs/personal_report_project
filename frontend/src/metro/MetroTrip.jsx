import { catColor } from '../news/util'
import { SymbolRoute } from '../news/Feed'

export function MetroTripBar({ ids, index, href, showMap }) {
  function station(step, label) {
    return index >= 0 && ids[index + step] ? (
      <a href={href(ids[index + step])}>{label}</a>
    ) : (
      <span aria-disabled="true">{label}</span>
    )
  }
  return (
    <nav id="tripNav" aria-label="노선도 기사 이동">
      {station(-1, '← 이전역')}
      <button
        type="button"
        id="tripMap"
        onClick={showMap}
        aria-haspopup="dialog"
      >
        <SymbolRoute />
      </button>
      {station(1, '다음역 →')}
    </nav>
  )
}
export function ArticleNeighbors({ ids, index, href, rows, category }) {
  function neighbor(step, label) {
    const id = index >= 0 ? ids[index + step] : null
    const row = rows.find((item) => item.id === id)
    const style = { '--cat': catColor(row?.category || category) }
    const content = (
      <>
        <b>{label}</b>
        <span>
          {id
            ? row?.title || '기사 보기'
            : step < 0
              ? '첫 기사입니다'
              : '마지막 기사입니다'}
        </span>
      </>
    )
    return id ? (
      <a style={style} href={href(id)}>
        {content}
      </a>
    ) : (
      <div aria-disabled="true" style={style}>
        {content}
      </div>
    )
  }
  return (
    <nav className="article-neighbors" aria-label="기사 순서">
      {neighbor(-1, '← 이전 기사')}
      {neighbor(1, '다음 기사 →')}
    </nav>
  )
}
