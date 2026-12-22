import { MODES, loopIds, unreadCount } from './metroData.js'

// =======================================================
// 🚇 오늘 브리핑 서랍 (도구 줄 왼쪽 버튼)
//  - 위: 열차 모드 (출근 / 퇴근 / 틈새) + 진행 막대 + [열차 타기]
//  - 아래: 날씨 · 운세 · 관심 종목 → 팀원 컴포넌트를 children 으로 넣어요
//
//  사용 예 (MetroPage의 brief 값으로 넘김):
//    <BriefFold icon="🌤️" title="날씨" sub="서울" open><WeatherBox /></BriefFold>
//    <BriefFold icon="🔮" title="오늘의 별자리 운세"><FortuneBox /></BriefFold>
//    <BriefFold icon="📈" title="관심 종목" sub="0/5"><StockBox /></BriefFold>
// =======================================================

// 접고 펴는 카드 하나 (팀원 컴포넌트를 감싸는 용도)
export function BriefFold({ icon, title, sub, open, children }) {
  return (
    <details className="metro-fold" open={open}>
      <summary>
        <span className="metro-emoji">{icon}</span>
        {title}
        {sub && <span className="metro-fold-sub">{sub}</span>}
      </summary>
      <div className="metro-fold-body">{children}</div>
    </details>
  )
}

export default function BriefDrawer({
  d,
  mode,
  onMode,
  onRide,
  onClose,
  children,
}) {
  // 열차 진행 막대: 내 기사 N역 중 몇 역 읽었는지
  const total =
    mode === '틈새' ? Math.min(3, unreadCount(d)) : loopIds(d).length
  const done = mode === '틈새' ? 0 : loopIds(d).length - unreadCount(d)
  const width = total > 1 ? (Math.min(done, total - 1) / (total - 1)) * 100 : 0

  const stops = []
  for (let i = 0; i < total; i++) {
    let cls = ''
    if (i < done) cls = 'read'
    else if (i === done) cls = 'now'
    stops.push(
      <i key={i} className={cls}>
        {i === Math.min(done, total - 1) && <em>🚇</em>}
      </i>,
    )
  }

  return (
    <aside className="metro-brief">
      <div className="metro-brief-head">
        <span>
          오늘 브리핑 <small>열차 · 날씨 · 운세 · 종목</small>
        </span>
        <button
          type="button"
          className="metro-x"
          onClick={onClose}
          title="닫기"
        >
          ✕
        </button>
      </div>

      {/* 열차 모드 */}
      <section className="metro-brief-card">
        <div className="metro-modes">
          {Object.keys(MODES).map(function (name) {
            return (
              <button
                key={name}
                type="button"
                className={name === mode ? 'on' : ''}
                onClick={function () {
                  onMode(name)
                }}
              >
                {MODES[name].icon} {name}
              </button>
            )
          })}
        </div>
        <div className="metro-train-title">
          <b>{mode} 열차</b>
          <small>{MODES[mode].text}</small>
        </div>
        <div className="metro-mini">
          <span className="metro-mini-done" style={{ width: width + '%' }} />
          {stops}
        </div>
        <div className="metro-mini-row">
          <span>
            내 기사 <b>{total}역</b>
          </span>
          <span>
            {done > 0 && (
              <>
                <b>{done}</b>역 통과 ·{' '}
              </>
            )}
            남은 역 <b>{total - done}</b>
          </span>
        </div>
        <button type="button" className="metro-ride" onClick={onRide}>
          {mode} 열차 타기
        </button>
      </section>

      {/* 날씨 · 운세 · 관심 종목 (팀원 컴포넌트) */}
      {children}
    </aside>
  )
}
