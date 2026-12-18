// =======================================================
// 메인화면 (인스타 프로필 모양) / 피드 / 관심 태그(최대 5개) / 검색(9개)
// =======================================================

let newsList = [];
let requestVersion = 0;
let tagList = [];        // 고를 수 있는 전체 태그 (서버의 news_tags)
let myTags = [];         // 내가 고른 관심 태그 이름 (최대 5개)
let scraps = [];
let feedMode = "all";
let tableMode = false;
let saving = false;

let currentCategory = "전체";
let searchWord = "";
let currentPage = 1;

const MAX_TAGS = 5;                   // 최대 선택 가능 태그 수
const PAGE_SIZE = 9;                 // 기본 3열 × 3행

function hasWord(article, word) {
  let w = word.toLowerCase();
  if (article.title.toLowerCase().indexOf(w) !== -1) return true;
  if ((article.summary || "").toLowerCase().indexOf(w) !== -1) return true;
  return false;
}

// 기사 태그가 내 관심 태그와 몇 개 겹치는지 계산
function countMatch(article) {
  let count = 0;
  for (let i = 0; i < myTags.length; i++) {
    if (article.tags.includes(myTags[i])) count++;
  }
  return count;
}

// 분야별 맞춤 순위를 유지하고, 네 분야가 등장하는 순서만 매 회차 섞는다.
// 같은 목록을 다시 그릴 때는 페이지와 북마크 위치가 바뀌지 않는다.
const categoryRounds = [];
function mixCategories(rows) {
  const groups = new Map(Object.keys(CATEGORY_COLORS).map(name => [name, []]));
  const other = [];
  for (const row of rows) (groups.get(row.category) ?? other).push(row);
  const count = Math.max(...Array.from(groups.values(), group => group.length));
  const mixed = [];
  for (let i = 0; i < count; i++) {
    if (!categoryRounds[i]) {
      const order = [...groups.keys()];
      for (let j = order.length - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1));
        [order[j], order[k]] = [order[k], order[j]];
      }
      if (i && order[0] === categoryRounds[i - 1].at(-1)) {
        [order[0], order[1]] = [order[1], order[0]];
      }
      categoryRounds.push(order);
    }
    for (const name of categoryRounds[i]) {
      const row = groups.get(name)[i];
      if (row) mixed.push(row);
    }
  }
  return mixed.concat(other);
}

function randomizeAllNews() {
  return signedIn && feedMode === 'all' && currentCategory === '전체' && !searchWord;
}

// 조건에 맞는 뉴스 골라내고 정렬하기 (피드의 맞춤 추천·검색은 최대 9개)
function getFilteredNews(rows) {
  let result = [];
  for (let i = 0; i < rows.length; i++) {
    let a = rows[i];
    if (currentCategory !== "전체" && a.category !== currentCategory) continue;
    if (searchWord !== "" && !hasWord(a, searchWord)) continue;
    result.push(a);
  }

  const mode = document.getElementById('sortMode').value;
  result.sort(function (a, b) {
    let diff = mode === 'match' ? countMatch(b) - countMatch(a) : mode === 'views' ? b.views - a.views : 0;
    if (diff !== 0) return diff;
    return b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id;
  });

  if (mode === 'match' && randomizeAllNews()) result = mixCategories(result);

  // 첫 방문에는 각 분야의 최신 기사를 한 건씩 번갈아 보여준다.
  if (mode === 'mix' && currentCategory === '전체') {
    const counts = new Map();
    const rounds = [];
    for (const row of result) {
      const index = counts.get(row.category) || 0;
      (rounds[index] ??= []).push(row);
      counts.set(row.category, index + 1);
    }
    result = rounds.flat();
  }
  if (searchWord !== "" && !(signedIn && tableMode)) return result.slice(0, PAGE_SIZE);
  return result;
}

// 1. 관심 태그 그리기 (위: 고른 태그, 펼치면: 전체 태그 버튼)
function makeTagButton(name) {
  let btn = document.createElement("button");
  btn.type = "button";
  btn.className = myTags.includes(name) ? "keyword-btn selected" : "keyword-btn";
  btn.setAttribute("aria-pressed", myTags.includes(name));
  btn.textContent = name;
  btn.onclick = function () { clickTag(name); };
  return btn;
}

function drawTags() {
  drawProfileTags();
  document.getElementById("tagCount").textContent = myTags.length + "/" + MAX_TAGS;

  let myBox = document.getElementById("myTagBox");
  myBox.innerHTML = "";
  if (myTags.length === 0) {
    myBox.innerHTML = '<span class="sub-text">아직 고른 태그가 없습니다. \'태그 선택\'을 눌러 골라주세요.</span>';
  }
  for (let i = 0; i < myTags.length; i++) myBox.appendChild(makeTagButton(myTags[i]));

  let box = document.getElementById("tagBox");
  box.innerHTML = "";
  for (let i = 0; i < tagList.length; i++) box.appendChild(makeTagButton(tagList[i].name));
}

function openTagPicker(open) {
  document.getElementById("tagPicker").hidden = !open;
  document.getElementById("myTagBox").hidden = open;
  document.getElementById("tagToggle").textContent = open ? "접기" : "태그 선택";
  document.getElementById("tagToggle").setAttribute("aria-expanded", open);
}

// 2. 프로필 (기사·북마크·관심 태그 수, 오늘의 맞춤 기사 수, 내 태그)
function todayText() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// 맞춤 픽: 관심 태그가 가장 많이 겹치는 기사, 같으면 최신 기사
function getPick() {
  const matched = categoryNews().filter(a => countMatch(a) > 0);
  matched.sort((a, b) => countMatch(b) - countMatch(a) || b.publishedAt.localeCompare(a.publishedAt));
  return matched[0];
}

function drawProfile() {
  const name = currentUser ? currentUser.username : "";
  document.getElementById("feedName").textContent = name;
  document.getElementById("profileAvatar").textContent = (Array.from(name)[0] || "?").toUpperCase();
  document.getElementById("statArticles").textContent = newsList.length;
  document.getElementById("statScraps").textContent = scraps.length;
  document.getElementById("statTags").textContent = myTags.length;

  const today = todayText();
  const todayMatched = categoryNews().filter(a => countMatch(a) > 0 && a.publishedAt.startsWith(today)).length;
  document.getElementById("profileBio").textContent = "태그 맞춤 뉴스 · 오늘의 맞춤 기사 " + todayMatched + "건";
  document.getElementById("profileTags").textContent = myTags.map(t => "#" + t).join(" ");
}

// 3. 뉴스 피드 그리기 (카테고리 색 타일) / 게시판형
const BOOKMARK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>';

function feedBookmark(id) {
  if (!signedIn) return `<a class="feed-mark" href="/?page=login" aria-label="로그인 후 북마크" title="로그인 후 북마크">${BOOKMARK_ICON}</a>`;
  const saved = scraps.includes(id);
  return `<button type="button" class="feed-mark ${saved ? 'saved' : ''}" aria-pressed="${saved}" aria-label="${saved ? '북마크 취소' : '북마크'}" onclick="toggleScrap(${id})">${BOOKMARK_ICON}</button>`;
}

function drawNewsList(list, animate) {
  document.getElementById('feedHeading').textContent = {all:'전체 뉴스', recommended:'맞춤 추천', scraps:'북마크'}[feedMode];
  document.getElementById('feedCount').textContent = list.length.toLocaleString('ko-KR') + '건';
  let board = document.getElementById("newsList");
  board.className = tableMode ? "news-list" : "news-list feed-grid";
  board.classList.toggle("feed-change", animate);
  if (list.length === 0) {
    let text = feedMode === "scraps" ? "북마크한 기사가 없습니다." : "표시할 뉴스가 없습니다. 실제 기사가 수집되면 표시됩니다.";
    if (searchWord || currentCategory !== '전체') text = '조건에 맞는 기사가 없습니다. 검색어나 분야를 바꿔 보세요.';
    else if (feedMode === 'recommended') text = myTags.length ? '선택한 태그와 일치하는 기사가 아직 없습니다.' : '관심 태그를 고르면 맞춤 뉴스를 볼 수 있어요.';
    board.className = "news-list";
    board.innerHTML = '<div class="empty-box">' + text + '</div>';
    return;
  }

  let start = (currentPage - 1) * PAGE_SIZE;
  let end = Math.min(start + PAGE_SIZE, list.length);
  let html = "";
  if (tableMode) {
    html = '<div class="table-scroll"><table class="news-table"><thead><tr><th>번호</th><th>분류</th><th>제목</th><th>언론사</th><th>조회</th><th>작성일</th><th>북마크</th></tr></thead><tbody>';
    for (let i = start; i < end; i++) {
      let a = list[i];
      html += `<tr style="--cat:${catColor(a.category)}"><td>${a.id}</td><td>${cleanText(a.category)}</td><td><a href="detail.html?id=${a.id}">${cleanText(a.title)}</a>${a.tags.length ? '<div class="tag-line">' + tagBadges(a.tags) + '</div>' : ''}</td><td>${cleanText(a.source)}</td><td>${a.views}</td><td>${cleanText(a.publishedAt)}</td><td>${scrapButton(a.id)}</td></tr>`;
    }
    board.innerHTML = html + '</tbody></table></div>';
    return;
  }

  for (let i = start; i < end; i++) {
    let a = list[i];
    const star = countMatch(a) > 0 ? '<span class="feed-star" title="맞춤 추천" aria-label="맞춤 추천">★</span>' : '';
    html += `
      <article class="feed-tile" style="--cat:${catColor(a.category)}">
        <a href="detail.html?id=${a.id}" class="feed-link">
          <span class="feed-title">${cleanText(a.title)}</span>
          <span class="tile-category">${cleanText(a.category)}</span>
          <span class="feed-meta">${cleanText(a.source)} · 조회 ${a.views}</span>
          ${a.tags.length ? '<span class="feed-tags">' + tagBadges(a.tags) + '</span>' : ''}
        </a>
        <div class="feed-icons">${star}${feedBookmark(a.id)}</div>
      </article>`;
  }
  board.innerHTML = html;
}

// 4. 페이지 버튼 그리기
function drawPagination(totalCount) {
  let pageBox = document.getElementById("pageBox");
  let totalPages = Math.ceil(totalCount / PAGE_SIZE);
  if (totalPages <= 1) { pageBox.textContent = totalCount ? "1 / 1 페이지" : "0 / 0 페이지"; return; }

  let html = `<button class="page-btn" ${currentPage === 1 ? "disabled" : ""} onclick="movePage(1)">« 처음</button><button type="button" class="page-btn" ${currentPage === 1 ? "disabled" : ""} onclick="movePage(${currentPage - 1})">이전</button>`;
  for (let p = Math.max(1, currentPage - 3); p <= Math.min(totalPages, currentPage + 3); p++) {
    html += `<button type="button" class="page-btn ${p === currentPage ? "active" : ""}" onclick="movePage(${p})">${p}</button>`;
  }
  html += `<button type="button" class="page-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="movePage(${currentPage + 1})">다음</button>`;
  html += `<button class="page-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="movePage(${totalPages})">끝 »</button><span class="sub-text">${currentPage} / ${totalPages} 페이지</span>`;
  pageBox.innerHTML = html;
}

async function drawAll(animate = true) {
  const version = ++requestVersion;
  if (signedIn) {
    el('sortMode').options[0].textContent = randomizeAllNews() ? '분야별 랜덤' : '맞춤 추천순';
  }
  prioritizePanels(myTags);
  loadCommute();
  if (signedIn) { drawTags(); drawProfile(); }
  let filtered;
  try {
    if (feedMode === "recommended") {
      const query = new URLSearchParams({
        sort: document.getElementById('sortMode').value,
        category: currentCategory === '전체' ? '' : currentCategory,
        board: tableMode,
        q: searchWord
      });
      filtered = await requestApi('/api/news/recommended?' + query);
    } else if (feedMode === "scraps") {
      filtered = getFilteredNews(await requestApi('/api/me/scraps/articles'));
    } else {
      filtered = getFilteredNews(newsList);
    }
    if (version !== requestVersion) return;
  } catch (err) {
    if (version === requestVersion) {
      drawNewsList([]);
      drawPagination(0);
      showError(err);
    }
    return;
  }
  let totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = 1;
  drawNewsList(filtered, animate);
  drawPagination(filtered.length);
}

// 5. 클릭 동작들
async function saveTags(next) {
  if (saving) return;
  saving = true;
  try {
    myTags = await requestApi('/api/me/tags', 'PUT', {tags: next});
    document.getElementById("tagMessage").textContent = "";
    setFeed(myTags.length ? 'recommended' : 'all');
    loadAd();
  } catch (err) { showError(err); }
  finally { saving = false; }
}
function clickTag(name) {
  if (myTags.includes(name)) saveTags(myTags.filter(t => t !== name));
  else if (myTags.length < MAX_TAGS) saveTags([...myTags, name]);
  else document.getElementById("tagMessage").textContent = "관심 태그는 최대 5개입니다. 다른 태그를 먼저 해제하세요.";
}
function scrapButton(id) {
  if (!signedIn) return '<a href="/?page=login">로그인 후 저장</a>';
  return `<button class="scrap-btn ${scraps.includes(id) ? 'saved' : ''}" onclick="toggleScrap(${id})">${scraps.includes(id) ? '★ 북마크 취소' : '☆ 북마크'}</button>`;
}
async function toggleScrap(id) {
  if (saving) return;
  saving = true;
  try {
    await requestApi('/api/me/scraps/' + id, scraps.includes(id) ? 'DELETE' : 'PUT');
    scraps = await requestApi('/api/me/scraps');
    drawAll(false);
  } catch (err) { showError(err); }
  finally { saving = false; }
}

// 프로필 버튼: 관심 태그 설정 / 맞춤 추천(맞춤 픽 상세로) / 북마크
function openTagSetting() {
  if (matchMedia("(max-width: 960px)").matches) return chooseInterests();
  openTagPicker(true);
  document.getElementById("tagPanel").scrollIntoView({ block: "start" });
}
function goPick() {
  if (!myTags.length) return chooseInterests();
  const pick = getPick();
  if (pick) { location.href = "detail.html?id=" + pick.id; return; }
  document.getElementById("profileMessage").textContent = "최근 기사에 맞는 태그가 없어요. 관심 태그를 변경해 보세요.";
  openTagSetting();
}

function categoryNews() {
  return newsList.filter(a => currentCategory === '전체' || a.category === currentCategory);
}

function loadCommute() {
  const list = categoryNews();
  const cutoff = Date.now() - 86400000;
  const recent = list.filter(a => Date.parse(a.publishedAt.replace(' ', 'T') + '+09:00') >= cutoff);
  const rows = (recent.length ? recent : list.slice(0, 50))
    .sort((a,b) => countMatch(b) - countMatch(a) || b.views - a.views).slice(0,4);
  el('commuteSub').textContent = [currentCategory, myTags.length ? '관심 태그 우선' : '', recent.length ? '최근 24시간' : '최근 기사'].filter(Boolean).join(' · ');
  el('routeLabel').textContent = currentCategory + ' · ' + (myTags.length ? '내 관심 태그' : '최신 뉴스');
  if (!rows.length) {
    el('commuteList').innerHTML = '<li class="sub-text">아직 등록된 기사가 없습니다.</li>';
    return;
  }
  document.getElementById('commuteList').innerHTML = rows.map(a =>
    `<li class="suggest-card" style="--cat:${catColor(a.category)}">` +
    `<span class="suggest-ring"><span class="suggest-avatar" style="--cat:${catColor(a.category)}">${cleanText(Array.from(a.source || '?')[0])}</span></span>` +
    `<p class="suggest-title">${cleanText(a.title)}</p>` +
    (a.tags.length ? '<div class="headline-tags">' + tagBadges(a.tags) + '</div>' : '') +
    `<p class="suggest-src">${cleanText(a.source)}</p>` +
    `<a class="suggest-btn" aria-label="${cleanText(a.title)}" href="detail.html?id=${a.id}">보기</a></li>`).join('');
}

function selectCategory(category, clickedBtn) {
  currentCategory = category;
  setCategory(category);
  currentPage = 1;
  let btns = document.querySelectorAll(".story-btn");
  for (let i = 0; i < btns.length; i++) {
    btns[i].classList.remove("active");
    btns[i].setAttribute("aria-pressed", "false");
  }
  clickedBtn.classList.add("active");
  clickedBtn.setAttribute("aria-pressed", "true");
}

function changeCategory(category, clickedBtn) {
  selectCategory(category, clickedBtn);
  drawAll();
}

function movePage(page) {
  currentPage = page;
  drawAll();
  el('feedHeading').scrollIntoView({block:'start'});
}

function setFeed(mode) {
  currentPage = 1;
  feedMode = mode;
  document.getElementById("menuAll").classList.toggle("active", mode === "all");
  document.getElementById("menuRecommend").classList.toggle("active", mode === "recommended");
  const on = mode === "scraps";
  document.getElementById("menuScraps").classList.toggle("active", on);
  document.getElementById("profileScrapBtn").classList.toggle("active", on);
  document.getElementById("profileScrapBtn").setAttribute("aria-pressed", on);
  drawAll();
}

document.getElementById("searchBtn").onclick = function () {
  searchWord = document.getElementById("searchInput").value.trim();
  currentPage = 1;
  drawAll();
};

document.getElementById("searchResetBtn").onclick = function () {
  searchWord = "";
  document.getElementById("searchInput").value = "";
  currentPage = 1;
  drawAll();
};

document.getElementById("tagReset").onclick = () => saveTags([]);
document.getElementById("tagToggle").onclick = () => openTagPicker(document.getElementById("tagPicker").hidden);
document.getElementById("tagDone").onclick = () => openTagPicker(false);
for (const [id, mode] of Object.entries({menuAll: "all", menuRecommend: "recommended", menuScraps: "scraps"})) {
  document.getElementById(id).onclick = e => {
    e.preventDefault();
    document.getElementById('mainMenu').classList.remove('open');
    document.getElementById('mobileMenu').setAttribute('aria-expanded', 'false');
    if (mode === 'recommended' && !myTags.length) return chooseInterests();
    if (mode === "all" && signedIn) {
      if (currentCategory !== '전체') selectCategory('전체', document.querySelector('.story-btn'));
      searchWord = el('searchInput').value = '';
      categoryRounds.length = 0;
      el('sortMode').value = 'match';
    }
    setFeed(mode);
  };
}
document.getElementById('profileTagBtn').onclick = openTagSetting;
document.getElementById('profilePickBtn').onclick = goPick;
document.getElementById('profileScrapBtn').onclick = () => setFeed(feedMode === 'scraps' ? 'all' : 'scraps');
document.getElementById('sortMode').onchange = () => { currentPage = 1; drawAll(); };
document.getElementById('viewToggle').onclick = () => {
  tableMode = !tableMode;
  currentPage = 1;
  document.getElementById('viewToggle').textContent = tableMode ? '피드형' : '게시판형'; drawAll();
};
document.getElementById('mobileMenu').onclick = () => {
  const open = document.getElementById('mainMenu').classList.toggle('open');
  document.getElementById('mobileMenu').setAttribute('aria-expanded', open);
};
document.getElementById('searchInput').onkeydown = e => { if (e.key === 'Enter') document.getElementById('searchBtn').click(); };
async function refreshNews(initial = false) {
  [tagList, myTags, scraps, newsList] = await Promise.all([
    requestApi('/api/tags'), requestApi('/api/me/tags'), requestApi('/api/me/scraps'), requestApi('/api/news')
  ]);
  if (initial && new URLSearchParams(location.search).get('view') === 'scraps') setFeed('scraps');
  else if (initial && myTags.length) setFeed('recommended');
  else drawAll();
}
function chooseInterests() {
  const dialog = document.getElementById('welcome');
  const box = document.getElementById('welcomeTags');
  const apply = document.getElementById('applyTags');
  const error = document.getElementById('welcomeError');
  const chosen = new Set(myTags);
  let pending = false;
  function update() {
    apply.disabled = pending || !chosen.size;
    apply.textContent = '맞춤 뉴스 보기 · ' + chosen.size + ' / ' + MAX_TAGS;
    for (const button of box.children) {
      const selected = chosen.has(button.textContent);
      button.disabled = pending || (!selected && chosen.size >= MAX_TAGS);
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected);
    }
  }
  error.textContent = '';
  box.replaceChildren();
  for (const {name} of tagList) {
    const button = makeTagButton(name);
    button.onclick = () => {
      if (chosen.has(name)) chosen.delete(name);
      else chosen.add(name);
      update();
    };
    box.appendChild(button);
  }
  const skip = document.getElementById('skipTags');
  skip.onclick = () => dialog.close();
  dialog.oncancel = e => { if (pending) e.preventDefault(); };
  apply.onclick = async () => {
    pending = skip.disabled = true;
    update();
    try {
      myTags = await requestApi('/api/me/tags', 'PUT', {tags: [...chosen]});
      dialog.close();
      setFeed('recommended');
      loadAd();
    } catch (err) { error.textContent = err.message; }
    finally { pending = skip.disabled = false; update(); }
  };
  update();
  dialog.showModal();
}

async function showPublicNews() {
  document.getElementById('guestRail').hidden = false;
  const first = document.querySelector('#sortMode option[value="match"]');
  first.value = 'mix';
  first.textContent = '분야별 최신';
  newsList = await requestApi('/api/news');
  drawAll();
}

function onAuthenticated(me, signup) {
  if (el("metroDialog").open) el("metroDialog").close();
  document.getElementById('guestRail').hidden = true;
  const first = document.querySelector('#sortMode option');
  first.value = 'match';
  first.textContent = '맞춤 추천순';
  document.getElementById('sortMode').value = 'match';
  searchWord = document.getElementById('searchInput').value = '';
  currentCategory = '전체';
  currentPage = 1;
  document.querySelectorAll('.story-btn').forEach((button, i) => {
    button.classList.toggle('active', i === 0);
    button.setAttribute('aria-pressed', i === 0);
  });
  window.scrollTo(0, 0);
  init(me, signup);
}

function updateEdition() {
  el('editionDate').textContent = new Date().toLocaleDateString('ko-KR', {
    year:'numeric', month:'long', day:'numeric', weekday:'long'
  });
}

async function init(account, newMember = false) {
  try {
    const me = await setupUser(account);
    updateEdition();
    setupExtras(me);
    currentCategory = selectedCategory;
    for (const button of document.querySelectorAll('.story-btn')) {
      const active = button.lastChild.textContent.trim() === currentCategory;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active);
    }
    if (me) {
      setupProfile(me);
      await refreshNews(true);
    } else await showPublicNews();
    if (location.hash === '#metro') openMetro();
    if (!me) return;
    if (newMember || new URLSearchParams(location.search).has('welcome')) {
      history.replaceState(null, '', location.pathname);
      if (!myTags.length) chooseInterests();
    }
  } catch (err) { showError(err); }
}
init();

// 같은 출처의 팝업과 현재 화면의 뉴스·태그를 공유한다.
function metroData() {
  return {rows: categoryNews(), tags: myTags, options: tagList, saved: scraps, user: currentUser};
}
function openMetro() {
  el('metroTitle').textContent = 'MEWS 뉴스 노선도 · ' + currentCategory;
  el('metroFrame').src = 'metro.html';
  el('metroDialog').showModal();
}
el('metroOpen').onclick = openMetro;
el('metroClose').onclick = () => el('metroDialog').close();
el('metroDialog').onclose = () => {
  el('metroFrame').removeAttribute('src');
  if (location.hash === '#metro') history.replaceState(null, '', location.pathname + location.search);
};
function updateMetroUser(tags, saved) {
  scraps = saved;
  if (myTags.join('|') !== tags.join('|')) {
    myTags = tags;
    setFeed(tags.length ? 'recommended' : 'all');
    loadAd();
  } else drawAll();
}

// 검색어, 정렬, 현재 페이지를 유지하면서 새 기사를 적용한다.
let checkingNews = false;
async function checkNews() {
  if (checkingNews || document.hidden || el('metroDialog').open) return;
  checkingNews = true;
  try {
    const rows = await requestApi('/api/news');
    newsList = rows;
    await drawAll(false);
    updateEdition();
  } catch (err) { /* 연결이 복구되면 다음 확인 때 갱신 */ }
  finally { checkingNews = false; }
}
setInterval(checkNews, 60000);
document.addEventListener('visibilitychange', checkNews);
