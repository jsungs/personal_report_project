import { useState } from 'react'
import { useData } from '../news/hooks'

export default function Overview({ crawl }) {
  const [scope, set] = useState('real')
  const { data: r, error } = useData(
    '/api/admin/overview?scope=' + scope,
    60000,
  )
  const peak = Math.max(1, ...(r?.hourly || []).map((x) => x.hits))
  return (
    <section id="overview" className="card overview">
      <div className="tag-interest-head">
        <h2>독자와 추천 성과</h2>
        <select
          value={scope}
          aria-label="독자 분석 범위"
          onChange={(e) => set(e.target.value)}
        >
          <option value="real">실제 회원</option>
          <option value="demo">시연 회원</option>
          <option value="all">전체 회원</option>
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {r?.hourly && (
        <>
          <p>열람한 회원 기준 · 최근 30일 · 새 기록부터 집계</p>
          <dl className="admin-stats">
            {[
              ['오늘', r.daily],
              ['7일', r.weekly],
              ['30일', r.monthly],
              ['평균 열람', r.seconds, '초'],
              ['완독률', r.finished, '%'],
            ].map(([k, n, unit]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{n == null ? '—' : n + (unit || '명')}</dd>
              </div>
            ))}
          </dl>
          <h3>시간대별 열람</h3>
          <div className="hour-chart">
            {Array.from({ length: 24 }, (_, i) => {
              const n = r.hourly.find((row) => row.hr === i)?.hits || 0
              return (
                <span
                  key={i}
                  aria-label={i + '시 ' + n + '회'}
                  title={i + '시 ' + n + '회'}
                >
                  <i style={{ height: (80 * n) / peak + 'px' }} />
                  {i % 4 === 0 ? i + '시' : ''}
                </span>
              )
            })}
          </div>
          <h3>모델별 성과</h3>
          {!r.models.length ? (
            <p>아직 추천 노출 기록이 없습니다.</p>
          ) : (
            <div className="metrics-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      '모델',
                      '노출',
                      '클릭',
                      'CTR',
                      '열람 시간',
                      '완독률',
                      '북마크 전환',
                      '평가 화면',
                      'Precision@4',
                      'Recall@4',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.models.map((m) => {
                    const k = r.metrics.find((x) => x.model === m.model)
                    const pct = (n) => (n == null ? '—' : n + '%')
                    return (
                      <tr key={m.model}>
                        <td>{m.model}</td>
                        <td>{m.impressions}</td>
                        <td>{m.clicks}</td>
                        <td>{pct(m.ctr)}</td>
                        <td>{m.dwell == null ? '—' : m.dwell + '초'}</td>
                        <td>{pct(m.finished)}</td>
                        <td>{pct(m.conversion)}</td>
                        <td>{k?.pages || 0}</td>
                        <td>{pct(k?.p4)}</td>
                        <td>{pct(k?.r4)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p>
            추천 목록 상위 4개가 모두 노출된 화면에서 클릭을 기준으로 계산한
            대리 지표입니다. 정밀도는 상위 4개 중 클릭한 비율, 재현율은 화면의
            전체 클릭 중 상위 4개에서 발생한 비율입니다. 클릭 없는 화면은
            재현율에서 제외합니다. 북마크 전환은 노출 후 하루 내 저장한 클릭
            기사 기준입니다.
          </p>
          <details>
            <summary>가입 및 로그인 기록 · 최대 50명</summary>
            <div className="metrics-scroll">
              <table>
                <thead>
                  <tr>
                    <th>회원</th>
                    <th>가입일</th>
                    <th>마지막 로그인</th>
                    <th>누적 실패</th>
                  </tr>
                </thead>
                <tbody>
                  {r.logins.map((x) => (
                    <tr key={x.id}>
                      <td>
                        {x.username}
                        {!!x.is_sample && ' (시연)'}
                      </td>
                      <td>{x.created_at?.slice(0, 10)}</td>
                      <td>{x.last_login?.replace('T', ' ') || '—'}</td>
                      <td>{x.failed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <h3>서버 운영 · 전체</h3>
          {r.quality && (
            <p>
              기사 {r.quality.total}건 중 본문 누락 {r.quality.missing || 0}건 ·
              RSS 발췌 {r.quality.excerpts || 0}건 · 이번 수집 본문 미확인{' '}
              {crawl?.missing || 0}건
            </p>
          )}
          <p>
            API 및 DB 응답 정상 · 이번 수집 저장 {crawl?.saved || 0}건 · 중복{' '}
            {crawl?.duplicates || 0}건 · 오류 {crawl?.errors || 0}건
          </p>
          {['summary', 'backup', 'crawl', 'server'].map((key) => {
            const item = r.service.find((x) => x.kind === key)
            return (
              <p key={key}>
                <b>
                  {
                    {
                      summary: 'AI 요약',
                      backup: 'DB 백업',
                      crawl: '수집 작업',
                      server: '서버 오류',
                    }[key]
                  }
                </b>
                　
                {!item
                  ? '집계 전'
                  : (key === 'server'
                      ? item.attempts + '건'
                      : item.successes +
                        '/' +
                        item.attempts +
                        '회 성공 · ' +
                        Math.round((item.successes * 100) / item.attempts) +
                        '% · 평균 ' +
                        item.ms +
                        'ms') +
                    ' · ' +
                    item.last_run.replace('T', ' ')}
              </p>
            )
          })}
        </>
      )}
    </section>
  )
}
