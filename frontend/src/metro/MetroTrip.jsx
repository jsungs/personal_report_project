import { SymbolRoute } from '../news/Feed'

export function MetroTripBar({ ids, index, href, back }) {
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
      <a id="tripMap" href={back}>
        <SymbolRoute />
      </a>
      {station(1, '다음역 →')}
    </nav>
  )
}
export function MetroNextStation({ ids, index, href, back, rows }) {
  const next = ids[index + 1]
  return (
    <a className="metro-next" href={next ? href(next) : back}>
      <b>{next ? '다음 역은 ▶' : '종점입니다'}</b>
      <span>
        {next
          ? rows.find((a) => a.id === next)?.title || '다음 기사'
          : '노선도로 돌아가기'}
      </span>
    </a>
  )
}
