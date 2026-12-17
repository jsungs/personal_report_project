import { useState, useEffect } from 'react'
import { api } from '../api.js'

const blank = { name: '', description: '', words: '', is_active: true }

export default function TagManager() {
  const [tags, setTags] = useState([])
  const [tag, setTag] = useState(blank)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => setTags(await api('/api/admin/tags'))
  useEffect(() => { load().catch(err => setMessage(err.message)) }, [])

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    try {
      await api('/api/admin/tags' + (tag.id ? '/' + tag.id : ''), {
        method: tag.id ? 'PUT' : 'POST', body: tag
      })
      setTag(blank)
      setMessage('저장했습니다.')
      await load()
    } catch (err) { setMessage(err.message) }
    finally { setBusy(false) }
  }

  return <section className="card" style={{padding: 18, marginBottom: 24}}>
    <h2>관심 태그 관리</h2>
    <p>비활성 태그는 선택 목록과 추천에서 제외됩니다. 키워드 변경은 다음 기사 수집부터 적용됩니다.</p>
    <form onSubmit={save}>
      <fieldset disabled={busy} style={{display:'grid', gap:12, border:0, padding:'16px 0'}}>
        <select aria-label="편집할 태그" value={tag.id || ''} onChange={e => {
          const row = tags.find(t => t.id === Number(e.target.value))
          setTag(row ? {...row, is_active: !!row.is_active} : blank)
          setMessage('')
        }}>
          <option value="">＋ 새 태그 추가</option>
          {tags.map(t => <option key={t.id} value={t.id}>{t.name}{t.is_active ? '' : ' (비활성)'}</option>)}
        </select>
        {Object.entries({name:'태그명', description:'설명', words:'분류 키워드 (쉼표로 구분)'}).map(([key,label]) =>
          <label key={key}>{label}
            <input style={{width:'100%'}} required={key !== 'description'} maxLength={{name:50,description:200,words:5000}[key]}
              value={tag[key] || ''} onChange={e => setTag({...tag, [key]:e.target.value})}/>
          </label>)}
        <label><input type="checkbox" checked={tag.is_active}
          onChange={e => setTag({...tag, is_active:e.target.checked})}/> 활성화</label>
        <button className="btn primary">{tag.id ? '변경 저장' : '태그 추가'}</button>
      </fieldset>
    </form>
    <div role="status">{message}</div>
  </section>
}
