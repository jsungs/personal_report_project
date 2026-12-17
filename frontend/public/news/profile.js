function drawProfileTags() {
  const box = document.getElementById('profileInterests');
  document.getElementById('profileCount').textContent = myTags.length + ' / ' + MAX_TAGS;
  box.replaceChildren();
  if (!myTags.length) box.textContent = '아직 선택한 관심 태그가 없습니다.';
  for (const name of myTags) {
    const chip = document.createElement('span');
    chip.className = 'keyword-btn selected';
    chip.textContent = name;
    box.appendChild(chip);
  }
}

function setupProfile(me) {
  const profile = document.getElementById('profile');
  const form = document.getElementById('profileForm');
  const status = document.getElementById('profileStatus');
  const withdraw = document.getElementById('withdraw');
  withdraw.hidden = me.is_admin;
  const link = document.getElementById('myPage');
  const feed = document.getElementById('newsFeed');
  const menu = document.getElementById('mainMenu');
  function toggleProfile(open) {
    profile.hidden = !open;
    feed.hidden = open;
    document.getElementById('tagPanel').hidden = open;
    menu.classList.remove('open');
    document.getElementById('mobileMenu').setAttribute('aria-expanded', 'false');
    link.classList.toggle('active', open);
    if (!open) {
      form.reset();
      status.textContent = '';
    }
  }
  link.onclick = event => {
    event.preventDefault();
    if (profile.hidden) form.elements.username.value = me.username;
    document.getElementById('profileName').textContent = me.username + '님';
    document.getElementById('profileDetails').textContent =
      (me.is_admin ? '관리자' : '일반 회원') + ' · 회원 번호 ' + me.id + ' · 북마크 ' + scraps.length + '건';
    drawProfileTags();
    toggleProfile(true);
    document.getElementById('profileTitle').focus();
  };
  document.getElementById('closeProfile').onclick = () => toggleProfile(false);
  for (const id of ['menuAll', 'menuRecommend', 'menuScraps']) {
    document.getElementById(id).addEventListener('click', () => toggleProfile(false));
  }
  async function submit(remove) {
    const data = Object.fromEntries(new FormData(form));
    if (remove && !form.elements.current_password.reportValidity()) return;
    if (remove && !confirm('계정과 관심 태그, 북마크, 관심 종목을 영구 삭제할까요?')) return;
    const buttons = form.querySelectorAll('button');
    buttons.forEach(button => button.disabled = true);
    try {
      const result = await requestApi('/api/me', remove ? 'DELETE' : 'PUT',
        remove ? {current_password: data.current_password} : data);
      if (remove) return location.replace('/');
      me.username = result.username;
      drawProfile();
      document.getElementById('userName').textContent = me.username + '님';
      document.getElementById('profileName').textContent = me.username + '님';
      form.reset();
      form.elements.username.value = me.username;
      status.textContent = '저장했습니다.';
    } catch (err) { status.textContent = err.message; }
    finally { buttons.forEach(button => button.disabled = false); }
  }
  form.onsubmit = event => { event.preventDefault(); submit(false); };
  withdraw.onclick = () => submit(true);
}
