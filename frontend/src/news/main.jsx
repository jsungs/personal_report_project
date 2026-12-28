import './services.css'
import './insights.css'
import { createRoot } from 'react-dom/client'
import { useState, useEffect } from 'react'
import { api, useData } from './hooks'
import { Life, Market } from './Panels'
import { Feed, Member, Profile, TagGate } from './Feed'
import Detail from './Detail'
import LoginPage from '../components/LoginPage'
import Metro from '../metro/MetroPage'

const map = location.pathname.endsWith('metro.html'),
  detail = location.pathname.endsWith('detail.html')
function App({ user }) {
  const owner = user?.id ?? 'guest',
    storage = 'mews.category.' + owner
  const [category, setCat] = useState(
    new URLSearchParams(location.search).get('category') ||
      sessionStorage.getItem(storage) ||
      '전체',
  )
  const [rev, reload] = useState(0),
    [error, say] = useState(''),
    [menu, toggle] = useState(false),
    [authMode, auth] = useState(() => {
      const mode = new URLSearchParams(location.search).get('auth')
      return !user && ['login', 'signup'].includes(mode) ? mode : null
    })
  function signup(e) {
    e.preventDefault()
    auth('signup')
  }
  function closeAuth() {
    auth(null)
    const url = new URL(location.href)
    if (url.searchParams.has('auth')) {
      url.searchParams.delete('auth')
      history.replaceState(null, '', url)
    }
  }
  const [mode, setMode] = useState(null),
    [hash, route] = useState(location.hash)
  const refresh = () => reload((v) => v + 1)
  const { data: rows, error: failed } = useData(
    user ? '/api/news/personalized' : '/api/news',
    60000,
    undefined,
    rev,
  )
  const { data: hot, error: hotError } = useData('/api/news/hot', 60000, undefined, rev)
  const { data: tags, error: tagError } = useData(
    user ? '/api/me/tags' : null,
    0,
    undefined,
    rev,
  )
  const { data: choices, error: choiceError } = useData(user ? '/api/tags' : null,0,undefined,rev)
  const { data: scraps, error: scrapError } = useData(
    user ? '/api/me/scraps' : null,
    0,
    undefined,
    rev,
  )
  const { data: ad } = useData(
    map
      ? null
      : user
        ? '/api/ads/me?rotate=true&category=' + encodeURIComponent(category)
        : '/api/ads/default',
  )
  const feed =
    mode ||
    (user && (tags?.length || rows?.some((a) => a.personal))
      ? 'recommended'
      : 'all')
  useEffect(() => {
    function update(e) {
      if (e.type === 'pageshow' && !e.persisted) return
      if (e.type === 'storage' && e.key !== 'mews.preferences.' + owner) return
      route(location.hash)
      refresh()
    }
    const events = ['pageshow', 'hashchange', 'storage']
    events.forEach((k) => window.addEventListener(k, update))
    return () => events.forEach((k) => window.removeEventListener(k, update))
  }, [])
  function choose(c) {
    setCat(c)
    sessionStorage.setItem(storage, c)
  }
  function navigate(f) {
    if (detail) {
      location.href = 'index.html#' + f
      return
    }
    toggle(false)
    location.hash = f
    if (f !== 'profile') {
      setMode(f)
      choose('전체')
    }
  }
  useEffect(() => {
    if (user && ['#all', '#recommended', '#scraps'].includes(hash))
      setMode(hash.slice(1))
  }, [hash])
  async function mutate(path, method, body) {
    try {
      await api(path, { method, body })
      say('')
      refresh()
      localStorage.setItem('mews.preferences.' + owner, Date.now())
      return true
    } catch (e) {
      say(e.message)
      return false
    }
  }
  function bookmark(id) {
    if (!user) {
      if (map) window.top.location.href = '/?page=login'
      else auth('login')
      return
    }
    return mutate(
      '/api/me/scraps/' + id,
      scraps?.includes(id) ? 'DELETE' : 'PUT',
    )
  }
  const props = {
    user,
    category,
    choose,
    rows: rows || [],
    hot: hot || [],
    tags: tags || [],
    choices: choices || [],
    scraps: scraps || [],
    ad,
    feed,
    navigate,
    hash,
    rev,
    refresh,
    bookmark,
    save: (next) => mutate('/api/me/tags', 'PUT', { tags: next }),
    say,
  }
  const ready = rows && (!user || (tags && scraps && choices))
  const loadError = failed || hotError || tagError || choiceError || scrapError
  if (map)
    return ready && (hot || hotError) ? (
      <Metro {...props} error={error} />
    ) : (
      loadError ? <p role="alert">{loadError} <button className="btn-gray" onClick={refresh}>다시 시도</button></p> :
      <div className="rail-loading" role="status" aria-label="노선도 준비 중"><i/></div>
    )
  // 회원은 관심 태그가 1개 이상 있어야 한다. 고를 태그가 하나도 없으면 막지 않는다
  if (user && !tagError && !choiceError) {
    if (!tags || !choices)
      return (
        <p className="container sub-text" role="status">
          뉴스를 불러오는 중…
        </p>
      )
    if (!tags.length && choices.length)
      return <TagGate choices={choices} save={props.save} error={error} />
  }
  return (
    <>
      <header className="navbar">
        <div className="nav-box">
          <a className="logo" href="index.html">
            MEWS
          </a>
          <button
            className="btn-gray mobile-menu"
            id="mobileMenu"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            ☰ 메뉴
          </button>
          <nav id="mainMenu" className={'menu' + (menu ? ' open' : '')}>
            {['all', 'recommended', 'scraps'].map(
              (f, i) =>
                (user || !i) && (
                  <a
                    key={f}
                    id={['menuAll', 'menuRecommend', 'menuScraps'][i]}
                    className={'menu-link' + (feed === f ? ' active' : '')}
                    href={'index.html#' + f}
                    onClick={(e) => {
                      e.preventDefault()
                      navigate(f)
                    }}
                  >
                    {['전체 뉴스', '맞춤 추천', '북마크'][i]}
                  </a>
                ),
            )}
            {user ? (
              <>
                <span id="userName">{user.username}님</span>
                <a
                  id="myPage"
                  className="menu-link"
                  href="index.html#profile"
                  onClick={(e) => {
                    e.preventDefault()
                    navigate('profile')
                  }}
                >
                  마이페이지
                </a>
                <a
                  id="menuLogin"
                  className="menu-link"
                  href="/"
                  onClick={async (e) => {
                    e.preventDefault()
                    await api('/api/logout', { method: 'POST' })
                    location.replace('/')
                  }}
                >
                  로그아웃
                </a>
                {!!user.is_admin && (
                  <a className="menu-link" id="menuAdmin" href="/?page=admin">
                    관리자
                  </a>
                )}
              </>
            ) : (
              <>
                <a
                  href="/?page=login"
                  className="menu-link"
                  id="menuLogin"
                  onClick={(e) => {
                    e.preventDefault()
                    auth('login')
                  }}
                >
                  로그인
                </a>
                <a id="menuSignup" href="/?page=signup" onClick={signup}>
                  회원가입
                </a>
              </>
            )}
          </nav>
        </div>
      </header>
      <p className="container sub-text" role="status" id="statusText">
        {error || failed}
      </p>
      <main id="protectedMain" className="container dashboard">
        <aside id="newsSidebar" className="extra-sidebar">
          {!detail &&
            (user ? (
              ready && <Member {...props} />
            ) : (
              <section id="guestRail" className="join-card">
                <h2>내 관심사로 만든 뉴스</h2>
                <p>관심 태그를 고르고, 다시 읽을 기사는 북마크에 저장하세요.</p>
                <a href="/?page=signup" onClick={signup}>
                  회원가입하고 시작하기 →
                </a>
              </section>
            ))}
          <Life user={user} />
        </aside>
        <Market user={user} ad={ad} />
        {detail ? (
          <Detail {...props} />
        ) : user && hash === '#profile' ? (
          <Profile {...props} />
        ) : ready ? (
          <Feed {...props} key={feed} />
        ) : (
          <div className="main-feed box" role="status">
            {failed || '뉴스를 불러오는 중…'}
          </div>
        )}
      </main>
      {authMode && (
        <LoginPage initialMode={authMode} close={closeAuth} detail={detail} />
      )}
      <footer className="footer">© 2026 MEWS</footer>
    </>
  )
}
async function start() {
  const user = await api('/api/me').catch(() => null)
  document.body.classList.toggle('guest', !user)
  createRoot(document.getElementById('root')).render(<App user={user} />)
}
start()
