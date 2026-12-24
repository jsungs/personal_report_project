import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

export default function LoginPage({ initialMode, close, detail }) {
  const dialog = useRef(null)
  const [mode, setMode] = useState(initialMode)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  const title = signup ? '회원가입' : '로그인'

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    const body = Object.fromEntries(new FormData(e.currentTarget))
    let created = false
    try {
      if (signup) {
        await api('/api/signup', { method: 'POST', body })
        created = true
      }
      await api('/api/login', { method: 'POST', body })
      if (signup) location.replace('/news/index.html?welcome=1')
      else if (detail) location.reload()
      else {
        history.replaceState(null, '', '/news/index.html#metro')
        location.reload()
      }
    } catch (err) {
      if (created) setMode('login')
      setMessage(created ? '가입이 완료됐습니다. 다시 로그인해 주세요.' : err.message)
      setBusy(false)
    }
  }

  return (
    <dialog id="authDialog" ref={dialog} aria-labelledby="authTitle"
      onCancel={e => busy ? e.preventDefault() : close()}>
      <div className="auth-top">
        <strong>MEWS</strong>
        <button disabled={busy} aria-label="닫기" onClick={close}>×</button>
      </div>
      <h2 id="authTitle">{title}</h2>
      <p id="authHint">{signup ? '가입 후 관심 태그를 1개 이상 골라 주세요.' : '내 관심사에 맞는 뉴스를 확인하세요.'}</p>
      <form onSubmit={submit}>
        <label>아이디
          <input name="username" required maxLength={50} autoComplete="username" />
        </label>
        <label>비밀번호
          <input key={mode} name="password" type="password" required
            minLength={signup ? 8 : 1} maxLength={128}
            placeholder={signup ? '8자 이상' : ''}
            autoComplete={signup ? 'new-password' : 'current-password'} />
        </label>
        <p role="alert">{message}</p>
        <button className="btn-blue" disabled={busy}>{busy ? '처리 중…' : title}</button>
      </form>
      <button type="button" className="auth-switch" disabled={busy}
        onClick={() => {
          setMode(signup ? 'login' : 'signup')
          setMessage('')
        }}>
        {signup ? '이미 회원이신가요? 로그인' : '처음이신가요? 회원가입'}
      </button>
    </dialog>
  )
}
