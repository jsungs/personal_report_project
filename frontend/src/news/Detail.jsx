import { recordArticleOpen } from './InterestPopup'
import { MetroTripBar, ArticleNeighbors } from '../metro/MetroTrip'
import { useEffect, useState } from 'react'
import { useData } from './hooks'
import { Ad } from './Panels'
import { Tags, MetroDialog } from './Feed'
import { rememberStation, trackReading } from './reading'
import { catColor, metroTrip, stationHref, saveMetroTrip } from './util'

const params = new URLSearchParams(location.search),
  id = Number(params.get('id')),
  token = params.get('trip')
function Summary({ article, ad }) {
  const [copied, copySummary] = useState('요약 복사')
  const [attempt, retry] = useState(0)
  const { data, error } = useData(
    article.aiSummary ? null : '/api/articles/' + id + '/summary',
    0,
    {},
    attempt,
  )
  const text = article.aiSummary || data?.summary
  return (
    <section id="aiSummary" aria-live="polite">
      <h2 id="summaryHeading">AI 핵심 요약</h2>
      {text && (
        <button
          className="btn-gray"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              copySummary('복사 완료')
            } catch {
              const range = document.createRange()
              range.selectNodeContents(document.querySelector('#summaryResult'))
              const selection = window.getSelection()
              selection.removeAllRanges()
              selection.addRange(range)
              copySummary(
                document.execCommand('copy')
                  ? '복사 완료'
                  : '선택된 요약을 복사하세요',
              )
            }
          }}
        >
          {copied}
        </button>
      )}
      <div id="summaryResult" role="status">
        {text ? (
          <ol>
            {text.split('\n').map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        ) : error ? (
          <>
            {error}{' '}
            <button className="btn-gray" onClick={() => retry(attempt + 1)}>
              다시 시도
            </button>
          </>
        ) : (
          <>
            요약을 준비하고 있습니다.
            <progress />
            <div id="summaryAd" className="extra-ad">
              <div id="summaryAdContent">
                <Ad ad={ad} />
              </div>
              <span className="ad-label">광고</span>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
export default function Detail({
  user,
  hash,
  hot,
  rows,
  tags,
  scraps,
  ad,
  bookmark,
  refresh,
}) {
  const { data: a, error } = useData('/api/news/' + id)
  const [progress, display] = useState(0)
  const [font, size] = useState(() => {
      try {
        return Math.min(
          30,
          Math.max(12, Number(localStorage.getItem('mews.font')) || 16),
        )
      } catch {
        return 16
      }
    }),
    [copy, say] = useState('링크 복사')
  useEffect(() => {
    try {
      localStorage.setItem('mews.font', font)
    } catch {}
  }, [font])
  const [trip] = useState(() => {
    const t = metroTrip(token, user)
    return t?.ids.includes(id) ? t : null
  })
  useEffect(() => {
    if (!a) return
    document.title = a.title + ' · MEWS'
    function remember() {
      rememberStation(trip, token, id, a, user)
    }
    remember()
    if (
      user &&
      a.counted &&
      performance.getEntriesByType('navigation')[0]?.type === 'navigate'
    ) {
      recordArticleOpen(user.id, id)
    }
    refresh()
    window.addEventListener('pageshow', remember)
    const resume = Math.min(100, Number(params.get('resume')) || 0)
    if (resume > 0 && a.event) {
      const rect = document
        .querySelector('.detail-content')
        .getBoundingClientRect()
      window.scrollBy(
        0,
        rect.top + (rect.height * resume) / 100 - innerHeight * 0.6,
      )
    }
    const cleanup = trackReading(user?.id, id, a.event, display)
    return () => {
      window.removeEventListener('pageshow', remember)
      cleanup?.()
    }
  }, [a])
  if (!a)
    return <div className="main-feed">{error || '기사를 불러오는 중…'}</div>
  const ids = trip?.ids || rows.map((r) => r.id),
    index = ids.indexOf(id)
  const modal = hash.startsWith('#metro')
  function showMap() {
    const key = trip
      ? token
      : saveMetroTrip({
          owner: user?.id ?? 'guest',
          embedded: true,
          fromFeed: true,
          current: a,
          ids: [id],
          index: 0,
          key: a.category,
          category: a.category,
          hot,
        })
    location.hash = key ? 'metro-' + key : 'metro'
    history.replaceState({ articleMap: true }, '', location.href)
  }
  function closeMap() {
    if (!location.hash.startsWith('#metro')) return
    if (history.state?.articleMap) history.back()
    else location.hash = ''
  }
  const href = (n) => stationHref(n, trip ? token : null)
  function tools(suffix = '') {
    return (
      <nav
        className={'detail-buttons ' + (suffix ? 'bottom-tools' : '')}
        aria-label="기사 도구"
      >
        <a className="tool-list" href="index.html">
          ← 목록으로
        </a>
        <button
          id={'scrapButton' + suffix}
          aria-pressed={scraps.includes(id)}
          onClick={() => bookmark(id)}
        >
          북마크
        </button>
        <div className="font-controls">
          <button
            id={'fontSmaller' + suffix}
            onClick={() => size(Math.max(12, font - 2))}
          >
            가−
          </button>
          <button
            id={'fontLarger' + suffix}
            onClick={() => size(Math.min(30, font + 2))}
          >
            가+
          </button>
        </div>
        <button
          id={'copyButton' + suffix}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                location.origin + location.pathname + '?id=' + id,
              )
              say('복사 완료')
            } catch {
              say('복사 실패')
            }
          }}
        >
          {copy}
        </button>
        {/^https?:\/\//i.test(a.url) && (
          <a
            className="source-link"
            id={'sourceLink' + suffix}
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            원문 기사 ↗
          </a>
        )}
      </nav>
    )
  }
  const titles = new Set([a.title.trim()])
  const affinity = (r) =>
    r.tags.filter((t) => a.tags.includes(t)).length * 15 + (r.score || 0)
  const words = (t) =>
    new Set(t.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || [])
  const topic = words(a.title)
  const peers = rows
    .filter((r) => r.source !== a.source && r.id !== id && !r.hidden)
    .map((r) => {
      const tokens = words(r.title)
      const common = [...tokens].filter((t) => topic.has(t)).length
      return {
        r,
        common,
        ratio: common / Math.max(1, tokens.size + topic.size - common),
      }
    })
    .filter((x) => x.common >= 2 && x.ratio >= 0.28)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3)
  const related = rows
    .filter((r) => r.id !== id && !r.hidden && !r.duplicate)
    .sort(
      (x, y) =>
        affinity(y) - affinity(x) || y.publishedAt.localeCompare(x.publishedAt),
    )
    .filter((r) => {
      const title = r.title.trim()
      if (titles.has(title)) return false
      titles.add(title)
      return true
    })
  const same = related.filter((r) => r.category === a.category).slice(0, 3)
  const others = related.filter((r) => r.category !== a.category)
  const first = [...new Set(others.map((r) => r.category))].map((c) =>
    others.find((r) => r.category === c),
  )
  const other = [...first, ...others.filter((r) => !first.includes(r))].slice(
    0,
    3,
  )
  return (
    <>
      <progress
        className="read-progress"
        max="100"
        value={progress}
        aria-label="본문 읽기 진행률"
      />
      <nav className="detail-rail">
        <a href="#detailBox">기사</a>
        <a href="#newsSidebar">날씨 · 운세</a>
        <a href="#marketSidebar">종목 · 환율</a>
      </nav>
      <div className="main-feed">
        <MetroTripBar {...{ ids, index, href, showMap }} />
        {modal && (
          <MetroDialog
            category={trip?.category || a.category}
            hash={hash}
            close={closeMap}
          />
        )}
        <article
          id="detailBox"
          data-id={id}
          className="box"
          style={{ '--cat': catColor(a.category) }}
        >
          <header className="article-heading">
            {tools()}
            <div className="article-byline">
              <span className="badge-cat">{a.category}</span>
              <span>
                {a.source} · {a.publishedAt} · 조회 {a.views}
              </span>
            </div>
            <h1 className="detail-title">{a.title}</h1>
            <div className="headline-tags">
              <Tags tags={a.tags} />
            </div>
          </header>
          {a.bodyState === 'missing' ? (
            <p className="body-notice" role="status">
              기사 본문을 받지 못했습니다. ‘원문 기사 ↗’ 버튼으로 언론사 기사를
              확인해 주세요.
            </p>
          ) : (
            <>
              {a.bodyState === 'excerpt' && (
                <p className="body-notice">
                  언론사에서 제공한 기사 일부입니다. 전체 내용은 원문에서
                  확인하세요.
                </p>
              )}
              <div className="detail-content" style={{ fontSize: font }}>
                {a.content?.replace(/^\s*광고\s*$/gm, '').trim()}
              </div>
              {a.bodyState !== 'excerpt' && <Summary article={a} ad={ad} />}
            </>
          )}
          {tools('Bottom')}
        </article>
        {peers.length > 0 && (
          <section className="box reader-report">
            <h2>다른 언론사의 비슷한 보도</h2>
            {peers.map(({ r }) => (
              <p key={r.id}>
                <a href={stationHref(r.id)}>
                  <b>{r.source}</b> · {r.title}
                </a>
              </p>
            ))}
          </section>
        )}
        <ArticleNeighbors
          {...{
            ids,
            index,
            href,
            rows: [...rows, ...hot],
            category: a.category,
          }}
        />
        <section className="related-area" hidden={!related.length}>
          <h2 id="relatedHeading">관련 뉴스</h2>
          <div className="related-columns">
            {['same', 'other'].map((k, i) => (
              <section key={k}>
                <h3
                  id={k + 'Heading'}
                  style={{ '--cat': catColor(a.category) }}
                >
                  {i ? '다른 분야' : a.category + ' · 같은 분야'}
                </h3>
                <div id={i ? 'otherBox' : 'relatedBox'} className="related-box">
                  {(i ? other : same).map((r) => (
                    <a
                      key={r.id}
                      href={ids.includes(r.id) ? href(r.id) : stationHref(r.id)}
                      className="related-card"
                      style={{ '--cat': catColor(r.category) }}
                    >
                      <span className="badge-cat">{r.category}</span>
                      <h4>{r.title}</h4>
                      <div className="headline-tags">
                        <Tags tags={r.tags} />
                      </div>
                      <span className="related-source">
                        {r.source} · {r.publishedAt}
                      </span>
                    </a>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
