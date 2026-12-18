// 메인과 기사 상세에서 같은 생활·금융 패널을 사용한다.
document.getElementById('newsSidebar').insertAdjacentHTML('beforeend', `
      <!-- 오늘(1시간 단위 2개)·내일 날씨 -->
      <section class="box extra-panel" id="weatherPanel">
        <div class="extra-head"><h2>날씨 <span id="weatherCity" class="sub-text"></span></h2></div>
        <div id="weatherNow" class="weather-now"></div>
        <div id="weatherChart" class="weather-chart"></div>
        <p class="weather-label">내일 <span id="weatherTomorrowDate"></span></p>
        <div id="weatherTomorrow" class="weather-tomorrow"></div>
        <p id="weatherMessage" class="sub-text" role="status"></p>
      </section>
      <section class="box extra-panel" id="busPanel">
        <div class="extra-head"><h2>서울 버스</h2></div>
        <form class="extra-search" id="stationForm">
          <input id="stationQuery" required minlength="2" maxlength="40" placeholder="정류장 이름 또는 번호" aria-label="정류장 이름 또는 번호">
          <button class="btn-blue">검색</button>
        </form>
        <p class="sub-text" id="busMessage" role="status"></p>
        <div id="busResults"></div>
      </section>
      <!-- 별자리 오늘의 운세: 별자리를 고르면 내 정보에 저장되고, '별자리 변경'을 누르면 다시 고를 수 있음 -->
      <section class="box extra-panel" id="fortunePanel">
        <div class="extra-head"><h2>오늘의 별자리 운세</h2><button id="zodiacChange" class="link-btn" type="button" aria-expanded="false" hidden>별자리 변경</button></div>
        <div id="zodiacPicker" hidden>
          <label for="zodiacSelect" class="sub-text">내 별자리를 골라주세요.</label>
          <select id="zodiacSelect"></select>
        </div>
        <p id="zodiacName" class="fortune-sign" hidden></p>
        <p id="fortuneText" class="fortune-text"></p>
        <p id="fortuneMessage" class="sub-text" role="status"></p>
      </section>
`);
document.getElementById('marketSidebar').innerHTML = `
      <section class="box extra-panel" id="exchangePanel">
        <div class="extra-head"><h2>기준 환율</h2><button id="rateRefresh" class="btn-gray">새로고침</button></div>
        <ul id="rateList" class="extra-list"></ul>
        <p class="sub-text" id="rateDate" role="status"></p>
      </section>
      <section class="box extra-panel" id="stockPanel">
        <div class="extra-head"><h2><span id="stockTitle">관심 종목</span> <span id="stockCount" class="sub-text">0/5</span></h2><button id="stockRefresh" class="btn-gray">새로고침</button></div>
        <ul id="stockList" class="extra-list"></ul>
        <a class="stock-login" href="/?page=login">로그인하고 관심 종목 등록하기 →</a>
        <form id="stockSearch" class="extra-search"><input id="stockQuery" placeholder="종목명 또는 코드" aria-label="종목 검색" required/><button class="btn-blue">검색</button></form>
        <div id="stockResults" hidden><select id="stockSelect" aria-label="종목 검색 결과"></select><button id="stockAdd" class="btn-blue">등록</button></div>
        <p id="stockMessage" class="sub-text" role="status"></p>
      </section>
      <section id="sideAd" class="box extra-ad" hidden><div id="sideAdContent"></div><span class="ad-label">광고</span></section>
`;

// 관심종목과 광고를 메인 화면에 연결합니다. (기사 수집 버튼·상태는 관리자 페이지에만 있음)
let currentUser = null;
let stockBusy = false;
let stockCount = 0;
let crawlWasRunning = sessionStorage.getItem('crawlAdSkipped') === '1';
// 로그인 광고 화면에서 '기다리지 않고 기사 보기'를 눌렀으면 이번 수집 광고는 다시 띄우지 않음
let crawlSkipped = sessionStorage.getItem('crawlAdSkipped') === '1';
sessionStorage.removeItem('crawlAdSkipped');
let crawlBusy = false;

function el(id) { return document.getElementById(id); }
function stockMessage(message) { el('stockMessage').textContent = message; }

async function loadStocks() {
  if (stockBusy) return;
  const owner = currentUser;
  stockBusy = true;
  el('stockRefresh').disabled = true;
  stockMessage('시세를 불러오는 중…');
  try {
    const rows = await requestApi(owner ? '/api/my-stocks' : '/api/stocks/featured');
    if (owner !== currentUser) return;
    stockCount = rows.length;
    el('stockCount').textContent = owner ? stockCount + '/5' : '';
    el('stockList').innerHTML = '';
    for (const s of rows) {
      const li = document.createElement('li');
      const price = s.price;
      li.innerHTML = `<div><strong>${cleanText(s.stock_name)}</strong><small>${cleanText(s.stock_code)}</small></div><div class="stock-quote">${price ? `<strong>${Number(price.price).toLocaleString()}원</strong><small class="${price.change > 0 ? 'stock-up' : price.change < 0 ? 'stock-down' : ''}">${price.change > 0 ? '▲ ' : price.change < 0 ? '▼ ' : ''}${Math.abs(price.rate)}%</small>` : '<small>시세 없음</small>'}</div>`;
      el('stockList').appendChild(li);
      if (!owner) continue;
      const remove = document.createElement('button');
      remove.className = 'btn-gray'; remove.textContent = '×'; remove.setAttribute('aria-label', s.stock_name + ' 삭제');
      remove.onclick = () => removeStock(s.stock_code, remove);
      li.appendChild(remove);
    }
    if (!owner) { stockMessage(''); return; }
    if (!rows.length) el('stockList').innerHTML = '<li class="sub-text">등록한 종목이 없습니다.</li>';
    el('stockSearch').hidden = stockCount >= 5;
    if (stockCount >= 5) el('stockResults').hidden = true;
    stockMessage(stockCount >= 5 ? '관심 종목은 최대 5개입니다.' : '');
  } catch (err) { stockMessage(err.message); }
  finally {
    stockBusy = false;
    el('stockRefresh').disabled = false;
    if (owner !== currentUser) loadStocks();
  }
}
async function searchStocks(e) {
  e.preventDefault();
  const q = el('stockQuery').value.trim();
  if (!q) return;
  el('stockResults').hidden = true;
  stockMessage('검색 중…');
  try {
    const rows = await requestApi('/api/stocks/search?q=' + encodeURIComponent(q));
    el('stockSelect').replaceChildren();
    for (const row of rows) {
      const option = document.createElement('option');
      option.value = row.code; option.textContent = `${row.name} (${row.code}) ${row.group_name || ''}`;
      el('stockSelect').appendChild(option);
    }
    el('stockResults').hidden = !rows.length || stockCount >= 5;
    stockMessage(rows.length ? '' : '검색 결과가 없습니다.');
  } catch (err) { stockMessage(err.message); }
}
async function addStock() {
  const code = el('stockSelect').value;
  if (!code || stockCount >= 5 || stockBusy) return;
  el('stockAdd').disabled = true;
  try {
    await requestApi('/api/my-stocks', 'POST', {code});
    el('stockQuery').value = ''; el('stockResults').hidden = true;
    await loadStocks();
  } catch (err) { stockMessage(err.message); }
  finally { el('stockAdd').disabled = false; }
}
async function removeStock(code, button) {
  if (stockBusy) return;
  button.disabled = true;
  try { await requestApi('/api/my-stocks/' + encodeURIComponent(code), 'DELETE'); await loadStocks(); }
  catch (err) { stockMessage(err.message); }
  finally { button.disabled = false; }
}
// 선택한 주제와 가까운 패널을 먼저 보여 주되 실제 시세와 예보 값은 유지한다.
function prioritizePanels(tags) {
  const transport = tags.includes('교통') || (selectedCategory === '사회' && !tags.includes('환경·기후'));
  const investment = tags.includes('증시·투자') || (selectedCategory === '경제' && !tags.includes('거시경제'));
  el('busPanel').style.order = transport ? 1 : 2;
  el('weatherPanel').style.order = transport ? 2 : 1;
  el('fortunePanel').style.order = 3;
  el('stockPanel').style.order = investment ? 1 : 2;
  el('exchangePanel').style.order = investment ? 2 : 1;
  el('sideAd').style.order = 3;
}
let adRequest = 0;
let selectedCategory = '전체';
function setCategory(category) {
  selectedCategory = category;
  sessionStorage.setItem('mews.category.' + (currentUser?.id ?? 'guest'), category);
  loadAd();
}

let currentAd = null;
function renderAdContent(box, ad) {
  if (!box || !ad) return;
  // 서버가 제공하는 동일 출처 광고 파일만 이미지로 사용한다.
  if (ad.image_url?.startsWith('/api/ad-files/')) {
    const img = document.createElement('img');
    img.alt = ad.text;
    img.onerror = () => img.replaceWith(ad.text);
    img.src = ad.image_url;
    box.replaceChildren(img);
  } else box.textContent = ad.text;
}

async function loadAd(rotate = false) {
  const version = ++adRequest;
  currentAd = null;
  try {
    const owner = currentUser;
    const path = '/api/ads/me?' + new URLSearchParams({rotate, category: selectedCategory});
    const ad = await requestApi(owner ? path : '/api/ads/default');
    if (owner !== currentUser || version !== adRequest) return;
    currentAd = ad;
    for (const id of ['sideAdContent', 'crawlAdContent', 'summaryAdContent']) {
      renderAdContent(el(id), ad);
    }
    el('sideAd').hidden = false;
  } catch (err) { if (version === adRequest) el('sideAd').hidden = true; }
}
async function checkCrawl() {
  if (crawlBusy) return;
  crawlBusy = true;
  try {
    const s = await requestApi('/api/crawl/status');
    if (s.running && !crawlWasRunning) crawlSkipped = false;
    el('crawlAd').hidden = !s.running || crawlSkipped;
    if (!s.running && crawlWasRunning) await refreshNews();
    crawlWasRunning = s.running;
  } catch (err) { /* 상태 확인 실패는 다음 확인 때 다시 시도 */ }
  finally { crawlBusy = false; }
}
// ---------- 별자리 오늘의 운세 ----------
// 선택 목록에는 한글 이름을 보여주고, 서버에는 option의 value(영어 코드, 예: aries)를 보냄
let mySign = null;          // 지금 저장된 내 별자리 {code, name, symbol, period}
let fortuneRequest = 0;     // 늦게 도착한 이전 응답은 무시하기 위한 번호

function fortuneMessage(message) { el('fortuneMessage').textContent = message; }

function openZodiacPicker(open) {
  el('zodiacPicker').hidden = !open;
  el('zodiacChange').textContent = open ? '취소' : '별자리 변경';
  el('zodiacChange').setAttribute('aria-expanded', open);
  if (open) el('zodiacSelect').value = mySign ? mySign.code : '';
}

async function loadZodiacSigns() {
  const signs = await requestApi('/api/zodiac/signs');
  const select = el('zodiacSelect');
  select.replaceChildren(new Option('별자리를 선택하세요', ''));
  for (const s of signs) select.appendChild(new Option(`${s.symbol} ${s.name} (${s.period})`, s.code));
}

async function loadFortune() {
  const myRequest = ++fortuneRequest;
  el('fortuneText').textContent = '';
  fortuneMessage('오늘의 운세를 불러오는 중…');
  try {
    const data = await requestApi('/api/me/horoscope');
    if (myRequest !== fortuneRequest) return;
    mySign = data.sign;
    el('zodiacChange').hidden = !mySign;
    if (!mySign) {                       // 아직 별자리를 안 골랐으면 선택 목록부터 보여줌
      el('zodiacName').hidden = true;
      openZodiacPicker(true);
      fortuneMessage('');
      return;
    }
    el('zodiacName').innerHTML = `${cleanText(mySign.symbol)} ${cleanText(mySign.name)}<small>${cleanText(mySign.period)}</small>`;
    el('zodiacName').hidden = false;
    el('fortuneText').textContent = data.text;
    fortuneMessage(data.date + ' 기준 · 재미로 보는 운세예요.');
  } catch (err) {
    if (myRequest === fortuneRequest) fortuneMessage('');   // 실패하면 아무 말도 띄우지 않음
  }
}

async function saveZodiac() {
  const code = el('zodiacSelect').value;
  if (!code) return;
  el('zodiacSelect').disabled = true;
  try {
    mySign = await requestApi('/api/me/zodiac', 'PUT', {sign: code});
    openZodiacPicker(false);
    el('zodiacChange').hidden = false;
    await loadFortune();
  } catch (err) { fortuneMessage(''); }
  finally { el('zodiacSelect').disabled = false; }
}

async function setupFortune() {
  el('zodiacChange').onclick = () => openZodiacPicker(el('zodiacPicker').hidden);
  el('zodiacSelect').onchange = saveZodiac;
  try { await loadZodiacSigns(); }
  catch (err) { fortuneMessage(''); return; }
  loadFortune();
}

function setupExtras(me) {
  currentUser = me;
  selectedCategory = sessionStorage.getItem('mews.category.' + (me?.id ?? 'guest')) || '전체';
  if (!el('rateRefresh').onclick) {
    el('stationForm').onsubmit = searchBus;
    el('rateRefresh').onclick = loadRates;
    loadRates();
  }
  el('stockTitle').textContent = me ? '관심 종목' : '주요 종목';
  el('stockCount').textContent = '';
  el('stockList').replaceChildren();
  el('stockRefresh').onclick = loadStocks;
  el('stockSearch').onsubmit = searchStocks;
  el('stockAdd').onclick = addStock;
  if (el('crawlSkip')) el('crawlSkip').onclick = () => { crawlSkipped = true; el('crawlAd').hidden = true; };
  loadStocks(); loadAd(true);
  if (!el('weatherNow').hasChildNodes()) loadWeather();
  if (!me) return;
  setupFortune();
  if (!el("crawlAd")) return;
  checkCrawl();
  const timer = setInterval(checkCrawl, 5000);
  window.addEventListener('pagehide', () => clearInterval(timer), {once: true});
}

async function loadRates() {
  el('rateRefresh').disabled = true;
  el('rateDate').textContent = '환율 확인 중…';
  try {
    const {rates, date} = await requestApi('/api/exchange-rates');
    el('rateList').replaceChildren();
    for (const [code, name] of Object.entries({USD:'미국 1달러', EUR:'유럽 1유로', JPY100:'일본 100엔'})) {
      const row = document.createElement('li');
      const price = document.createElement('strong');
      price.textContent = rates[code].toLocaleString('ko-KR', {minimumFractionDigits:2}) + '원';
      row.append(name, price);
      el('rateList').append(row);
    }
    el('rateDate').textContent = date ? date + ' 기준' : '';
  } catch (error) { el('rateDate').textContent = error.message; }
  finally { el('rateRefresh').disabled = false; }
}

let busVersion = 0;
async function searchBus(event, station) {
  event?.preventDefault();
  const version = ++busVersion;
  const box = el('busResults');
  const message = el('busMessage');
  box.replaceChildren();
  message.textContent = '조회 중…';
  try {
    const path = station ? 'arrivals?ars_id=' + encodeURIComponent(station.ars_id)
                         : 'stations?q=' + encodeURIComponent(el('stationQuery').value.trim());
    const rows = await requestApi('/api/bus/' + path);
    if (version !== busVersion) return;
    message.textContent = !rows.length ? '검색 결과가 없습니다.' : station ? station.name + ' 도착 예정' : '정류장을 선택하세요.';
    if (station) {
      const refresh = document.createElement('button');
      refresh.className = 'btn-gray';
      refresh.textContent = '도착 정보 새로고침';
      refresh.onclick = () => searchBus(null, station);
      box.append(refresh);
    }
    for (const row of rows) {
      const item = document.createElement(station ? 'p' : 'button');
      if (station) item.textContent = [row.route, row.direction, row.first, row.second].filter(Boolean).join(' · ');
      else {
        item.textContent = row.name + ' · ' + row.ars_id;
        item.onclick = () => searchBus(null, row);
      }
      box.append(item);
    }
  } catch (error) { if (version === busVersion) message.textContent = error.message; }
}

// 팀원 브리핑처럼 제목으로 패널을 열고 닫는다. 새로고침 버튼은 독립적으로 유지한다.
const panelIcons = {
  weatherPanel: 'M7 16a5 5 0 1 1 9-5 4 4 0 1 1 1 8H7a3 3 0 1 1 0-6h2 M12 1v2 M3 5l2 2 M21 5l-2 2',
  busPanel: 'M5 17V6q0-3 3-3h8q3 0 3 3v11q0 2-2 2H7q-2 0-2-2ZM5 12h14M8 19v2m8-2v2M8 15h1m6 0h1',
  fortunePanel: 'M10 3q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6m-3-3h6',
  exchangePanel: 'M3 7h17l-4-4m5 14H4l4 4',
  stockPanel: 'M3 19h18M3 15l6-6 4 4 8-9m-6 0h6v6'
};
for (const [id, path] of Object.entries(panelIcons)) {
  const panel = el(id);
  const head = panel.querySelector('.extra-head');
  const title = head.querySelector('h2');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'panel-toggle';
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
  const label = document.createElement('span');
  label.append(...title.childNodes);
  toggle.append(label);
  title.append(toggle);
  const wrap = document.createElement('div');
  const content = document.createElement('div');
  wrap.className = 'panel-content';
  wrap.id = id + 'Body';
  while (head.nextSibling) content.append(head.nextSibling);
  wrap.append(content);
  panel.append(wrap);
  toggle.setAttribute('aria-controls', wrap.id);
  toggle.setAttribute('aria-expanded', 'true');
  toggle.onclick = () => {
    wrap.inert = !wrap.inert;
    toggle.setAttribute('aria-expanded', String(!wrap.inert));
    panel.classList.toggle('folded', wrap.inert);
  };
}
