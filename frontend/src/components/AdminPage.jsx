import Overview from './Overview'
import TagManager from './TagManager.jsx'
import AdminArticles from './AdminArticles.jsx'
import TagInterest from './TagInterest.jsx'
import TagTrends from './TagTrends.jsx'
import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 관리자 페이지: 사용자 추가, 아이디/비밀번호/관리자 여부 수정, 삭제
function UserRow({ user, me, onSaved }) {
  const [username, setUsername] = useState(user.username)
  const [password, setPassword] = useState('')
  const [isAdmin, setIsAdmin] = useState(Boolean(user.is_admin))

  async function save() {
    try {
      await api('/api/admin/users/' + user.id, {
        method: 'PUT',
        body: { username, password, is_admin: isAdmin },
      })
      setPassword('')
      onSaved('저장했어요.')
    } catch (err) {
      onSaved(err.message)
    }
  }

  async function remove() {
    if (!window.confirm(user.username + ' 계정을 삭제할까요?')) return
    try {
      await api('/api/admin/users/' + user.id, { method: 'DELETE' })
      onSaved('삭제했어요.')
    } catch (err) {
      onSaved(err.message)
    }
  }

  return (
    <tr>
      <td>{user.id}</td>
      <td>
        <input value={username} onChange={(e) => setUsername(e.target.value)} aria-label="아이디" />
      </td>
      <td>
        <input type="password" placeholder="변경 시만 입력" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="비밀번호" />
      </td>
      <td>
        <input type="checkbox" disabled={me.id === user.id} checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} aria-label="관리자" />
      </td>
      <td className="admin-actions">
        <button type="button" className="btn outline small" onClick={save}>
          저장
        </button>
        {me.id !== user.id && (
          <button type="button" className="btn ghost small" onClick={remove}>
            삭제
          </button>
        )}
      </td>
    </tr>
  )
}

export default function AdminPage({ me }) {
  const [users, setUsers] = useState([])
  const [message, setMessage] = useState('')
  const [newName, setNewName] = useState('')
  const [newPw, setNewPw] = useState('')
  const [newAdmin, setNewAdmin] = useState(false)
  const [stats, setStats] = useState({})
  const [revision, setRevision] = useState(0)
  const [crawlStatus, setCrawlStatus] = useState(null)

  function load() {
    api('/api/admin/users').then(setUsers).catch((err) => setMessage(err.message))
    setRevision(value => value + 1)
  }

  useEffect(load, [])
  useEffect(() => {
    let disposed = false
    async function updateStats() {
      if (document.hidden) return
      try {
        const next = await api('/api/admin/stats')
        if (!disposed) setStats(next)
      } catch (err) {
        if (!disposed) setMessage(err.message)
      }
    }
    updateStats()
    const timer = setInterval(updateStats, 30000)
    document.addEventListener('visibilitychange', updateStats)
    return () => {
      disposed = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', updateStats)
    }
  }, [revision])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 4500)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    let wasRunning = false
    async function checkCrawl() {
      try {
        const status = await api('/api/crawl/status')
        setCrawlStatus(status)
        if (wasRunning && !status.running) load()
        wasRunning = status.running
      } catch { }
    }
    checkCrawl()
    const timer = setInterval(checkCrawl, 3000)
    return () => clearInterval(timer)
  }, [])

  async function startCrawl() {
    try {
      await api('/api/crawl/start', {method: 'POST'})
      setMessage('기사 수집을 시작했어요. 단어로 태그를 못 찾은 기사는 Ollama가 켜져 있으면 LLM이 분류해요.')
    } catch (err) { setMessage(err.message) }
  }

  function afterChange(text) {
    setMessage(text)
    load()
  }

  async function addUser(e) {
    e.preventDefault()
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: { username: newName, password: newPw, is_admin: newAdmin },
      })
      setNewName('')
      setNewPw('')
      setNewAdmin(false)
      afterChange('사용자를 추가했어요.')
    } catch (err) {
      setMessage(err.message)
    }
  }

  async function removeArticle(id) {
    if (!window.confirm('기사와 해당 북마크를 삭제할까요?')) return
    try {
      await api('/api/admin/articles/' + id, { method: 'DELETE' })
      afterChange('기사를 삭제했어요.')
    } catch (err) { setMessage(err.message) }
  }

  return (
    <main className="admin">
      <div className="admin-heading">
        <h1>관리자 모드</h1>
        <nav aria-label="관리 바로가기">
          <a href="#overview">성과</a><a href="#analysis">회원 관심도</a><a href="#trends">뉴스 트렌드</a><a href="#tags">관심 태그</a><a href="#members">사용자</a><a href="#articles">기사</a>
        </nav>
      </div>
      <dl className="admin-stats">
        {[
          ['users','사용자','명'], ['articles','기사','건'], ['user_scraps','북마크','건'],
          ['tag_users','관심 태그 설정','명'], ['untagged','태그 없는 기사','건']
        ].map(([key, label, unit]) => (
          <div key={key} className="card"><dt>{label}</dt>
            <dd>{stats[key]?.toLocaleString('ko-KR') ?? '–'}<small>{unit}</small></dd>
          </div>
        ))}
      </dl>
      {message && <p role="status" className="admin-notice">{message}</p>}
      <Overview crawl={crawlStatus}/>
      <TagInterest />
      <TagTrends />
      <TagManager />
      <h2 id="members">사용자 관리</h2>
      <div className="table-wrap card">
        <table className="admin-table">
          <thead>
            <tr>
              <th>번호</th>
              <th>아이디</th>
              <th>새 비밀번호</th>
              <th>관리자</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow key={u.id + u.username + u.is_admin} user={u} me={me} onSaved={afterChange} />
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={addUser} className="admin-add card">
        <h3>새 사용자 추가</h3>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="아이디" aria-label="새 아이디" />
        <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="비밀번호" aria-label="새 비밀번호" />
        <label className="check">
          <input type="checkbox" checked={newAdmin} onChange={(e) => setNewAdmin(e.target.checked)} />
          관리자
        </label>
        <button type="submit" className="btn primary">
          추가
        </button>
      </form>
      <h2 id="articles">기사 관리</h2>
      <div className="card crawl-tools">
        <button className="btn primary" disabled={crawlStatus?.running} onClick={startCrawl}>{crawlStatus?.running ? '수집 중…' : '기사 수집 시작'}</button>
        <p>{crawlStatus?.message || '대기 중'} {crawlStatus?.total ? `(${crawlStatus.done}/${crawlStatus.total})` : ''}</p>
      </div>
      <AdminArticles revision={revision} running={!!crawlStatus?.running} onRemove={removeArticle} />
    </main>
  )
}
