// FastAPI와 연결하는 공통 함수. 로그인 쿠키를 자동으로 사용합니다.
const API_BASE_URL = '';
async function requestApi(path, method = 'GET', body) {
  const res = await fetch(API_BASE_URL + path, {
    method, credentials: 'same-origin',
    headers: {'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (res.status === 401) {
    location.replace('/');
    throw new Error('로그인이 필요합니다.');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '요청에 실패했습니다.');
  return data;
}
function cleanText(text) {
  return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function showError(err) {
  document.getElementById('statusText').textContent = err.message;
}
async function setupUser() {
  const me = await requestApi('/api/me');
  document.getElementById('userName').textContent = me.username + '님';
  document.getElementById('menuAdmin').hidden = !me.is_admin;
  document.getElementById('menuLogin').onclick = async function (e) {
    e.preventDefault();
    try { await requestApi('/api/logout', 'POST'); location.replace('/'); }
    catch (err) { showError(err); }
  };
  document.getElementById('protectedMain').hidden = false;
  return me;
}
function safeUrl(url) {
  try { const u = new URL(url); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; }
  catch { return ''; }
}
