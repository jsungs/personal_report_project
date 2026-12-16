import { useEffect, useState } from 'react'
import { api } from '../api.js'
import MetroBriefing from './MetroBriefing.jsx'

// 로그인 직후 보여 주는 화면: 지하철 노선 브리핑 → [모든 기사 보기] → 광고
// 기사 수집은 뒤에서 계속 돌고, 메인으로는 버튼을 눌러야만 넘어갑니다.
export default function LoadingPage({ onDone }) {
  const [ad, setAd] = useState(null)
  const [imageFailed, setImageFailed] = useState(false)

  // 광고: 관심 태그 중 하나를 무작위로 (태그가 없으면 default)
  useEffect(() => {
    api('/api/ads/me').then(setAd).catch(() => setAd(null))
  }, [])

  function goMain() {
    // 메인 화면에서 같은 수집 광고를 다시 띄우지 않도록 표시
    sessionStorage.setItem('crawlAdSkipped', '1')
    onDone()
  }

  const showImage = ad && ad.image_url && ad.image_url.startsWith('/api/ad-files/') && !imageFailed

  return (
    <div className="loading-wrap">
      <section className="card loading-card">
        <MetroBriefing />

        <button type="button" className="btn primary wide loading-all" onClick={goMain}>모든 기사 보기</button>

        <div className="ad-box">
          {showImage ? (
            <img className="ad-image" src={ad.image_url} alt={ad.text} onError={() => setImageFailed(true)} />
          ) : (
            <p className="ad-text">{ad ? ad.text : '맞춤 뉴스 광고'}</p>
          )}
          <span className="ad-mark">광고</span>
        </div>
      </section>
    </div>
  )
}
