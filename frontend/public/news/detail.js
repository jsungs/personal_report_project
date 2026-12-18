// =======================================================
// 기사 상세보기 / 이전글·다음글 / 관련 뉴스 (같은 태그를 가진 기사)
// =======================================================

// URL 주소에서 ?id=숫자 값 가져오기
let params = new URLSearchParams(window.location.search);
let articleId = Number(params.get("id"));

let currentIndex = -1;
let article = null;
let newsList = [];
let navigationList = [];
let scraps = [];
let myTags = [];
let fontSize = 16;
let saving = false;
let summaryPending = false;
// 1. 기사 본문 그리기
function drawDetail() {
  let detailBox = document.getElementById("detailBox");

  if (!article) {
    detailBox.innerHTML = '<h2>기사를 찾을 수 없습니다.</h2><a href="index.html">목록으로 돌아가기</a>';
    return;
  }
  document.title = article.title + ' · MEWS';
  detailBox.style.setProperty('--cat', catColor(article.category));
  detailBox.innerHTML =
    '<header class="article-heading">' +
    '<div class="article-byline"><span class="badge-cat">' + cleanText(article.category) + '</span>' +
    '<span>' + cleanText(article.source) + ' · ' + cleanText(article.publishedAt) + ' · 조회 ' + article.views + '</span></div>' +
    '<h1 class="detail-title">' + cleanText(article.title) + '</h1>' +
    '<div class="headline-tags">' + tagBadges(article.tags) + '</div></header>' +
    '<section id="aiSummary" aria-live="polite" aria-labelledby="summaryHeading">' +
    '<h2 id="summaryHeading">AI 핵심 요약</h2><div id="summaryResult" role="status"></div></section>' +
    '<div class="detail-content">' + cleanText(article.content.replace(/^\s*광고\s*$/gm, '').trim()) + '</div>';
  detailBox.querySelector('.article-heading').prepend(articleTools('top'));
  detailBox.append(articleTools('bottom'));
  updateBookmark();
  changeFont(0);
  if (article.aiSummary || article.summaryError || summaryPending) displaySummary();
}

function articleTools(position) {
  const bar = el('articleTools').content.firstElementChild.cloneNode(true);
  const bottom = position === 'bottom';
  bar.setAttribute('aria-label', bottom ? '기사 하단 도구' : '기사 상단 도구');
  if (bottom) bar.classList.add('bottom-tools');
  const source = bar.querySelector('.source-link');
  const url = safeUrl(article.url);
  if (!url) source.remove();
  else {
    source.id = bottom ? 'sourceLinkBottom' : 'sourceLink';
    source.href = url;
    source.hidden = false;
  }
  const actions = {
    scrapButton: toggleScrap,
    fontSmaller: () => changeFont(-2),
    fontLarger: () => changeFont(2),
    copyButton: copyLink
  };
  for (const button of bar.querySelectorAll('[data-tool]')) {
    const name = button.dataset.tool;
    button.id = bottom ? name + 'Bottom' : name;
    button.onclick = actions[name];
  }
  return bar;
}

function toolButtons(name) {
  return document.querySelectorAll('#detailBox [data-tool="' + name + '"]');
}

// 2. 이전 글 / 다음 글 버튼 그리기
function drawPrevNext() {
  let box = document.getElementById("prevNextBox");
  if (!article) return;

  let html = "";

  if (currentIndex > 0) {
    let prev = navigationList[currentIndex - 1];
    html +=
      '<a href="detail.html?id=' + prev.id + '" class="prev-next-btn" style="--cat:' + catColor(prev.category) + '">' +
      '  <div class="sub-text">← 이전 글</div>' +
      "  <strong>" + cleanText(prev.title) + "</strong>" +
      '<div class="headline-tags">' + tagBadges(prev.tags) + '</div>' +
      "</a>";
  }

  if (currentIndex < navigationList.length - 1) {
    let next = navigationList[currentIndex + 1];
    html +=
      '<a href="detail.html?id=' + next.id + '" class="prev-next-btn" style="--cat:' + catColor(next.category) + '">' +
      '  <div class="sub-text">다음 글 →</div>' +
      "  <strong>" + cleanText(next.title) + "</strong>" +
      '<div class="headline-tags">' + tagBadges(next.tags) + '</div>' +
      "</a>";
  }

  box.innerHTML = html;
}

// 전체 기사에서 현재 분야와 다른 분야를 따로 고른다.
function relatedCard(item) {
  return '<a href="detail.html?id=' + item.id + '" class="related-card" style="--cat:' + catColor(item.category) + '">' +
    '<span class="badge-cat">' + cleanText(item.category) + '</span>' +
    '<h4>' + cleanText(item.title) + '</h4>' +
    '<div class="headline-tags">' + tagBadges(item.tags) + '</div>' +
    '<span class="related-source">' + cleanText(item.source) + ' · ' + cleanText(item.publishedAt) + '</span></a>';
}

function drawRelatedNews() {
  if (!article) return;
  const ranked = newsList.filter(item => item.id !== article.id && item.title !== article.title)
    .map(item => {
      const shared = item.tags.filter(t => article.tags.includes(t)).length;
      const personal = item.tags.filter(t => myTags.includes(t)).length;
      return {item, score: shared * 4 + personal};
    })
    .sort((a, b) => b.score - a.score || b.item.publishedAt.localeCompare(a.item.publishedAt));
  const same = [], other = [], extra = [];
  const categories = new Set();
  const titles = new Set();
  for (const {item} of ranked) {
    if (titles.has(item.title)) continue;
    titles.add(item.title);
    if (item.category === article.category) {
      if (same.length < 3) same.push(item);
    } else if (!categories.has(item.category)) {
      other.push(item);
      categories.add(item.category);
    } else if (extra.length < 3) extra.push(item);
    if (same.length === 3 && other.length === 3) break;
  }
  const empty = '<p class="sub-text">표시할 기사가 없습니다.</p>';
  el('sameHeading').style.setProperty('--cat', catColor(article.category));
  el('sameHeading').textContent = article.category + ' 분야';
  el('relatedBox').innerHTML = same.map(relatedCard).join('') || empty;
  el('otherBox').innerHTML = other.concat(extra).slice(0, 3).map(relatedCard).join('') || empty;
}

function changeFont(n) {
  fontSize = Math.max(12, Math.min(30, fontSize + n));
  el('detailBox').style.setProperty('--reading-size', fontSize + 'px');
  for (const button of toolButtons('fontSmaller')) button.disabled = fontSize === 12;
  for (const button of toolButtons('fontLarger')) button.disabled = fontSize === 30;
}

async function copyLink(event) {
  const label = event.currentTarget.querySelector('span');
  try {
    await navigator.clipboard.writeText(location.href);
    label.textContent = '복사 완료';
    setTimeout(() => { label.textContent = '링크 복사'; }, 2000);
  } catch { window.prompt('아래 링크를 복사하세요.', location.href); }
}

function updateBookmark() {
  const saved = scraps.includes(articleId);
  for (const button of toolButtons('scrapButton')) {
    button.setAttribute('aria-pressed', String(saved));
    button.title = !signedIn ? '로그인 후 북마크' : saved ? '북마크 취소' : '북마크 저장';
  }
}

function disableBookmarks(disabled) {
  for (const button of toolButtons('scrapButton')) button.disabled = disabled;
}

async function toggleScrap() {
  if (!signedIn) return openAuth('login');
  if (saving) return;
  saving = true;
  try {
    await requestApi('/api/me/scraps/' + articleId, scraps.includes(articleId) ? 'DELETE' : 'PUT');
    scraps = await requestApi('/api/me/scraps');
    updateBookmark();
  } catch (err) { showError(err); }
  finally { saving = false; }
}
function displaySummary() {
  const result = el('summaryResult');
  result.replaceChildren();
  result.setAttribute('aria-busy', String(summaryPending));
  if (article.aiSummary) {
    const list = document.createElement('ol');
    for (const line of article.aiSummary.split('\n')) {
      const item = document.createElement('li');
      item.textContent = line;
      list.append(item);
    }
    result.append(list);
  } else if (article.summaryError) {
    const retry = document.createElement('button');
    retry.className = 'btn-gray';
    retry.textContent = '다시 시도';
    retry.onclick = summarize;
    result.append(article.summaryError, ' ', retry);
  } else if (summaryPending) {
    const progress = document.createElement('progress');
    progress.setAttribute('aria-label', 'AI 핵심 요약 생성 중');
    const ad = document.createElement('aside');
    ad.id = 'summaryAd';
    ad.className = 'extra-ad';
    ad.innerHTML = '<span class="ad-label">광고</span><div id="summaryAdContent">MEWS · 내 관심사로 만나는 오늘의 뉴스</div>';
    result.append('본문에서 주요 사실과 배경을 골라 5줄로 정리하고 있어요…', progress, ad);
    renderAdContent(el('summaryAdContent'), currentAd);
  }
}

async function summarize() {
  if (summaryPending || article.aiSummary) return;
  summaryPending = true;
  article.summaryError = '';
  displaySummary();
  try {
    const data = await requestApi('/api/articles/' + articleId + '/summary', 'POST');
    article.aiSummary = data.summary;
  } catch (error) {
    article.summaryError = error.message;
  } finally {
    summaryPending = false;
    displaySummary();
  }
}
async function onAuthenticated(me, signup) {
  if (signup) return location.replace('/news/index.html?welcome=1');
  try {
    await setupUser(me);
    setupExtras(me);
    myTags = await requestApi("/api/me/tags");
    prioritizePanels(myTags);
    scraps = await requestApi('/api/me/scraps');
    drawDetail(); drawRelatedNews();
  } catch (err) { showError(err); }
}
async function init() {
  const validId = Number.isSafeInteger(articleId) && articleId > 0;
  try {
    const [me, detail] = await Promise.all([
      setupUser(), validId ? requestApi('/api/news/' + articleId) : null
    ]);
    setupExtras(me);
    article = detail;
    drawDetail();
    if (!article) return;
    drawTrip();
    if (!article.aiSummary) summarize();
  } catch (error) {
    el('protectedMain').hidden = false;
    showError(error);
    if (!article) drawDetail();
    return;
  }
  // 관련 기사나 즐겨찾기 응답이 느려도 본문과 요약은 먼저 표시한다.
  try {
    const owner = currentUser;
    if (signedIn) disableBookmarks(true);
    const [rows, saved, tags] = await Promise.all([
      requestApi('/api/news'), signedIn ? requestApi('/api/me/scraps') : [],
      signedIn ? requestApi('/api/me/tags') : []
    ]);
    newsList = rows.filter(row => !row.isDemo);
    if (owner === currentUser) {
      scraps = saved;
      myTags = tags;
      updateBookmark();
    }
    navigationList = selectedCategory !== '전체' && article.category === selectedCategory
      ? newsList.filter(row => row.category === selectedCategory) : newsList;
    currentIndex = navigationList.findIndex(a => a.id === articleId);
    if (currentIndex < 0) currentIndex = navigationList.length;
    prioritizePanels(myTags);
    drawPrevNext(); drawRelatedNews();
  } catch (err) { showError(err); }
  finally { disableBookmarks(false); }
}
function drawTrip() {
  if (params.get('from') !== 'metro') return;
  const nav = el('tripNav');
  nav.hidden = false;
  nav.innerHTML = '<a href="index.html#metro">뉴스 노선도로 돌아가기</a>';
  let trip;
  try { trip = JSON.parse(sessionStorage.getItem('metroTrip')); } catch { return; }
  if (!Array.isArray(trip?.ids) || !trip.ids.every(Number.isSafeInteger)) return;
  const index = trip.ids.indexOf(articleId);
  if (index < 0) return;
  try {
    const key = 'mews.read.' + (currentUser?.id ?? 'guest');
    const log = JSON.parse(localStorage.getItem(key) || '{}');
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('-');
    const ids = new Set(log[date] || []);
    ids.add(articleId);
    localStorage.setItem(key, JSON.stringify({[date]: [...ids]}));
  } catch { /* 저장소가 차단되어도 이동할 수 있다. */ }
  for (const [step, label] of [[-1, '‹ 이전 역'], [1, '다음 역 ›']]) {
    const id = trip.ids[index + step];
    if (!id) continue;
    const link = document.createElement('a');
    link.href = 'detail.html?id=' + id + '&from=metro';
    link.textContent = label;
    nav.append(link);
  }
}
init();
