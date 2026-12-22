import { useEffect, useState } from 'react'
import { api } from './api.js'
import Header from './components/Header.jsx'
import AdminPage from './components/AdminPage.jsx'

function goNews() {
  window.location.replace('/news/index.html')
}

// 뉴스 메인·상세 화면은 src/news 폴더의 React 컴포넌트가 담당합니다.
export default function App() {
  const [user, setUser] = useState(null)
  const [page, setPage] = useState('checking') // checking, admin

  useEffect(() => {
    const target = new URLSearchParams(location.search).get('page')
    if (target === 'login' || target === 'signup') {
      window.location.replace('/news/index.html?auth=' + target)
      return
    }
    if (!['admin','briefing'].includes(target)) {
      goNews()
      return
    }
    api('/api/me').then(me => {
      setUser(me)
      if (target === 'admin' && me.is_admin) setPage('admin')
      else if (target === 'briefing') window.location.replace('/news/index.html#metro')
      else goNews()
    }).catch(() => window.location.replace('/news/index.html?auth=login'))
  }, [])

  async function handleLogout() {
    await api('/api/logout', { method: 'POST' })
    window.location.replace('/')
  }

  if (page === 'checking') return null

  return (
    <div className="app">
      <Header user={user} onGoHome={() => window.location.assign('/news/index.html')} onLogout={handleLogout} />
      <AdminPage me={user} />
    </div>
  )
}
