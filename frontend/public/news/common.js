// FastAPI와 연결하는 공통 함수. 로그인 쿠키를 자동으로 사용합니다.
const API_BASE_URL = '';
async function requestApi(path, method = 'GET', body) {
  const res = await fetch(API_BASE_URL + path, {
    method, credentials: 'same-origin',
    headers: {'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (res.status === 401 && path !== '/api/login') {
    if (path === '/api/me') return null;
    openAuth('login');
    throw new Error('로그인이 필요합니다.');
  }
  const data = await res.json().catch(() => { throw new Error('서버 응답을 확인할 수 없습니다. 잠시 후 다시 시도하세요.'); });
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '요청에 실패했습니다.');
  return data;
}
function cleanText(text) {
  return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function showError(err) {
  document.getElementById('statusText').textContent = err.message;
}
let signedIn = false;
// 카테고리별 색 (category-colors.md 기준, 값은 style.css의 CSS 변수)
const CATEGORY_COLORS = {
  "정치": "var(--category-politics)", "경제": "var(--category-economy)",
  "사회": "var(--category-society)", "문화": "var(--category-culture)",
};
function catColor(category) { return CATEGORY_COLORS[category] || "#64748b"; }

function tagBadges(tags) {
  if (!tags?.length) return '';
  return tags.map(t => '<span class="badge-tag">#' + cleanText(t) + '</span>').join('');
}
async function setupUser(account) {
  const me = account || await requestApi('/api/me');
  signedIn = !!me;
  document.body.classList.toggle('guest', !me);
  document.getElementById('protectedMain').hidden = false;
  if (!me) {
    const link = document.getElementById('menuLogin');
    link.textContent = '로그인';
    link.href = '/?page=login';
    document.getElementById('menuSignup').hidden = false;
    return null;
  }
  document.getElementById('menuSignup').hidden = true;
  const logout = document.getElementById('menuLogin');
  logout.textContent = '로그아웃';
  logout.href = '/';
  document.getElementById('userName').textContent = me.username + '님';
  document.getElementById('menuAdmin').hidden = !me.is_admin;
  document.getElementById('menuLogin').onclick = async function (e) {
    e.preventDefault();
    try { await requestApi('/api/logout', 'POST'); location.replace('/news/index.html'); }
    catch (err) { showError(err); }
  };
  return me;
}
function safeUrl(url) {
  try { const u = new URL(url); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; }
  catch { return ''; }
}


// 뉴스 목록과 상세 화면에서 같은 로그인 창을 사용한다.
function openAuth(mode) {
  if (document.getElementById('authDialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'authDialog';
  dialog.setAttribute('aria-labelledby', 'authTitle');
  dialog.innerHTML = `
    <div class="auth-top"><strong>MEWS.</strong><button type="button" aria-label="닫기">×</button></div>
    <h2 id="authTitle"></h2>
    <p id="authHint"></p>
    <form>
      <label>아이디<input name="username" autocomplete="username" maxlength="50" required autofocus></label>
      <label>비밀번호<input name="password" type="password" maxlength="128" required></label>
      <p role="alert"></p>
      <button type="submit" class="btn-blue"></button>
    </form>
    <button type="button" class="auth-switch"></button>`;
  const form = dialog.querySelector('form');
  const close = dialog.querySelector('.auth-top button');
  const toggle = dialog.querySelector('.auth-switch');
  const submit = form.querySelector('button');
  const message = form.querySelector('[role=alert]');
  const password = form.elements.password;
  function render() {
    const signup = mode === 'signup';
    dialog.querySelector('h2').textContent = signup ? '회원가입' : '로그인';
    dialog.querySelector('#authHint').textContent = signup ? '가입 후 관심 태그를 골라 맞춤 뉴스를 받아보세요.' : '맞춤 뉴스와 저장한 기사를 이어서 보세요.';
    password.autocomplete = signup ? 'new-password' : 'current-password';
    password.minLength = signup ? 8 : 1;
    password.placeholder = signup ? '8자 이상 입력하세요' : '비밀번호를 입력하세요';
    submit.textContent = signup ? '가입하고 태그 선택하기' : '로그인';
    toggle.textContent = signup ? '이미 계정이 있어요 · 로그인' : '처음이세요? 회원가입';
    message.textContent = '';
  }
  toggle.onclick = () => {
    mode = mode === 'signup' ? 'login' : 'signup';
    password.value = '';
    render();
    form.elements.username.focus();
  };
  close.onclick = () => dialog.close();
  dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
  dialog.onclick = event => {
    if (event.target !== dialog || submit.disabled) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = toggle.disabled = close.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    const signup = mode === 'signup';
    message.textContent = '';
    try {
      if (signup) {
        await requestApi('/api/signup', 'POST', data);
        mode = 'login';
      }
      const me = await requestApi('/api/login', 'POST', data);
      dialog.close();
      if (signedIn) location.reload();
      else onAuthenticated(me, signup);
    } catch (error) {
      render();
      message.textContent = error.message;
      submit.disabled = toggle.disabled = close.disabled = false;
    }
  };
  render();
  document.body.appendChild(dialog);
  dialog.showModal();
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href="/?page=login"], a[href="/?page=signup"]');
  if (!link) return;
  event.preventDefault();
  openAuth(new URL(link.href).searchParams.get('page'));
});
