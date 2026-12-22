import { useLayoutEffect, useRef } from 'react'
import {
  MODES,
  catIds,
  hotIds,
  trainIds,
  unreadCount,
  lineInfo,
  isMine,
  myTagText,
  timeAgo,
  comma,
} from './metroData.js'

// =======================================================
// 🚇 노선 목록 창 (누른 노선 반대쪽에 열림)
//  - 탭: ⇄ 내 기사 N | 전체 N
//  - [전체] 탭을 직접 누르면 "▼ 그 밖의 기사" 줄이 탭 바로 아래로 자동 이동 (jump 값이 바뀔 때)
//  - 노선이나 칩을 눌러 처음 열면 맨 위(내 기사)부터
// =======================================================

// 목록에 보일 기사 id 와 부제 계산
export function listContent(d, listKey, tab, mode, searchIds) {
  if (listKey === 'scraps')
    return { sub: '저장한 기사', tabs: null, ids: d.scraps }
  if (listKey === 'hot') {
    const hot = hotIds(d)
    const mine = []
    for (let i = 0; i < hot.length; i++) {
      if (isMine(d.find(hot[i]), d.myTags)) mine.push(hot[i])
    }
    return {
      sub: '전체 기사 · 조회수 순위',
      tabs: null,
      mine: mine,
      other: [],
      ids: hot,
      ranks: hot,
    }
  }
  if (listKey === 'loop') {
    const ids =
      d.trip?.key === 'loop'
        ? d.trip.ids.filter((id) => d.find(id))
        : trainIds(d, mode)
    return {
      sub: MODES[mode].text + ' · 안 읽은 내 기사 ' + unreadCount(d) + '역',
      tabs: null,
      mine: [],
      other: [],
      ids: ids,
      ranks: null,
    }
  }
  if (listKey === 'search') {
    return {
      sub: '검색 결과 ' + searchIds.length + '개',
      tabs: null,
      mine: [],
      other: [],
      ids: searchIds.slice(),
      ranks: null,
    }
  }
  const c = catIds(d, listKey)
  if (d.trip?.key === listKey) {
    const allowed = new Set(c.mine.concat(c.other))
    const ids = d.trip.ids.filter((id) => allowed.has(id))
    return { sub: '이전에 보던 기사 · ' + ids.length + '건', tabs: null, ids }
  }
  if (!d.signedIn)
    return { sub: '전체 ' + c.other.length + '건', tabs: null, ids: c.other }
  return {
    sub:
      '전체 ' +
      (c.mine.length + c.other.length) +
      '개 · 내 태그 ' +
      c.mine.length +
      '개',
    tabs: [c.mine.length, c.mine.length + c.other.length],
    mine: c.mine,
    other: c.other,
    ids: tab === 'mine' ? c.mine.slice() : c.mine.concat(c.other),
    ranks: null,
  }
}

export default function ListPanel({
  current,
  scrollRef,
  d,
  listKey,
  tab,
  mode,
  searchWord,
  searchIds,
  jump,
  onTab,
  onClose,
  onOpen,
}) {
  const panelRef = scrollRef
  const headRef = useRef(null)
  const listRef = useRef(null)
  const jumpRef = useRef(null)

  const info = lineInfo(listKey, mode, searchWord)
  const content = listContent(d, listKey, tab, mode, searchIds)
  const isCat = content.tabs && listKey !== 'hot'

  // 창을 열 때: 맨 위부터 / [전체] 탭을 눌렀으면 "그 밖의 기사" 줄로 부드럽게
  useLayoutEffect(
    function () {
      const panel = panelRef.current
      listRef.current.style.paddingBottom = ''
      panel.scrollTop = d.trip?.scroll || 0
      if (d.trip?.scroll == null)
        panel
          .querySelector('[aria-current=true]')
          ?.scrollIntoView({ block: 'nearest' })
      if (!jump || !jumpRef.current) return
      // 그 밖의 기사가 적어도 구분 줄이 탭 바로 아래까지 올라오게 목록 아래에 빈 공간
      listRef.current.style.paddingBottom = panel.clientHeight + 'px'
      const top =
        jumpRef.current.getBoundingClientRect().top -
        panel.getBoundingClientRect().top -
        headRef.current.offsetHeight -
        6
      panel.scrollTo({ top: top, behavior: 'smooth' })
    },
    [listKey, tab, jump],
  )

  // 기사 한 줄
  function item(id, rank) {
    const a = d.find(id)
    const read = d.isRead(id)
    const mine = isMine(a, d.myTags)
    const dot =
      mine && !read ? { borderColor: info.color, background: info.color } : null
    const tags = myTagText(a, d.myTags).join(' ')
    return (
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onOpen(id, content.ids)
        }}
        key={id}
        data-id={id}
        aria-current={id === current}
        className="metro-item"
        onClick={function () {
          onOpen(id, content.ids)
        }}
      >
        <span className="metro-item-dot" style={dot} />
        <div>
          <b>
            {rank ? rank + '위 · ' : ''}
            {read ? '✓ ' : ''}
            {a.title}
          </b>
          <small>
            {read ? '읽음 · ' : ''}
            {tags ? tags + ' · ' : ''}
            {a.source} · {timeAgo(a.publishedAt)} · 조회 {comma(a.views)}
          </small>
        </div>
      </div>
    )
  }

  // 목록 내용
  const body = []
  if (isCat) {
    for (let i = 0; i < content.mine.length; i++)
      body.push(item(content.mine[i], 0))
    if (tab === 'mine' && content.mine.length === 0) {
      body.push(
        <div key="empty" className="metro-sep">
          아직 내 태그와 맞는 기사가 없어요. 전체에서 볼 수 있어요.
        </div>,
      )
    }
    if (tab === 'all') {
      if (content.mine.length > 0) {
        body.push(
          <div key="jump" ref={jumpRef} className="metro-jump">
            <b>▼ 그 밖의 기사 {content.other.length}</b>
            <span>▲ 내 기사 {content.mine.length}</span>
          </div>,
        )
      }
      for (let i = 0; i < content.other.length; i++)
        body.push(item(content.other[i], 0))
    }
  } else {
    for (let i = 0; i < content.ids.length; i++) {
      const rank = content.ranks ? content.ranks.indexOf(content.ids[i]) + 1 : 0
      body.push(item(content.ids[i], rank))
    }
    if (content.ids.length === 0) {
      let text =
        listKey === 'scraps'
          ? '저장한 기사가 없습니다.'
          : '검색 결과가 없어요. 다른 키워드로 찾아보세요.'
      if (listKey === 'hot') text = '핫이슈 중 내 태그와 맞는 기사가 없어요.'
      if (listKey === 'loop')
        text =
          d.myTags.length === 0
            ? '＋ 내 태그 편집에서 관심 태그를 골라 주세요.'
            : '최근 24시간에 내 태그와 맞는 기사가 없어요.'
      body.push(
        <div key="empty" className="metro-sep">
          {text}
        </div>,
      )
    }
  }

  return (
    <div
      id="listPanel"
      ref={panelRef}
      className={'metro-panel ' + info.side}
      style={{ borderColor: info.color }}
    >
      <div ref={headRef} className="metro-panel-head">
        <div className="metro-panel-row">
          <span className="metro-badge" style={{ background: info.color }}>
            {info.badge}
          </span>
          <div>
            <div className="metro-panel-name">{info.name}</div>
            <div className="metro-panel-sub">{content.sub}</div>
          </div>
          <button
            type="button"
            className="metro-x"
            onClick={onClose}
            title="닫기"
          >
            ✕
          </button>
        </div>
        {content.tabs && (
          <div className="metro-tabs">
            <button
              type="button"
              className={tab === 'mine' ? 'on' : ''}
              onClick={function () {
                onTab('mine')
              }}
            >
              ⇄ 내 기사 {content.tabs[0]}
            </button>
            <button
              type="button"
              className={tab === 'all' ? 'on' : ''}
              onClick={function () {
                onTab('all')
              }}
            >
              전체 {content.tabs[1]}
            </button>
          </div>
        )}
      </div>
      <div
        ref={listRef}
        className="metro-list"
        style={{ '--line-color': info.color }}
      >
        {body}
      </div>
    </div>
  )
}
