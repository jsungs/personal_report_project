import { useState } from 'react'
import { api, useData } from './hooks'
import { stationHref, catColor } from './util'

export function Hide({ article, refresh }) {
  const [busy, set] = useState(false)
  const [error, say] = useState('')
  async function hide() {
    set(true)
    try {
      await api('/api/me/hidden/' + article.id, { method: 'PUT' })
      refresh()
    } catch (e) {
      say(e.message)
    } finally {
      set(false)
    }
  }
  return (
    <button
      className="dismiss-news"
      disabled={busy}
      onClick={hide}
      aria-label={article.title + ' 관심 없음'}
    >
      {error || '관심 없음'}
    </button>
  )
}

export function Resume({ rev }) {
  const { data } = useData('/api/me/report', 0, undefined, rev)
  const item = data?.resume
  return item ? (
    <a
      className="resume-link"
      href={stationHref(item.id) + '&resume=' + item.completion}
    >
      <b>이어 읽기 · {item.completion}%</b>
      <span>{item.title}</span>
    </a>
  ) : null
}

export function Report({ user, rev, refresh }) {
  const { data: r, error } = useData('/api/me/report', 0, undefined, rev)
  const [message, say] = useState('')
  async function update(id) {
    if (
      !id &&
      !confirm(
        '열람 기록과 추천 이력, 관심 없음 및 학습한 분야를 삭제할까요? 선택한 태그와 북마크는 유지됩니다.',
      )
    )
      return
    try {
      await api('/api/me/' + (id ? 'hidden/' + id : 'learning'), {
        method: 'DELETE',
      })
      if (!id) {
        try {
          for (const prefix of ['mews.read.', 'mews.interestPopup.'])
            localStorage.removeItem(prefix + user.id)
        } catch {}
      }
      say(id ? '추천 대상에 다시 포함됩니다.' : '학습 기록을 초기화했습니다.')
      refresh()
    } catch (e) {
      say(e.message)
    }
  }
  if (!r) return <p role="status">{error || '리포트 확인 중…'}</p>
  if (!r.days) return null
  const change = r.week_now - r.week_before
  const max = Math.max(1, ...r.days.map((x) => x.hits))
  return (
    <section className="box reader-report">
      <h2>나의 독서 리포트</h2>
      <p>
        새 측정 시작 이후 · 본문을 5초 이상 보고 90% 이상 내려가면 완독으로
        집계합니다.
      </p>
      <div className="report-grid">
        {[
          ['열람', r.opens + '회'],
          [
            '독서 시간',
            Math.floor(r.seconds / 60) + '분 ' + (r.seconds % 60) + '초',
          ],
          ['완독률', r.finished == null ? '—' : r.finished + '%'],
          [
            '최근 7일',
            r.week_now + '회 · ' + (change > 0 ? '+' : '') + change + '회',
          ],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <p>최근 7일의 변화는 직전 7일과 비교합니다.</p>
      <h3>많이 읽은 태그</h3>
      <p>
        {r.tags.map((t) => '#' + t.name + ' ' + t.hits + '회').join(' · ') ||
          '열람 기록이 없습니다.'}
      </p>
      <details>
        <summary>날짜별 관심 분야 · 최근 30일</summary>
        {r.days.map((x) => (
          <div className="day-bar" key={x.day + x.category}>
            <span>
              {x.day} {x.category}
            </span>
            <i
              style={{
                background: catColor(x.category),
                width: (100 * x.hits) / max + '%',
              }}
            />
            {x.hits}회
          </div>
        ))}
      </details>
      <details>
        <summary>관심 없음 · {r.hidden.length}건</summary>
        {r.hidden.map((a) => (
          <p key={a.id}>
            {a.title} <button onClick={() => update(a.id)}>취소</button>
          </p>
        ))}
      </details>
      <button className="btn-gray" onClick={() => update()}>
        학습 기록 초기화
      </button>
      <span role="status">{message}</span>
    </section>
  )
}
