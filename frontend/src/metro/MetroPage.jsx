import { useEffect, useRef, useState } from 'react'
import { metroTrip, saveMetroTrip, stationHref } from '../news/util'
import { Life, Stocks } from '../news/Panels'
import {
  CATS,
  HOT_COLOR,
  LOOP_COLOR,
  makeData,
  catIds,
  hotIds,
  hotMineCount,
  loopIds,
  trainIds,
  lineInfo,
  boardTexts,
  searchNews,
  modeForNow,
  loadSaved,
  save,
} from './metroData.js'
import MetroMap from './MetroMap.jsx'
import ListPanel from './ListPanel.jsx'
import StationCard from './StationCard.jsx'
import BriefDrawer from './BriefDrawer.jsx'
import TagPicker from './TagPicker.jsx'

const embedded = window !== window.top
export default function MetroPage({
  user,
  rows,
  hot,
  category,
  tags: myTags,
  choices: tagList,
  scraps,
  bookmark,
  save: savePreferences,
  error: status,
}) {
  const [trip, restore] = useState(() =>
    metroTrip(location.hash.split('-')[1], user),
  )
  const signedIn = !!user
  const chipRef = useRef(null)
  const listRef = useRef(null)
  const d = makeData(
    rows,
    myTags,
    user,
    trip?.hot || hot,
    trip?.category || category,
    trip,
  )
  d.scraps = scraps.filter((id) => d.find(id))
  // ---------- 2. 화면 상태 ----------
  const [mode, setMode] = useState(modeForNow()) // 열차 모드
  const [listKey, setListKey] = useState(null) // 목록을 연 노선 (null = 닫힘)
  const [tab, setTab] = useState('all') // 목록 탭
  const [jump, setJump] = useState(0) // 전체 탭을 누를 때마다 +1 (자동 이동)
  const [focusLine, setFocusLine] = useState('') // 진하게 보일 노선
  const [routeOn, setRouteOn] = useState(false) // 열차를 탔는지 (순환선 번호)
  const [searchWord, setSearchWord] = useState('')
  const [searchIds, setSearchIds] = useState([])
  const [card, setCard] = useState(null) // 역 카드 { line, ids, index, shown }
  const [selectedId, setSelectedId] = useState(0) // 노란 빛을 줄 역
  const [train, setTrain] = useState(null) // 열차 움직임 요청
  const [briefOpen, setBriefOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [fontScale, setFontScale] = useState(loadSaved('metroFont', 1))
  const [boardIndex, setBoardIndex] = useState(0)
  const [toastText, setToastText] = useState('')
  const [query, setQuery] = useState('')

  const stageRef = useRef(null)
  const trainNo = useRef(0)
  const toastTimer = useRef(null)

  useEffect(() => {
    if (!trip) return
    const ids = trip.ids.filter((id) => d.find(id))
    const id = trip.ids[trip.index]
    if (!ids.includes(id)) return
    setSelectedId(id)
    setFocusLine(trip.key)
    if (trip.panel ?? CATS.some((c) => c.name === trip.key))
      setListKey(trip.key)
    if (trip.card ?? true)
      setCard({ line: trip.key, ids, index: ids.indexOf(id), shown: true })
    setMode(trip.mode || modeForNow())
    setTab(trip.tab || 'all')
    setRouteOn(!!trip.routeOn)
    setQuery(trip.searchWord || '')
    setSearchWord(trip.searchWord || '')
    setSearchIds(ids)
    setBoardIndex(trip.boardIndex || 0)
    chipRef.current.scrollLeft = trip.chips || 0
  }, [])
  useEffect(() => () => clearTimeout(toastTimer.current), [])
  // 전광판 5초마다
  useEffect(
    function () {
      if (card || listKey || briefOpen) return
      const id = setInterval(function () {
        setBoardIndex(function (n) {
          return n + 1
        })
      }, 5000)
      return function () {
        clearInterval(id)
      }
    },
    [card, listKey, briefOpen],
  )

  // Esc 키로 카드·서랍 닫기
  useEffect(function () {
    function onKey(event) {
      if (event.key === 'Escape') {
        closeCard()
        setBriefOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return function () {
      document.removeEventListener('keydown', onKey)
    }
  })

  // ---------- 4. 작은 도우미 ----------
  function toast(text) {
    setToastText(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(function () {
      setToastText('')
    }, 1800)
  }

  function moveTrain(request) {
    trainNo.current = trainNo.current + 1
    request.n = trainNo.current
    setTrain(request)
  }

  // ---------- 5. 목록 창 ----------
  // key = 정치/경제/사회/문화/hot/loop/search, jumpToOthers = 전체 탭을 직접 눌렀을 때
  function openList(key, newTab, noTrain, jumpToOthers) {
    restore(null)
    setCard(null)
    setSelectedId(0)
    setBriefOpen(false)
    if (signedIn && CATS.some((c) => c.name === key) && !noTrain) setTab('mine')
    else if (newTab) setTab(newTab)
    setListKey(key)
    setFocusLine(key === 'search' ? '' : key)
    setRouteOn(key === 'loop')
    setJump(jumpToOthers ? jump + 1 : 0)
    if (!noTrain) moveTrain({ kind: 'line', key: key })
  }

  function closeList() {
    moveTrain({ kind: 'park' })
    restore(null)
    setListKey(null)
    setFocusLine('')
    setRouteOn(false)
    setSelectedId(0)
    setCard(null)
  }

  function changeTab(newTab) {
    openList(listKey, newTab, true, newTab === 'all')
  }

  // ---------- 6. 역 카드 ----------
  function openCard(line, ids, index) {
    setBriefOpen(false)
    setCard({ line: line, ids: ids, index: index, shown: false })
    setSelectedId(ids[index])
    moveTrain({ kind: 'station', key: line, id: ids[index] }) // 열차가 도착하면 카드를 보여줌
  }

  function onArrive(id) {
    setCard(function (c) {
      if (!c || c.ids[c.index] !== id) return c // 그사이 다른 역을 눌렀으면 무시
      return { line: c.line, ids: c.ids, index: c.index, shown: true }
    })
  }

  function clickHot(rank) {
    setListKey(null)
    setFocusLine('hot')
    openCard('hot', hotIds(d), rank)
  }

  function clickLoop(id) {
    setListKey(null)
    setFocusLine('loop')
    let ids = trainIds(d, mode)
    let index = ids.indexOf(id)
    if (index < 0) {
      // 틈새 열차에 안 들어간 역
      ids = loopIds(d)
      index = ids.indexOf(id)
    }
    openCard('loop', ids, index)
  }

  function cardGo(step) {
    if (card.ids[card.index + step])
      openCard(card.line, card.ids, card.index + step)
  }

  function closeCard() {
    setCard(null)
    setSelectedId(0)
    if (listKey === null) moveTrain({ kind: 'park' })
  }

  // 나중에 읽기 (팀 북마크 API 그대로)
  async function toggleLater(id) {
    if (await bookmark(id))
      toast(
        scraps.includes(id) ? '저장을 취소했어요' : '나중에 읽기에 저장했어요',
      )
  }

  function goArticle(key, ids, index) {
    const token = saveMetroTrip({
      owner: user?.id ?? 'guest',
      embedded,
      key,
      ids,
      index,
      category,
      hot: d.hot,
      loop: loopIds(d),
      mode,
      tab,
      routeOn,
      boardIndex,
      searchWord,
      card: !!card,
      panel: !!listKey,
      chips: chipRef.current.scrollLeft,
      scroll: listRef.current?.scrollTop,
    })
    const host = embedded ? window.parent : window
    host.history.replaceState(null, '', '#metro-' + token)
    host.location.assign(stationHref(ids[index], token))
  }

  // ---------- 8. 전광판 ----------
  const board = boardTexts(d, mode)
  const boardNow = board[boardIndex % board.length]

  function clickBoard() {
    if (boardNow.action) openList(boardNow.action.key, boardNow.action.tab)
  }

  // ---------- 9. 검색 ----------
  function startSearch(event) {
    event.preventDefault()
    const word = query.trim()
    if (word === '') {
      toast('키워드를 입력해 주세요')
      return
    }
    setSearchWord(word)
    setSearchIds(searchNews(d, word))
    openList('search', 'all')
  }

  // ---------- 10. 내 태그 저장 ----------
  async function saveTags(list) {
    if (!signedIn) {
      toast('로그인하면 내 태그를 고를 수 있어요')
      return
    }
    if (!(await savePreferences(list))) return
    setPickerOpen(false)
    closeList()
    toast('내 태그를 저장했어요')
  }

  // ---------- 11. 열차 모드 / 글자 크기 ----------
  function changeMode(name) {
    setMode(name)
  }

  function changeFont(step) {
    let next = Math.round((fontScale + step) * 10) / 10
    next = Math.min(1.3, Math.max(0.8, next))
    setFontScale(next)
    save('metroFont', next)
    toast('글자 크기 ' + Math.round(next * 100) + '%')
  }

  // ---------- 12. 노선 칩 하나 ----------
  function chip(key, badge, color, text, small) {
    return (
      <button
        key={key}
        type="button"
        className={'metro-chip' + (focusLine === key ? ' on' : '')}
        onClick={function () {
          openList(key, 'all')
        }}
      >
        <b style={{ background: color }}>{badge}</b>
        {text} <small>{small}</small>
      </button>
    )
  }

  // ---------- 13. 화면 ----------
  const chips = [chip('loop', '순', LOOP_COLOR, '내 순환선', loopIds(d).length)]
  for (let i = 0; i < CATS.length; i++) {
    const ids = catIds(d, CATS[i].name)
    chips.push(
      chip(
        CATS[i].name,
        CATS[i].no,
        CATS[i].color,
        CATS[i].name,
        '⇄' + ids.mine.length + ' · ' + (ids.mine.length + ids.other.length),
      ),
    )
  }
  chips.push(
    chip(
      'hot',
      'H',
      HOT_COLOR,
      '핫이슈선',
      '⇄' + hotMineCount(d) + ' · ' + hotIds(d).length,
    ),
  )

  return (
    <div id="protectedMain" className="metro-page metro-main">
      {status && <p className="metro-status">{status}</p>}

      {/* 도구 줄: 오늘 브리핑 / 검색 / 열차 타기 */}
      <div className="metro-toolbar">
        {!embedded && (
          <a className="metro-dark-btn" id="metroHome" href="index.html">
            MEWS 홈
          </a>
        )}
        <button
          id="briefBtn"
          type="button"
          className="metro-dark-btn"
          title="열차 · 날씨 · 운세 · 종목"
          onClick={function () {
            setCard(null)
            setBriefOpen(!briefOpen)
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M16 6h3a1 1 0 0 1 1 1v11a2 2 0 0 1-4 0V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v12a3 3 0 0 0 3 3h11" />
            <path d="M8 8h4M8 12h4M8 16h4" />
          </svg>
          오늘 브리핑
        </button>
        <form className="metro-search" onSubmit={startSearch}>
          <span aria-hidden="true">🔍</span>
          <input
            type="text"
            value={query}
            onChange={function (e) {
              setQuery(e.target.value)
            }}
            placeholder="역 검색 — 키워드로 기사 찾기 (예: 금리, 반도체)"
            autoComplete="off"
          />
          <button type="submit" className="metro-search-btn">
            검색
          </button>
        </form>
        <button
          type="button"
          className="metro-green-btn"
          onClick={function () {
            openList('loop', 'all')
          }}
        >
          🚇 {mode} 열차 타기
        </button>
      </div>

      {/* 노선 칩 줄 */}
      <div ref={chipRef} className="metro-chips">
        <button
          type="button"
          className={'metro-chip all' + (focusLine === '' ? ' on' : '')}
          onClick={closeList}
        >
          전체 보기
        </button>
        {chips}
        {signedIn && chip('scraps', '★', '#475569', '북마크', d.scraps.length)}
        <span className="metro-chip-gap" />
        <button
          type="button"
          className="metro-chip edit"
          onClick={function () {
            setPickerOpen(true)
          }}
        >
          ＋ 내 태그 편집
        </button>
      </div>

      {/* 지도 카드: 전광판 + 노선도 */}
      <div ref={stageRef} className="metro-stage">
        <div className="metro-board" onClick={clickBoard}>
          <span className="metro-board-text">{boardNow.text}</span>
          <span className="metro-board-dots">
            {board.map(function (b, i) {
              return (
                <i
                  key={i}
                  className={i === boardIndex % board.length ? 'on' : ''}
                />
              )
            })}
          </span>
        </div>

        <div className="metro-mapbox">
          <MetroMap
            d={d}
            mode={mode}
            focusLine={focusLine}
            routeOn={routeOn}
            selectedId={selectedId}
            fontScale={fontScale}
            train={train}
            onLine={function (key) {
              openList(key, 'all')
            }}
            onTransfer={function (key) {
              openList(key, 'mine')
            }}
            onHot={clickHot}
            onLoop={clickLoop}
            onPicker={function () {
              setPickerOpen(true)
            }}
            onArrive={onArrive}
          />
        </div>

        <div className="metro-font-box">
          <button
            type="button"
            title="글자 크게"
            onClick={function () {
              changeFont(0.1)
            }}
          >
            가+
          </button>
          <button
            type="button"
            title="글자 작게"
            onClick={function () {
              changeFont(-0.1)
            }}
          >
            가−
          </button>
        </div>

        {listKey !== null && (
          <ListPanel
            scrollRef={listRef}
            current={selectedId}
            d={d}
            listKey={listKey}
            tab={tab}
            mode={mode}
            searchWord={searchWord}
            searchIds={searchIds}
            jump={jump}
            onTab={changeTab}
            onClose={closeList}
            onOpen={function (id, ids) {
              goArticle(listKey, ids, ids.indexOf(id))
            }}
          />
        )}

        {card && card.shown && (
          <StationCard
            d={d}
            card={card}
            mode={mode}
            saved={scraps.includes(card.ids[card.index])}
            stageRef={stageRef}
            onGo={cardGo}
            onClose={closeCard}
            onLater={toggleLater}
            onOpen={function () {
              goArticle(card.line, card.ids, card.index)
            }}
          />
        )}
      </div>
      <div id="mobileStations">
        <button onClick={() => openList('loop', 'all')}>내 순환선</button>
        <button onClick={() => openList('hot', 'all')}>핫이슈</button>
      </div>
      <p className="metro-help">
        초록 점 = 오늘 내 기사 · ⇄ = 그 노선의 내 기사 수 · 핫이슈 = 전체
        조회수순 · 노선이나 역을 누르면 목록과 기사가 열려요
      </p>

      {/* 오늘 브리핑 서랍 */}
      {briefOpen && (
        <BriefDrawer
          d={d}
          mode={mode}
          onMode={changeMode}
          onClose={function () {
            setBriefOpen(false)
          }}
          onRide={function () {
            openList('loop', 'all')
          }}
        >
          <Life user={user} />
          <Stocks user={user} />
        </BriefDrawer>
      )}

      {/* 내 태그 고르기 */}
      {pickerOpen && (
        <TagPicker
          tags={tagList}
          myTags={myTags}
          onSave={saveTags}
          onClose={function () {
            setPickerOpen(false)
          }}
        />
      )}

      {toastText && <div className="metro-toast">{toastText}</div>}
    </div>
  )
}
