import { useEffect, useRef, useState } from 'react'
import { Picker } from '../news/Feed'

// 내 태그 바꾸기: 메인 피드와 같은 태그 버튼 · 같은 저장 방법 (PUT /api/me/tags)
export default function TagPicker({ tags, choices, save, error, close }) {
  const ref = useRef(null)
  const [draft, edit] = useState(tags)
  const [busy, set] = useState(false)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  async function apply() {
    set(true)
    if (await save(draft)) close()
    set(false)
  }
  return (
    <dialog
      ref={ref}
      className="tag-picker"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <h2>내 태그 고르기</h2>
      <p>
        관심 태그를 1~5개 고르면, 그 태그 기사가 노선 앞쪽에 서고 역이 꽉
        채워져요.
      </p>
      <div className="keyword-box">
        <Picker choices={choices} tags={draft} change={edit} busy={busy} />
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="tag-picker-foot">
        <span>
          <b>{draft.length}</b> / 5
        </span>
        <button
          type="button"
          className="btn-gray"
          disabled={busy}
          onClick={close}
        >
          닫기
        </button>
        <button
          type="button"
          className="btn-blue"
          disabled={busy || !draft.length}
          onClick={apply}
        >
          저장
        </button>
      </div>
    </dialog>
  )
}
