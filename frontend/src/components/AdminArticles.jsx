import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

const colors = {
  전체: '#64748b', 정치: 'var(--category-politics)', 사회: 'var(--category-society)',
  경제: 'var(--category-economy)', 문화: 'var(--category-culture)',
}

function Pagination({ page, pages, onMove }) {
  const start = Math.max(1, Math.min(page - 2, pages - 4))
  const numbers = Array.from({ length: Math.min(pages, 5) }, (_, i) => start + i)
  return (
    <nav className="admin-pages" aria-label="기사 목록 페이지">
      <button disabled={page === 1} onClick={() => onMove(1)} aria-label="첫 페이지">«</button>
      <button disabled={page === 1} onClick={() => onMove(page - 1)}>이전</button>
      {numbers.map(n => (
        <button key={n} aria-current={n === page ? 'page' : undefined} onClick={() => onMove(n)}>{n}</button>
      ))}
      <button disabled={page === pages} onClick={() => onMove(page + 1)}>다음</button>
      <button disabled={page === pages} onClick={() => onMove(pages)} aria-label="마지막 페이지">»</button>
    </nav>
  )
}

export default function AdminArticles({ revision, running, onRemove }) {
  const [category, setCategory] = useState('전체')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const section = useRef(null)
  const query = new URLSearchParams({ page, category: category === '전체' ? '' : category, q: search.trim() }).toString()
  const current = result?.query === query ? result : null

  useEffect(() => {
    let disposed = false
    let busy = false
    async function load() {
      if (busy || document.hidden) return
      busy = true
      try {
        const data = await api('/api/admin/articles?' + query)
        if (disposed) return
        setError('')
        if (page !== data.page) setPage(data.page)
        else setResult({ ...data, query })
      } catch (err) {
        if (!disposed) setError(err.message)
      } finally { busy = false }
    }
    setError('')
    const first = setTimeout(load, search.trim() ? 220 : 0)
    const timer = setInterval(load, running ? 5000 : 30000)
    document.addEventListener('visibilitychange', load)
    return () => {
      disposed = true
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [query, page, search, running, revision])

  function move(n) {
    if (n === page) return
    setPage(n)
    section.current.scrollIntoView({ block: 'start' })
  }

  return (
    <section className="admin-articles" ref={section} style={{ '--accent': colors[category] }} aria-label="기사 목록">
      <div className="card article-filters">
        <div className="story-row" role="group" aria-label="기사 카테고리">
          {Object.entries(colors).map(([name, color]) => (
            <button key={name} type="button" aria-pressed={category === name}
              className={'story-btn' + (category === name ? ' active' : '')}
              onClick={() => { setCategory(name); setPage(1) }}>
              <span className="story-circle" style={{ '--cat': color }} aria-hidden="true">{name[0]}</span>
              {name}
            </button>
          ))}
        </div>
        <input className="admin-search" type="search" aria-label="기사 제목 검색" maxLength={300}
          placeholder="기사 제목 검색" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
      </div>
      <div className="article-count" role="status">
        <h3>{category} 기사 {current && <span>{current.total.toLocaleString('ko-KR')}건</span>}</h3>
        {current && <span>최신순 · {current.page} / {current.pages} 페이지</span>}
      </div>
      {error && <p className="message" role="alert">{error}</p>}
      {!current && !error && <p className="card empty">기사를 불러오는 중…</p>}
      {current && (current.items.length ? <>
        <div className="card article-rows">
          <table className="admin-table article-table">
            <thead><tr><th>번호</th><th>분류</th><th>제목</th><th>출처</th><th>발행일</th><th>조회수</th><th>관리</th></tr></thead>
            <tbody>{current.items.map(a => (
              <tr key={a.id} style={{ '--accent': colors[a.category] || colors.전체 }}>
                <td className="article-number">{a.id}</td>
                <td><span className="admin-category">{a.category}</span></td>
                <td className="col-title"><a href={'/news/detail.html?id=' + a.id}>{a.title}</a></td>
                <td className="article-source">{a.source}</td>
                <td><time dateTime={a.publishedAt}>{a.publishedAt.slice(0, 10)}</time></td>
                <td className="article-views">{a.views.toLocaleString('ko-KR')}</td>
                <td className="article-remove"><button className="btn ghost small" onClick={() => onRemove(a.id)}>삭제</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <Pagination page={current.page} pages={current.pages} onMove={move} />
      </> : <p className="card empty">표시할 기사가 없습니다.</p>)}
    </section>
  )
}
