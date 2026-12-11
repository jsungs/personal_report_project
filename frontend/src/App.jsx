import { useEffect, useState } from 'react'
import { api } from './api.js'
import LoginPage from './components/LoginPage.jsx'
import Header from './components/Header.jsx'
import AdminPage from './components/AdminPage.jsx'
import LoadingPage from './components/LoadingPage.jsx'

function goNews() {
  window.location.replace('/news/index.html')
}

// React는 로그인 화면, 수집 중 광고 화면, 관리자 화면만 담당합니다.
// 뉴스 메인·상세 화면은 public/news 폴더의 HTML/JS가 담당합니다.
export default function App() {
  const [user, setUser] = useState(null)
  const [page, setPage] = useState('checking') // checking, login, loading, admin

  // 처음 열 때 이미 로그인되어 있는지 확인
  useEffect(() => {
    api('/api/me')
      .then((me) => {
        const target = new URLSearchParams(window.location.search).get('page')
        if (target === 'admin' && me.is_admin) {
          setUser(me)
          setPage('admin')
        } else {
          window.location.replace('/news/index.html')
        }
      })
      .catch(() => setPage('login'))
  }, [])

  // 로그인 성공 → 기사 모으는 동안 광고 화면 → 뉴스 메인 화면
  function handleLogin() {
    setPage('loading')
  }

  async function handleLogout() {
    await api('/api/logout', { method: 'POST' })
    window.location.replace('/')
  }

  if (page === 'checking') return null
  if (page === 'login') return <LoginPage onLogin={handleLogin} />
  if (page === 'loading') return <LoadingPage onDone={goNews} />

  return (
    <div className="app">
      <Header user={user} onGoHome={() => window.location.assign('/news/index.html')} onLogout={handleLogout} />
      <AdminPage me={user} />
    </div>
  )
}
