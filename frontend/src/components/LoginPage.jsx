import { useState } from 'react'
import { api } from '../api.js'

// 로그인과 회원가입을 한 화면에서 전환
export default function LoginPage({ onLogin }) {
  const [mode, setMode] = useState(new URLSearchParams(location.search).get('page') === 'signup' ? 'signup' : 'login') // login 또는 signup
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')

  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (mode === 'signup') {
        await api('/api/signup', { method: 'POST', body: { username, password } })
        setMode('login')
      }
      await api('/api/login', { method: 'POST', body: { username, password } })
      onLogin(mode === 'signup')
    } catch (err) {
      setMessage(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <section className="login-brand">
        <span className="logo">
          <span className="logo-mark" aria-hidden="true">M</span>
          MyNews
        </span>
        <div>
          <h1 className="login-headline">관심 주제에 맞는 뉴스, 한 화면에.</h1>
          <ul className="login-points">
            <li>정치·사회·경제·문화 뉴스를 한곳에</li>
            <li>관심 태그 5개로 맞춤 기사 추천</li>
            <li>북마크한 기사를 언제든 다시 보기</li>
          </ul>
        </div>
        <p className="login-foot">퍼스널 리포트 · MyNews</p>
      </section>

      <section className="login-panel">
      <div className="login-box">
        <h2>{mode === 'login' ? '로그인' : '회원가입'}</h2>
        <p className="login-sub">{mode === 'login' ? '아이디와 비밀번호를 입력하세요' : '가입 후 관심 태그를 고르면 맞춤 뉴스가 열립니다.'}</p>

        <form onSubmit={submit} className="login-form">
          <label>
            아이디
            <input required maxLength={50} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </label>
          <label>
            비밀번호
            <input
              type="password" required minLength={mode === "signup" ? 8 : 1} maxLength={128} placeholder={mode === "signup" ? "8자 이상" : ""}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </label>
          {message && <p className="message">{message}</p>}
          <button disabled={busy} type="submit" className="btn primary wide">
            {mode === 'login' ? '로그인' : '가입하기'}
          </button>
        </form>

        <div className="login-switch">
        <a className="back-news" href="/news/index.html">← 전체 뉴스</a>
        <button
          type="button" disabled={busy}
          className="link-btn"
          onClick={() => {
            setMode(mode === 'login' ? 'signup' : 'login')
            setMessage('')
          }}
        >
          {mode === 'login' ? '처음이세요? 회원가입' : '이미 계정이 있어요. 로그인'}
        </button>
        </div>
      </div>
      </section>
    </div>
  )
}
