import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

const colors = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac']
const HEIGHT = 260
const pad = { left: 40, right: 14, top: 12, bottom: 28 }
const short = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8))
const percent = value => value === null ? '기사 부족' : value.toFixed(1) + '%'

function LineChart({ dates, totals, series }) {
  const box = useRef(null)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const last = dates.length - 1
  const top = Math.max(5, Math.ceil(Math.max(...series.flatMap(s => s.values.map(v => v || 0))) / 5) * 5)
  const x = i => pad.left + i / last * (width - pad.left - pad.right)
  const y = v => HEIGHT - pad.bottom - v / top * (HEIGHT - pad.top - pad.bottom)
  const every = Math.ceil(dates.length / (width < 480 ? 4 : 7))

  // 기사가 부족한 날(null)에서는 선을 끊음
  function path(values) {
    let drawing = false
    return values.map((v, i) => {
      if (v === null) { drawing = false; return '' }
      const command = (drawing ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)
      drawing = true
      return command
    }).join('')
  }
  function move(e) {
    const left = e.currentTarget.getBoundingClientRect().left
    const i = Math.round((e.clientX - left - pad.left) / (width - pad.left - pad.right) * last)
    setHover(Math.min(last, Math.max(0, i)))
  }
  function press(e) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    setHover(h => Math.min(last, Math.max(0, (h ?? last) + step)))
  }

  return (
    <div className="trend-chart" ref={box}>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} role="img" tabIndex={0}
        aria-label="태그별 기사 비율 선 그래프. 좌우 화살표로 날짜를 옮기고, 전체 값은 아래 표에서 볼 수 있습니다."
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}
        onKeyDown={press} onFocus={() => setHover(h => h ?? last)} onBlur={() => setHover(null)}>
        {[0, .5, 1].map(part => <g key={part}>
          <line x1={pad.left} x2={width - pad.right} y1={y(top * part)} y2={y(top * part)} stroke="#e5e7eb" />
          <text x={pad.left - 8} y={y(top * part) + 4} textAnchor="end">{top * part}%</text>
        </g>)}
        {dates.map((date, i) => (last - i) % every === 0 &&
          <text key={date} x={x(i)} y={HEIGHT - 8} textAnchor={i === last ? 'end' : 'middle'}>{short(date)}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={HEIGHT - pad.bottom} stroke="#9aa3b2" />}
        {series.map((s, n) => <g key={s.tag}>
          <path d={path(s.values)} fill="none" stroke={colors[n]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {s.values.map((v, i) => v !== null &&
            (i === hover || (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null) &&
            <circle key={i} cx={x(i)} cy={y(v)} r="4" fill={colors[n]} stroke="white" strokeWidth="2" />)}
        </g>)}
      </svg>
      {hover !== null && (
        <div className="trend-tip" role="status"
          style={x(hover) > width / 2 ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}>
          <b>{short(dates[hover])}</b> · 이날 기사 {totals[hover].toLocaleString('ko-KR')}건
          {series.map((s, n) => <span key={s.tag}>
            <i style={{ background: colors[n] }} />{s.tag}<b>{percent(s.values[hover])}</b>
          </span>)}
        </div>
      )}
    </div>
  )
}

// 뉴스에 많이 나온 태그의 변화 (회원의 관심도는 TagInterest)
export default function TagTrends() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [days, setDays] = useState(14)
  const [sample, setSample] = useState(false)

  useEffect(() => {
    let disposed = false
    setData(null)
    setError('')
    api('/api/admin/tag-trends?sample=' + sample)
      .then(result => { if (!disposed) setData(result) })
      .catch(err => { if (!disposed) setError(err.message) })
    return () => { disposed = true }
  }, [sample])

  const dates = data?.dates.slice(-days) || []
  const totals = data?.totals.slice(-days) || []
  const series = (data?.series || []).map(s => ({ ...s, values: s.values.slice(-days) }))
  const biggest = data?.rising[0]?.change || 1
  return (
    <section id="trends" className="card tag-trends">
      <div className="tag-interest-head">
        <h2>뉴스에 많이 나온 태그</h2>
        <div className="trend-filters">
          <select aria-label="데이터 종류" value={sample ? 'sample' : 'real'} onChange={e => setSample(e.target.value === 'sample')}>
            <option value="real">실제 기사</option>
            <option value="sample">예시 데이터</option>
          </select>
          <select aria-label="그래프 기간" value={days} onChange={e => setDays(Number(e.target.value))}>
            <option value={14}>14일</option>
            <option value={30}>30일</option>
          </select>
        </div>
      </div>
      {sample && <p className="trend-sample" role="status"><b>예시 데이터</b> 화면 시연용으로 만든 숫자이며 실제 기사가 아닙니다.</p>}
      {error && <p className="message" role="alert">{error}</p>}
      {!data && !error && <p>불러오는 중…</p>}
      {data && !series.length && <p>태그가 붙은 기사가 아직 없습니다.</p>}
      {series.length > 0 && <>
        <p>{short(dates[0])}부터 {short(dates.at(-1))}까지 나온 기사 수 기준이며, 회원 관심도와는 다릅니다.</p>
        <div className="trend-grid">
          <div>
            <h3>많이 나온 태그 {series.length}개</h3>
            <p>전체 기사 중 해당 태그가 붙은 기사의 비율 (3일 묶음)</p>
            <ul className="trend-legend">{series.map((s, n) =>
              <li key={s.tag}><i style={{ background: colors[n] }} />{s.tag}</li>)}</ul>
            <LineChart {...{ dates, totals, series }} />
          </div>
          <div>
            <h3>급상승 태그</h3>
            <p>최근 7일과 그 전 7일의 기사 비율 비교</p>
            {!data.rising.length && <p>{data.comparable ? '비율이 뚜렷하게 오른 태그가 없습니다.' : '비교할 기사가 부족합니다.'}</p>}
            <ol className="trend-rising">{data.rising.map(r => (
              <li key={r.tag}>
                <div><b>{r.tag}</b><b>▲ {r.change.toFixed(1)}%p</b></div>
                <i style={{ width: r.change / biggest * 100 + '%' }} />
                <small>{r.previous.toFixed(1)}% → {r.share.toFixed(1)}% · 최근 기사 {r.articles}건</small>
              </li>
            ))}</ol>
          </div>
        </div>
        <details>
          <summary>날짜별 값 표로 보기</summary>
          <div className="table-wrap"><table className="admin-table">
            <thead><tr><th>날짜</th><th>전체 기사</th>{series.map(s => <th key={s.tag}>{s.tag}</th>)}</tr></thead>
            <tbody>{dates.map((date, i) => (
              <tr key={date}><td>{short(date)}</td><td>{totals[i]}건</td>
                {series.map(s => <td key={s.tag}>{percent(s.values[i])}</td>)}</tr>
            )).reverse()}</tbody>
          </table></div>
        </details>
        <details>
          <summary>트렌드는 어떻게 계산하나요?</summary>
          <p>수집한 기사의 발행일과 태그로 계산하며, 회원이 읽은 기록은 쓰지 않습니다. 날마다 기사 수가 달라서 개수 대신 비율로 비교하고, 그날을 포함한 3일 치 기사를 묶어 계산합니다. 3일 동안 기사가 20건보다 적으면 선을 끊습니다. 기사 하나에 태그가 여러 개일 수 있어 비율의 합은 100%를 넘을 수 있습니다. 많이 나온 태그는 최근 30일 기준이고, 급상승 태그는 최근 7일 기사가 10건 이상인 태그 중에서 고릅니다.</p>
        </details>
      </>}
    </section>
  )
}
