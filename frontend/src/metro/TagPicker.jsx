import { useState } from 'react'
import { MAX_TAGS } from './metroData.js'

// =======================================================
// 🚇 내 태그 고르기 (최대 5개)
//  tags = 고를 수 있는 전체 태그 [{ name, description }], myTags = 지금 내 태그
//  onSave(골라진 태그 배열) → 저장은 MetroPage가 함
// =======================================================

export default function TagPicker({ tags, myTags, onSave, onClose }) {
  const [picked, setPicked] = useState(myTags.slice())
  const [message, setMessage] = useState('')

  function clickTag(name) {
    setMessage('')
    if (picked.includes(name)) {
      const next = []
      for (let i = 0; i < picked.length; i++) {
        if (picked[i] !== name) next.push(picked[i])
      }
      setPicked(next)
    } else if (picked.length >= MAX_TAGS) {
      setMessage('태그는 최대 5개예요. 다른 태그를 먼저 빼 주세요.')
    } else {
      setPicked(picked.concat([name]))
    }
  }

  async function save() {
    try {
      await onSave(picked)
    } catch (err) {
      setMessage(err.message)
    }
  }

  return (
    <div className="metro-overlay">
      <div className="metro-picker">
        <div className="metro-picker-head">
          <div>
            <h2>내 태그 고르기</h2>
            <p className="metro-sub-text">
              관심 태그를 최대 5개 고르면, 그 태그의 기사가 내 순환선에
              올라와요.
            </p>
          </div>
          <strong className="metro-picker-count">
            {picked.length} / {MAX_TAGS}
          </strong>
        </div>
        <div className="metro-picker-tags">
          {tags.map(function (t) {
            return (
              <button
                key={t.name}
                type="button"
                title={t.description || t.name}
                className={
                  picked.includes(t.name)
                    ? 'metro-picker-tag on'
                    : 'metro-picker-tag'
                }
                onClick={function () {
                  clickTag(t.name)
                }}
              >
                {t.name}
              </button>
            )
          })}
        </div>
        <p className="metro-sub-text" role="status">
          {message}
        </p>
        <div className="metro-picker-actions">
          <button type="button" className="metro-btn-gray" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="metro-btn-blue" onClick={save}>
            이 태그로 저장
          </button>
        </div>
      </div>
    </div>
  )
}
