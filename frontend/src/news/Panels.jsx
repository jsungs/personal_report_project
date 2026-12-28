import { useState, useEffect } from 'react'
import { api, useData } from './hooks'
const panelIcons = {
  weatherPanel: 'M5 17a4 4 0 0 1 1-8 6 6 0 0 1 12 2 3 3 0 0 1 0 6H5Z M10 20h5',
  stockPanel: 'M3 19h18M4 14l5-6 4 4 7-8m-6 0h6v6',
  exchangePanel: 'M3 8h17l-4-4M21 16H4l4 4',
  fortunePanel:
    'M10 3Q10 11 2 12Q10 13 10 21Q11 13 18 12Q11 11 10 3ZM19 2v6m-3-3h6',
}
const themes = {
  aries: ['#bc3933', '🔥'],
  taurus: ['#27735b', '🌱'],
  gemini: ['#99600a', '🦋'],
  cancer: ['#2856a4', '🌙'],
  leo: ['#b04d12', '☀️'],
  virgo: ['#527134', '🌾'],
  libra: ['#ac446d', '🌷'],
  scorpio: ['#79245f', '🌌'],
  sagittarius: ['#7039b9', '🏹'],
  capricorn: ['#435580', '🏔️'],
  aquarius: ['#096788', '💧'],
  pisces: ['#5146ab', '🌊'],
}
function Panel({ id, title, action, children, tint }) {
  const [open, toggle] = useState(true)
  return (
    <section
      id={id}
      style={tint ? { '--tint': tint } : undefined}
      className={'box extra-panel service-panel' + (open ? '' : ' folded')}
    >
      <div className="extra-head">
        <h2>
          <button
            type="button"
            className="panel-toggle"
            aria-expanded={open}
            aria-controls={id + 'Body'}
            onClick={() => toggle(!open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={panelIcons[id]} />
            </svg>
            {title}
          </button>
        </h2>
        {open && action}
      </div>
      <div id={id + 'Body'} className="panel-content">
        <div inert={open ? undefined : ''}>{children}</div>
      </div>
    </section>
  )
}
export function Stocks({ user }) {
  const [version, reload] = useState(0),
    [open, toggle] = useState(false),
    [q, query] = useState(''),
    [group, filter] = useState(''),
    [page, go] = useState(0)
  const [busy, lock] = useState(false),
    [msg, say] = useState('')
  const { data: stockData, error } = useData(
    user ? '/api/my-stocks' : '/api/stocks/featured',
    60000,
    undefined,
    version,
  )
  const stocks = stockData || []
  const { data: all, error: listError } = useData(open ? '/api/stocks' : null)
  const rows = (all || []).filter(
    (s) =>
      (!group || s.group_name === group) &&
      (s.name.toLowerCase().includes(q.trim().toLowerCase()) ||
        s.code.startsWith(q.trim())),
  )
  const groups = [
    ...new Set((all || []).map((s) => s.group_name).filter(Boolean)),
  ].sort()
  async function change(code, remove) {
    lock(true)
    say('')
    try {
      await api(
        '/api/my-stocks' + (remove ? '/' + code : ''),
        remove ? { method: 'DELETE' } : { method: 'POST', body: { code } },
      )
      reload((v) => v + 1)
    } catch (e) {
      say(e.message)
    } finally {
      lock(false)
    }
  }
  return (
    <Panel
      id="stockPanel"
      title={
        user ? (
          <span>
            관심 종목 <small id="stockCount">{stocks.length}/5</small>
          </span>
        ) : (
          '주요 종목'
        )
      }
    >
      {user && stockData && !stocks.length && (
        <p className="sub-text">관심 종목을 등록해 시세를 확인하세요.</p>
      )}
      <ul id="stockList" className="extra-list">
        {stocks.map(({ stock_name, stock_code, price }) => (
          <li key={stock_code}>
            <div>
              <strong>{stock_name}</strong>
              <small className="market-code">{stock_code}</small>
            </div>
            <div className="stock-quote">
              {price ? (
                <>
                  <strong>{Number(price.price).toLocaleString()}원</strong>
                  <small
                    className={
                      price.change > 0
                        ? 'stock-up'
                        : price.change < 0
                          ? 'stock-down'
                          : ''
                    }
                  >
                    {price.change > 0 ? '▲ ' : price.change < 0 ? '▼ ' : ''}
                    {Math.abs(price.rate)}%
                  </small>
                </>
              ) : (
                '시세 없음'
              )}
            </div>
            {user && (
              <button
                className="btn-gray"
                disabled={busy}
                aria-label={stock_name + ' 삭제'}
                onClick={() => change(stock_code, true)}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {!user ? (
        <a className="stock-login" href="/?page=login">
          로그인하고 관심 종목 등록하기 →
        </a>
      ) : (
        <>
          <button
            id="stockToggle"
            className="btn-gray"
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            {open ? '종목 목록 닫기' : '종목 목록 열기'}
          </button>
          <form
            id="stockSearch"
            className="extra-search"
            onSubmit={(e) => {
              e.preventDefault()
              toggle(true)
              go(0)
            }}
          >
            <input
              type="search"
              id="stockQuery"
              placeholder="종목명 또는 코드"
              aria-label="종목 검색"
              value={q}
              onChange={(e) => {
                query(e.target.value)
                toggle(true)
                go(0)
              }}
            />
            <button className="btn-blue">검색</button>
          </form>
          {open && (
            <div className="catalog">
              <select
                aria-label="업종 선택"
                value={group}
                onChange={(e) => {
                  filter(e.target.value)
                  go(0)
                }}
              >
                <option value="">전체 업종</option>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <p role="status">
                {listError ||
                  (!all ? '목록 불러오는 중…' : rows.length + '개 종목')}
              </p>
              <div className="stock-choices" key={group + page + q}>
                {rows.slice(page * 30, page * 30 + 30).map((s) => {
                  const saved = stocks.some((t) => t.stock_code === s.code)
                  return (
                    <button
                      key={s.code}
                      disabled={busy || saved || stocks.length >= 5}
                      onClick={() => change(s.code, false)}
                    >
                      <span>
                        {s.name}
                        <small>{s.code}</small>
                      </span>
                      {saved ? '등록됨' : '＋'}
                    </button>
                  )
                })}
              </div>
              {rows.length > 30 && (
                <div className="extra-head">
                  <button
                    className="btn-gray"
                    disabled={!page}
                    onClick={() => go(page - 1)}
                  >
                    이전
                  </button>
                  {page + 1} / {Math.ceil(rows.length / 30)}
                  <button
                    className="btn-gray"
                    disabled={(page + 1) * 30 >= rows.length}
                    onClick={() => go(page + 1)}
                  >
                    다음
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <p id="stockMessage" role="status" className="sub-text">
        {msg ||
          error ||
          (user && stocks.length >= 5 ? '관심 종목은 최대 5개입니다.' : '')}
      </p>
    </Panel>
  )
}
function Weather() {
  const [coords, set] = useState(),
    [message, say] = useState('위치를 확인하고 있어요.')
  const [retry, refresh] = useState(0)
  useEffect(() => {
    let active = true,
      permission,
      request = 0,
      last = 0
    function fallback(denied) {
      set(null)
      say(
        denied
          ? '위치 접근을 허용하면 현재 지역 날씨가 자동으로 표시됩니다.'
          : '현재 위치를 확인할 수 없어 서울 날씨를 표시합니다.',
      )
    }
    function locate() {
      if (!active || document.hidden) return
      const serial = ++request
      last = Date.now()
      if (!navigator.geolocation || permission?.state === 'denied')
        return fallback(true)
      navigator.geolocation.getCurrentPosition(
        ({ coords: c }) => {
          if (!active || serial !== request) return
          set({
            latitude: +c.latitude.toFixed(2),
            longitude: +c.longitude.toFixed(2),
          })
          say('')
        },
        (error) => {
          if (active && serial === request) fallback(error.code === 1)
        },
        { timeout: 8000, maximumAge: 300000 },
      )
    }
    function resume() {
      if (Date.now() - last >= 300000) locate()
    }
    locate()
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((status) => {
        if (!active) return
        permission = status
        status.addEventListener('change', locate)
      })
      .catch(() => {})
    const timer = setInterval(locate, 600000)
    document.addEventListener('visibilitychange', resume)
    return () => {
      active = false
      permission?.removeEventListener('change', locate)
      document.removeEventListener('visibilitychange', resume)
      clearInterval(timer)
    }
  }, [retry])
  const { data: w, error } = useData(
    coords === undefined ? null : '/api/weather',
    600000,
    coords || undefined,
  )
  const t = w?.tomorrow,
    hours = w?.now ? [w.now, ...w.next] : []
  const points = hours.map((h, i) => [
    20 + i * 48,
    37 - Math.min(17, Math.max(-17, (h.temp - w.now.temp) * 4)),
  ])
  return (
    <Panel
      id="weatherPanel"
      title="날씨"
      action={
        coords === null && (
          <button className="link-btn" onClick={() => refresh((n) => n + 1)}>
            다시 시도
          </button>
        )
      }
    >
      <b id="weatherCity">
        {coords
          ? ['현재 위치', w?.region].filter(Boolean).join(' · ')
          : coords === null
            ? '서울 · 기본 지역'
            : ''}
      </b>
      <p id="weatherMessage" className="sub-text" role="status">
        {error || message}
      </p>
      {w?.now && (
        <>
          <div id="weatherNow" className="weather-now">
            <strong>{w.now.temp}°</strong>
            <span>{w.now.label}</span>
            <span aria-hidden="true" className="sky">
              {/눈/.test(w.now.label)
                ? '❄️'
                : /비|소나기/.test(w.now.label)
                  ? '🌧️'
                  : /맑/.test(w.now.label)
                    ? w.now.is_day
                      ? '☀️'
                      : '🌙'
                    : '☁️'}
            </span>
          </div>
          <svg
            id="weatherChart"
            viewBox="0 0 232 84"
            width="100%"
            aria-label="시간별 기온"
          >
            <defs>
              <linearGradient id="skyFade" x2="0" y2="1">
                <stop stopColor="#5395ee" stopOpacity=".32" />
                <stop offset="1" stopColor="#5395ee" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon
              points={
                '20,64 ' +
                points.map((p) => p.join(',')).join(' ') +
                ' ' +
                points.at(-1)[0] +
                ',64'
              }
              fill="url(#skyFade)"
            />
            <polyline
              stroke="#4b77dc"
              fill="none"
              strokeWidth="2"
              points={points.map((p) => p.join(',')).join(' ')}
            />
            {hours.map((h, i) => (
              <g key={h.hour} textAnchor="middle" fontSize="12">
                <circle
                  cx={points[i][0]}
                  cy={points[i][1]}
                  r="3"
                  fill="#386ad6"
                />
                <text x={points[i][0]} y={points[i][1] - 6}>
                  {h.temp}°
                </text>
                <text x={points[i][0]} y="76">
                  {h.hour}시
                </text>
              </g>
            ))}
          </svg>
        </>
      )}
      {t && (
        <>
          <p className="weather-label">내일 {t.date}</p>
          <div id="weatherTomorrow">
            <span>
              {t.label} · 강수 {t.rain_chance ?? '–'}%
            </span>
            <b>
              <span className="stock-down">{t.min}°</span> /{' '}
              <span className="stock-up">{t.max}°</span>
            </b>
          </div>
        </>
      )}
    </Panel>
  )
}
function Fortune({ user }) {
  const [attempt, retry] = useState(0)
  const { data: signs, error } = useData('/api/zodiac/signs')
  const [sign, select] = useState(
      user?.zodiac || (!user && localStorage.getItem('mews.sign')) || '',
    ),
    [msg, say] = useState('')
  const { data, error: failed } = useData(
    sign ? '/api/horoscope/' + sign : null,
    3600000,
    undefined,
    attempt,
  )
  async function change(e) {
    const value = e.target.value
    select(value)
    say('')
    if (!user) return localStorage.setItem('mews.sign', value)
    try {
      await api('/api/me/zodiac', { method: 'PUT', body: { sign: value } })
    } catch (e) {
      say(e.message)
    }
  }
  return (
    <Panel
      id="fortunePanel"
      tint={themes[sign]?.[0]}
      title="오늘의 별자리 운세"
    >
      <div id="zodiacPicker">
        <select
          id="zodiacSelect"
          aria-label="별자리 선택"
          value={sign}
          onChange={change}
        >
          <option value="" disabled>
            내 별자리 선택
          </option>
          {signs?.map((s) => (
            <option key={s.code} value={s.code}>
              {s.symbol} {s.name} {s.period}
            </option>
          ))}
        </select>
      </div>
      {data && (
        <div className="fortune-sky">
          <span>
            {themes[sign]?.[1]} {data.sign.name} · {data.sign.period}
          </span>
          <h3>{data.title}</h3>
        </div>
      )}
      <p id="fortuneText" className="fortune-text">
        {data?.text}
      </p>
      {data && (
        <small className="fortune-source">
          {data.date} · {data.source}
        </small>
      )}
      <p role="status">
        {error ||
          msg ||
          failed ||
          (sign && !data ? '운세를 확인하고 있어요.' : '')}
        {failed && (
          <button className="btn-gray" onClick={() => retry((n) => n + 1)}>
            운세 다시 시도
          </button>
        )}
      </p>
    </Panel>
  )
}
export function Life({ user }) {
  return (
    <>
      <Weather />
      <Fortune user={user} />
    </>
  )
}

const currencies = {
  USD: '미국 1달러',
  EUR: '유럽 1유로',
  JPY100: '일본 100엔',
  CNY: '중국 1위안',
  GBP: '영국 1파운드',
  AUD: '호주 1달러',
  CAD: '캐나다 1달러',
  CHF: '스위스 1프랑',
  HKD: '홍콩 1달러',
  SGD: '싱가포르 1달러',
  THB: '태국 1바트',
  INR: '인도 1루피',
  NZD: '뉴질랜드 1달러',
  MYR: '말레이시아 1링깃',
  PHP: '필리핀 1페소',
}

const won = new Intl.NumberFormat('ko-KR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
function Rates({ user }) {
  const key = 'mews.currencies.' + (user?.id ?? 'guest')
  const [chosen, set] = useState(() =>
    (localStorage.getItem(key) || 'USD,EUR,JPY100')
      .split(',')
      .filter((c) => currencies[c])
      .slice(0, 5),
  )
  const [open, toggle] = useState(false)
  const { data, error } = useData('/api/exchange-rates', 300000)
  const [previous, remember] = useState(null)
  useEffect(() => {
    if (data) {
      remember(JSON.parse(sessionStorage.getItem('mews.rates')))
      sessionStorage.setItem('mews.rates', JSON.stringify(data.rates))
    }
  }, [data])
  return (
    <Panel
      id="exchangePanel"
      title="기준 환율"
      action={
        <button
          id="rateToggle"
          className="btn-gray"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          통화 선택
        </button>
      }
    >
      {open && (
        <div id="ratePicker">
          <p id="rateCount">{chosen.length}/5 · 최대 5개</p>
          <div id="rateOptions">
            {Object.entries(currencies).map(([c, name]) => {
              const on = chosen.includes(c)
              return (
                <label key={c}>
                  <input
                    type="checkbox"
                    value={c}
                    checked={on}
                    disabled={on ? chosen.length === 1 : chosen.length === 5}
                    onChange={() => {
                      const next = on
                        ? chosen.filter((v) => v !== c)
                        : [...chosen, c]
                      set(next)
                      localStorage.setItem(key, next.join(','))
                    }}
                  />
                  {name}
                </label>
              )
            })}
          </div>
        </div>
      )}
      <ul id="rateList" className="extra-list">
        {data &&
          chosen.map((c) => {
            const value = data.rates[c],
              diff = value - previous?.[c]
            return (
              <li key={c}>
                <div>
                  <strong>{currencies[c]}</strong>
                  <small className="market-code">
                    {c === 'JPY100' ? 'JPY' : c}
                  </small>
                </div>
                <div className="stock-quote">
                  <strong>
                    {value ? won.format(value) + '원' : '정보 없음'}
                  </strong>
                  {Number.isFinite(diff) && (
                    <small
                      className={
                        diff > 0 ? 'stock-up' : diff < 0 ? 'stock-down' : ''
                      }
                    >
                      {diff
                        ? (diff > 0 ? '↑ ' : '↓ ') +
                          won.format(Math.abs(diff)) +
                          '원'
                        : '보합'}
                    </small>
                  )}
                </div>
              </li>
            )
          })}
      </ul>
      <p className="sub-text" id="rateDate">
        {error ||
          [data?.date, previous && '직전 조회 대비']
            .filter(Boolean)
            .join(' · ')}
      </p>
    </Panel>
  )
}
export function Ad({ ad }) {
  const [failed, set] = useState('')
  return ad?.image_url?.startsWith('/api/ad-files/') &&
    ad.image_url !== failed ? (
    <img src={ad.image_url} alt={ad.text} onError={() => set(ad.image_url)} />
  ) : (
    ad?.text
  )
}
export function Market({ user, ad }) {
  return (
    <aside className="extra-sidebar" id="marketSidebar">
      <Rates user={user} />
      <Stocks user={user} />
      {ad && (
        <section id="sideAd" className="box extra-ad">
          <div id="sideAdContent">
            <Ad ad={ad} />
          </div>
          <span className="ad-label">광고</span>
        </section>
      )}
    </aside>
  )
}
