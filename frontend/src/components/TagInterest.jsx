import { useEffect, useState } from 'react'
import { api } from '../api.js'

const periods = [
  [7, '최근 7일'],
  [30, '최근 30일'],
  [0, '전체 기간'],
]
const TOP = 10

// 회원들의 열람과 북마크로 계산한 태그별 관심도 순위
export default function TagInterest() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  const [scope, setScope] = useState('real')
  const sample = scope === 'sample'

  useEffect(() => {
    let disposed = false
    setError('')
    setData(null)
    api(
      '/api/admin/tag-interest?days=' +
        days +
        (sample ? '&sample=true' : '&scope=' + scope),
    )
      .then((result) => {
        if (!disposed) setData(result)
      })
      .catch((err) => {
        if (!disposed) setError(err.message)
      })
    return () => {
      disposed = true
    }
  }, [days, scope])

  const items = data?.items || []
  const max = items[0]?.share || 1
  return (
    <section id="analysis" className="card tag-interest">
      <div className="tag-interest-head">
        <h2>회원 관심 태그 순위</h2>
        <div className="trend-filters">
          <select
            aria-label="회원 기록 종류"
            value={scope}
            onChange={(e) => {
              setAll(false)
              setScope(e.target.value)
            }}
          >
            <option value="real">실제 회원</option>
            <option value="demo">시연 회원</option>
            <option value="all">전체 회원</option>
            <option value="sample">예시 데이터</option>
          </select>
          <select
            aria-label="분석 기간"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {periods.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {sample && (
        <p className="trend-sample" role="status">
          <b>예시 데이터</b> 화면 시연용으로 만든 숫자이며 실제 회원 기록이
          아닙니다.
        </p>
      )}
      {error && (
        <p className="message" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p>불러오는 중…</p>}
      {data && !items.length && (
        <p>
          이 기간에 태그가 붙은 기사를 3개 이상 읽거나 저장한 회원이 없습니다.
        </p>
      )}
      {items.length > 0 && (
        <>
          <p role="status">
            회원 {data.members.toLocaleString('ko-KR')}명의 관심이 각 태그에
            평균 몇 % 쏠려 있는지 보여 줍니다. 모든 태그를 더하면 100%입니다.
          </p>
          <ol className="interest-chart">
            {(all ? items : items.slice(0, TOP)).map((row, i) => (
              <li key={row.tag}>
                <span className="interest-name">
                  <small>{i + 1}</small>
                  {row.tag}
                </span>
                <span className="interest-track">
                  <i style={{ width: (row.share / max) * 100 + '%' }} />
                </span>
                <b>{row.share.toFixed(1)}%</b>
                <small className="interest-detail">
                  회원 {row.members}명 · 열람 {row.reads}회 · 북마크 {row.saves}
                  건
                </small>
              </li>
            ))}
          </ol>
          {items.length > TOP && (
            <button
              type="button"
              className="btn outline small"
              onClick={() => setAll(!all)}
            >
              {all
                ? '상위 ' + TOP + '개만 보기'
                : '전체 ' + items.length + '개 보기'}
            </button>
          )}
          <details>
            <summary>전체 값 표로 보기</summary>
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>순위</th>
                    <th>태그</th>
                    <th>관심도</th>
                    <th>관심 회원</th>
                    <th>열람</th>
                    <th>열람당 시간</th>
                    <th>북마크</th>
                    <th>태그 선택 회원</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, i) => (
                    <tr key={row.tag}>
                      <td>{i + 1}</td>
                      <td className="tag-name">{row.tag}</td>
                      <td>{row.share.toFixed(1)}%</td>
                      <td>{row.members}명</td>
                      <td>{row.reads}회</td>
                      <td>
                        {row.reads
                          ? Math.round(row.seconds / row.reads) + '초'
                          : '–'}
                      </td>
                      <td>{row.saves}건</td>
                      <td>{row.selected}명</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      <details>
        <summary>관심도는 어떻게 계산하나요?</summary>
        <p>
          기사마다 열람 0.3점, 읽은 시간 45초당 1점(최대 2점), 재열람당
          0.25점(최대 3회), 완독 진도 최대 1점, 북마크 3점을 더하고 기사에 붙은 태그 수로 나눕니다.
          열람은 7일, 북마크는 21일마다 점수가 절반으로 줄어듭니다. 이렇게 나온
          점수를 회원마다 합이 100%가 되게 바꾼 뒤 전체 회원의 평균을 냅니다.
          그래서 기사를 많이 읽은 회원도 한 명으로만 반영됩니다. 태그가 붙은
          기사를 3개 이상 읽거나 저장한 회원만 계산에 넣습니다. 태그가 여러 개인
          기사의 열람과 북마크 수는 각 태그에 모두 집계합니다.
        </p>
      </details>
    </section>
  )
}
