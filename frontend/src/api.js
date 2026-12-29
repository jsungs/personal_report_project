// 서버에 요청 보내는 함수 하나로 통일
// 사용 예: api('/api/login', { method: 'POST', body: { username, password } })
export async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || 'GET',
    credentials: 'include', // 세션 쿠키 같이 보내기
    headers: { 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  let data = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const error = new Error((data && data.detail) || '요청에 실패했습니다.')
    error.status = res.status
    throw error
  }
  return data
}
