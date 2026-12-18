// MEWS 뉴스 노선도 · 현재 선택한 분야와 태그를 메인과 공유한다.
// ---------- 1. 설정값 ----------
const MAX_TAGS = 5;          // 내 태그 최대 개수
const HOT_MAX = 5;           // 핫이슈선 역 개수
const LOOP_MAX = 8;          // 내 순환선에 올리는 기사 개수
const RECENT_HOURS = 24;     // 노선도에 올리는 기사 기준: 최근 24시간

// 1~4호선 (카테고리). side = 목록 창이 열리는 쪽 (누른 노선 반대쪽)
const CATS = [
  { name: "정치", no: 1, color: "#534AB7", side: "right", tx: 365, ty: 170 },
  { name: "경제", no: 2, color: "#D85A30", side: "left",  tx: 535, ty: 170 },
  { name: "사회", no: 3, color: "#378ADD", side: "left",  tx: 535, ty: 420 },
  { name: "문화", no: 4, color: "#D4537E", side: "right", tx: 365, ty: 420 }
];
const HOT_COLOR = "#E24B4A";
const LOOP_COLOR = "#1D9E75";
const SEARCH_COLOR = "#4e5968";

// 핫이슈 1위~5위 역의 x 위치 (1위가 가운데, 한강 다리와 이어짐)
const HOT_X = [450, 357, 543, 265, 635];
const HOT_Y = 62;

// 내 순환선 위 역 자리 (오른쪽 위에서 시작해 시계 방향, 환승역 자리는 피함)
const LOOP_SLOTS = [[493, 170], [535, 240], [535, 310], [493, 420], [407, 420], [365, 310], [365, 240], [407, 170]];

// 열차 모드
const MODES = {
  "출근": { icon: "🌞", text: "새 기사 먼저" },
  "퇴근": { icon: "🌙", text: "많이 본 기사 먼저" },
  "틈새": { icon: "☕", text: "딱 3개만" }
};


// ---------- 2. 화면 상태를 기억하는 변수 ----------
let newsList = [];       // 서버에서 받은 전체 기사
let recentList = [];     // 노선도에 올리는 기사 (최근 24시간)
let tagList = [];        // 고를 수 있는 전체 태그
let myTags = [];         // 내가 고른 태그
let scraps = [];         // 나중에 읽기(북마크)한 기사 id

let mode = "출근";        // 열차 모드
let focusLine = "";      // 목록을 열어 둔 노선 ("" = 전체 보기)
let listTab = "all";     // 목록 탭: "mine" = 내 기사, "all" = 전체
let listIds = [];        // 목록 창에 보이는 기사 id
let searchWord = "";     // 검색어
let searchIds = [];      // 검색 결과 기사 id
let routeOn = false;     // 열차를 탔는지 (순환선 역에 번호 붙이기)

let cardLine = "";       // 역 카드가 열린 노선
let cardIds = [];        // 역 카드의 이전/다음 순서
let cardIndex = 0;       // 역 카드의 지금 순서
let selectedId = 0;      // 노란 빛을 줄 역 (기사 id)

let pickerTags = [];     // 태그 고르기 창에서 고르는 중인 태그
let fontScale = 1;       // 지도 글자 크기 배율 (가−/가+)
let boardIndex = 0;      // 전광판 몇 번째 문구


// ---------- 3. 작은 도우미 함수 ----------

// "2026-12-16 07:30:00" → 날짜로
function toDate(text) {
  return new Date(String(text).replace(" ", "T"));
}

// "3시간 전" 같은 글자
function timeAgo(publishedAt) {
  let minutes = Math.floor((new Date() - toDate(publishedAt)) / 60000);
  if (isNaN(minutes)) return publishedAt;
  if (minutes < 60) return Math.max(1, minutes) + "분 전";
  if (minutes < 60 * 24) return Math.floor(minutes / 60) + "시간 전";
  return Math.floor(minutes / (60 * 24)) + "일 전";
}

// 지금 시각 "19:05"
function nowTime() {
  let d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

// 12040 → "12,040"
function comma(n) {
  return Number(n || 0).toLocaleString("ko-KR");
}

// 긴 글자 자르기
function shortText(text, length) {
  if (text.length > length) return text.slice(0, length) + "…";
  return text;
}

// 오늘 날짜 "2026-12-17"
function todayKey() {
  let d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// 브라우저 저장소 읽기 / 쓰기 (막힌 브라우저에서도 오류 없이)
function loadSaved(key, fallback) {
  try {
    let value = JSON.parse(localStorage.getItem(key));
    if (value === null || value === undefined) return fallback;
    return value;
  } catch (err) {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // 저장이 안 되면 그냥 넘어감
  }
}

// 오늘 읽은 기사
let readKey;
function isRead(id) {
  let log = loadSaved(readKey, {});
  let list = log[todayKey()] || [];
  return list.includes(id);
}
function findArticle(id) {
  for (let i = 0; i < newsList.length; i++) {
    if (newsList[i].id === id) return newsList[i];
  }
  return null;
}

// 기사 태그 중 내 태그와 겹치는 개수
function matchCount(article) {
  let count = 0;
  for (let i = 0; i < myTags.length; i++) {
    if (article.tags.includes(myTags[i])) count = count + 1;
  }
  return count;
}
function isMine(article) {
  return matchCount(article) > 0;
}

// 기사 태그 중 내 태그만 "#태그" 글자로
function myTagText(article) {
  let list = [];
  for (let i = 0; i < article.tags.length; i++) {
    if (myTags.includes(article.tags[i])) list.push("#" + article.tags[i]);
  }
  return list;
}

// 지금 시간에 맞는 열차 모드
function modeForNow() {
  let hour = new Date().getHours();
  if (hour >= 5 && hour < 10) return "출근";
  if (hour >= 16 && hour < 21) return "퇴근";
  return "틈새";
}

// 알림 (2초 뒤 사라짐)
let toastTimer = null;
function toast(text) {
  let box = document.getElementById("toast");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { box.hidden = true; }, 1800);
}


// ---------- 4. 노선도에 올릴 기사 고르기 ----------

// 최근 24시간 기사 (가장 최근 기사 시각부터 24시간 → 크롤링이 늦어도 노선도가 비지 않음)
function makeRecentList() {
  let real = [];
  for (let i = 0; i < newsList.length; i++) {
    if (!newsList[i].isDemo) real.push(newsList[i]);
  }
  if (real.length === 0) real = newsList.slice();

  let newest = 0;
  for (let i = 0; i < real.length; i++) {
    let time = toDate(real[i].publishedAt).getTime();
    if (time > newest) newest = time;
  }
  recentList = [];
  for (let i = 0; i < real.length; i++) {
    let time = toDate(real[i].publishedAt).getTime();
    if (newest - time <= RECENT_HOURS * 3600000) recentList.push(real[i]);
  }
  // 최신순
  recentList.sort(function (a, b) { return b.publishedAt.localeCompare(a.publishedAt); });
}

// 카테고리 기사 → { mine: 내 기사 id, other: 나머지 id }
function catIds(name) {
  let mine = [];
  let other = [];
  for (let i = 0; i < recentList.length; i++) {
    let a = recentList[i];
    if (a.category !== name) continue;
    if (isMine(a)) mine.push(a.id);
    else other.push(a.id);
  }
  return { mine: mine, other: other };
}

// 핫이슈선: 조회수 높은 순 5개
function hotIds() {
  let list = recentList.slice();
  list.sort(function (a, b) { return matchCount(b) - matchCount(a) || b.views - a.views; });
  let ids = [];
  for (let i = 0; i < list.length && i < HOT_MAX; i++) ids.push(list[i].id);
  return ids;
}

// 내 순환선: 내 태그와 많이 겹치는 순 (같으면 최신순) 8개
function loopIds() {
  let list = [];
  for (let i = 0; i < recentList.length; i++) {
    if (!myTags.length || isMine(recentList[i])) list.push(recentList[i]);
  }
  list.sort(function (a, b) { return matchCount(b) - matchCount(a); });   // 같으면 원래 순서(최신순) 유지
  let ids = [];
  for (let i = 0; i < list.length && i < LOOP_MAX; i++) ids.push(list[i].id);
  return ids;
}

// 열차 순서 (모드마다 다름): 안 읽은 기사 먼저, 읽은 기사는 뒤에
function trainIds() {
  let unread = [];
  let read = [];
  let ids = loopIds();
  for (let i = 0; i < ids.length; i++) {
    if (isRead(ids[i])) read.push(ids[i]);
    else unread.push(ids[i]);
  }
  if (mode === "출근") {
    unread.sort(function (a, b) { return findArticle(b).publishedAt.localeCompare(findArticle(a).publishedAt); });
  } else if (mode === "퇴근") {
    unread.sort(function (a, b) { return findArticle(b).views - findArticle(a).views; });
  } else {
    unread = unread.slice(0, 3);   // 틈새: 딱 3개만
    return unread;
  }
  return unread.concat(read);
}

function unreadCount() {
  let ids = loopIds();
  let count = 0;
  for (let i = 0; i < ids.length; i++) {
    if (!isRead(ids[i])) count = count + 1;
  }
  return count;
}

// 노선 정보 (이름, 배지, 색)
function lineInfo(key) {
  for (let i = 0; i < CATS.length; i++) {
    if (CATS[i].name === key) return { name: key + "선", badge: CATS[i].no, color: CATS[i].color, side: CATS[i].side };
  }
  if (key === "hot") return { name: "핫이슈선", badge: "H", color: HOT_COLOR, side: "right" };
  if (key === "loop") return { name: mode + " 열차", badge: "순", color: LOOP_COLOR, side: "right" };
  return { name: "'" + searchWord + "' 검색", badge: "🔍", color: SEARCH_COLOR, side: "right" };
}


// ---------- 5. 노선도 그리기 ----------

// 5-1. 노선 끝 "오늘 N" + 환승역 "⇄ N"
function drawCounts() {
  let html = "";
  for (let i = 0; i < CATS.length; i++) {
    let c = CATS[i];
    let ids = catIds(c.name);
    document.getElementById("count-" + c.name).textContent = "오늘 " + (ids.mine.length + ids.other.length);
    html += transferMarkup(c.name, c.tx, c.ty, ids.mine.length, false);
  }
  // 한강 다리 위 환승역 = 핫이슈 중 내 기사
  let hot = hotIds();
  let hotMine = 0;
  for (let i = 0; i < hot.length; i++) {
    if (isMine(findArticle(hot[i]))) hotMine = hotMine + 1;
  }
  html += transferMarkup("hot", 450, 170, hotMine, true);
  document.getElementById("transfers").innerHTML = html;
}

function transferMarkup(key, x, y, count, red) {
  let fill = red ? HOT_COLOR : "#fff";
  let stroke = count > 0 ? "#191f28" : "#c4c8ce";
  let color = red ? "#fff" : (count > 0 ? "#191f28" : "#a0a8b3");
  let half = count >= 10 ? 23 : 19;   // 두 자리 숫자면 조금 넓게
  return '<g data-transfer="' + key + '" onclick="openList(\'' + key + '\', \'mine\')">' +
    '<rect x="' + (x - half) + '" y="' + (y - 10) + '" width="' + (half * 2) + '" height="20" rx="10" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6" />' +
    '<text class="m-small" x="' + x + '" y="' + (y + 4) + '" text-anchor="middle" style="fill:' + color + '">⇄ ' + count + "</text></g>";
}

// 5-2. 핫이슈 역 1~5위
function drawHot() {
  let ids = hotIds();
  let html = "";
  for (let i = 0; i < ids.length; i++) {
    let x = HOT_X[i];
    let first = (i === 0);
    html += '<g data-station="hot" id="hot-st-' + ids[i] + '" onclick="clickHot(' + i + ')" onmouseenter="showHover(' + x + ', ' + (HOT_Y - 18) + ', ' + ids[i] + ')" onmouseleave="hideHover()">';
    if (selectedId === ids[i]) html += '<circle class="m-halo" cx="' + x + '" cy="' + HOT_Y + '" r="17" />';
    html += '<g class="m-st"><circle cx="' + x + '" cy="' + HOT_Y + '" r="' + (first ? 12 : 10) + '" fill="' + (first ? HOT_COLOR : "#fff") + '" stroke="' + HOT_COLOR + '" stroke-width="2.5" />';
    html += '<text class="m-small" x="' + x + '" y="' + (HOT_Y + 4) + '" text-anchor="middle" style="fill:' + (first ? "#fff" : "#c0392b") + '">' + (i + 1) + "</text></g></g>";
  }
  document.getElementById("hotStations").innerHTML = html;
}

// 5-3. 내 순환선: 가운데 글자, 역(초록 점), 읽은 만큼 간 열차, 열차 경로
function drawLoop() {
  // 가운데 글자: 내 순환선 / 내 태그(한 줄에 하나) / 오늘 내 기사 N
  let inside = "";
  if (myTags.length === 0) {
    inside += '<text class="m-label" x="450" y="285" text-anchor="middle">내 순환선</text>';
    inside += '<g onclick="event.stopPropagation(); openPicker()"><rect x="396" y="300" width="108" height="24" rx="12" fill="#1D9E75" /><text class="m-small" x="450" y="316" text-anchor="middle" style="fill:#fff">내 태그 고르기</text></g>';
  } else {
    let top = 292 - myTags.length * 8;
    inside += '<text class="m-label" x="450" y="' + top + '" text-anchor="middle">내 순환선</text>';
    for (let i = 0; i < myTags.length; i++) {
      inside += '<text class="m-count" x="450" y="' + (top + 20 + i * 15) + '" text-anchor="middle">#' + cleanText(myTags[i]) + "</text>";
    }
    let pillY = top + 20 + myTags.length * 15;
    inside += '<rect x="400" y="' + pillY + '" width="100" height="23" rx="11.5" fill="#E8F6F0" />';
    inside += '<text class="m-small" x="450" y="' + (pillY + 16) + '" text-anchor="middle" style="fill:#0F6E56">오늘 내 기사 ' + loopIds().length + "</text>";
  }
  document.getElementById("loopInside").innerHTML = inside;

  // 역(초록 점). 열차를 탔으면 읽을 순서 번호
  let ids = loopIds();
  let order = routeOn ? trainIds() : [];
  let html = "";
  for (let i = 0; i < ids.length; i++) {
    let id = ids[i];
    let x = LOOP_SLOTS[i][0];
    let y = LOOP_SLOTS[i][1];
    let read = isRead(id);
    let no = order.indexOf(id);
    let numbered = routeOn && no >= 0 && !read;

    html += '<g data-station="loop" id="loop-st-' + id + '" onclick="clickLoop(' + id + ')" onmouseenter="showHover(' + x + ', ' + (y - 16) + ', ' + id + ')" onmouseleave="hideHover()">';
    if (selectedId === id) html += '<circle class="m-halo" cx="' + x + '" cy="' + y + '" r="14" />';
    else if (numbered) html += '<circle class="m-halo still" cx="' + x + '" cy="' + y + '" r="14" />';
    html += '<g class="m-st">';
    if (numbered) {
      html += '<circle cx="' + x + '" cy="' + y + '" r="9" fill="#191f28" stroke="#fff" stroke-width="2" />';
      html += '<text x="' + x + '" y="' + (y + 4) + '" text-anchor="middle" style="fill:#fff;font-size:10px;font-weight:800">' + (no + 1) + "</text>";
    } else {
      html += '<circle cx="' + x + '" cy="' + y + '" r="6.5" fill="' + (read ? LOOP_COLOR : "#fff") + '" stroke="' + LOOP_COLOR + '" stroke-width="2.5" />';
      if (read) html += '<text x="' + x + '" y="' + (y + 3) + '" text-anchor="middle" style="fill:#fff;font-size:8px;font-weight:800">✓</text>';
    }
    html += "</g></g>";
  }
  document.getElementById("loopStations").innerHTML = html;

  // 읽은 만큼 앞으로 간 열차
  let path = document.getElementById("loopPath");
  let total = path.getTotalLength();
  let rate = ids.length ? (ids.length - unreadCount()) / ids.length : 0;
  let point = path.getPointAtLength(total * Math.min(rate, 0.97) + total * 0.04);
  document.getElementById("progressTrain").innerHTML =
    '<g transform="translate(' + point.x + " " + point.y + ')"><title>읽은 만큼 앞으로 가요</title>' +
    '<rect x="-8" y="-8" width="16" height="16" rx="4" fill="#3b3f46" /><rect x="-5" y="-5" width="4" height="5" rx="1" fill="#f5c26b" /><rect x="1" y="-5" width="4" height="5" rx="1" fill="#f5c26b" /></g>';

  // 열차를 타면 선로를 따라 점선이 흘러요
  let route = document.getElementById("routeLine");
  if (routeOn) {
    route.setAttribute("d", path.getAttribute("d"));
    route.style.display = "";
  } else {
    route.style.display = "none";
  }
}

// 5-4. 마우스를 올리면 기사 제목
function showHover(x, y, id) {
  let label = document.getElementById("hoverLabel");
  label.textContent = shortText(findArticle(id).title, 16);
  label.setAttribute("x", x);
  label.setAttribute("y", y);
  label.style.display = "";
}
function hideHover() {
  document.getElementById("hoverLabel").style.display = "none";
}

// 5-5. 고른 노선만 진하게, 나머지는 흐리게
function dimLines() {
  let groups = document.querySelectorAll("#metroMap [data-line]");
  for (let i = 0; i < groups.length; i++) {
    groups[i].style.opacity = (focusLine === "" || groups[i].dataset.line === focusLine) ? 1 : 0.18;
  }
  let transfers = document.querySelectorAll("#metroMap [data-transfer]");
  for (let i = 0; i < transfers.length; i++) {
    transfers[i].style.opacity = (focusLine === "" || transfers[i].dataset.transfer === focusLine) ? 1 : 0.25;
  }
  document.getElementById("hotStations").style.opacity = (focusLine === "" || focusLine === "hot") ? 1 : 0.25;
  document.getElementById("loopStations").style.opacity = (focusLine === "" || focusLine === "loop") ? 1 : 0.25;
}

// 5-6. 전체 다시 그리기
function drawAll() {
  makeRecentList();
  drawCounts();
  const shortcuts = document.getElementById('mobileStations');
  shortcuts.replaceChildren();
  hotIds().forEach((id, index) => {
    const button = document.createElement('button');
    button.textContent = (index + 1) + '  ' + findArticle(id).title;
    button.onclick = () => clickHot(index);
    shortcuts.append(button);
  });
  drawHot();
  drawLoop();
  dimLines();
  drawChips();
  drawBoard();
  document.getElementById("metroMap").style.setProperty("--fs", fontScale);
}


// ---------- 6. 노선 칩 줄 + 열차 타기 버튼 ----------
function chipMarkup(key, badge, color, text, small) {
  let on = (focusLine === key) ? " on" : "";
  return '<button type="button" class="metro-chip' + on + '" onclick="openList(\'' + key + '\', \'all\')">' +
    '<b style="background:' + color + '">' + badge + "</b>" + text + " <small>" + small + "</small></button>";
}

function drawChips() {
  document.getElementById("rideBtn").textContent = "🚇 " + mode + " 열차 타기";

  let html = '<button type="button" class="metro-chip all' + (focusLine === "" ? " on" : "") + '" onclick="closeList()">전체 보기</button>';
  html += chipMarkup("loop", "순", LOOP_COLOR, "내 순환선", loopIds().length);
  for (let i = 0; i < CATS.length; i++) {
    let ids = catIds(CATS[i].name);
    html += chipMarkup(CATS[i].name, CATS[i].no, CATS[i].color, CATS[i].name, "⇄" + ids.mine.length + " · " + (ids.mine.length + ids.other.length));
  }
  let hot = hotIds();
  let hotMine = 0;
  for (let i = 0; i < hot.length; i++) {
    if (isMine(findArticle(hot[i]))) hotMine = hotMine + 1;
  }
  html += chipMarkup("hot", "H", HOT_COLOR, "핫이슈선", "⇄" + hotMine + " · " + hot.length);
  html += '<span class="metro-chip-gap"></span><button type="button" class="metro-chip edit" onclick="openPicker()">＋ 내 태그 편집</button>';
  document.getElementById("chipBox").innerHTML = html;
}


// ---------- 7. 전광판 (5초마다 문구가 바뀜, 누르면 그 화면으로) ----------
function boardTexts() {
  if (recentList.length === 0) return ["아직 기사가 없어요 · 관리자 화면에서 기사를 모아 주세요"];

  // ① 내 새 기사가 가장 많은 역
  let best = CATS[0].name;
  let bestCount = -1;
  for (let i = 0; i < CATS.length; i++) {
    let line = catIds(CATS[i].name);
    let ids = myTags.length ? line.mine : line.other;
    let count = 0;
    for (let j = 0; j < ids.length; j++) {
      if (!isRead(ids[j])) count = count + 1;
    }
    if (count > bestCount) { bestCount = count; best = CATS[i].name; }
  }
  let texts = ["이번 역은 " + best + "역 · 새 기사 " + bestCount + "개 · " + nowTime()];

  // ② 내 태그 기사 중 가장 최신
  let latest = null;
  for (let i = 0; i < recentList.length; i++) {
    if (isMine(recentList[i])) { latest = recentList[i]; break; }
  }
  if (latest) texts.push(myTagText(latest)[0] + " 속보 · " + latest.title + " · " + timeAgo(latest.publishedAt));
  else texts.push("핫이슈 1위 · " + findArticle(hotIds()[0]).title);

  // ③ 열차 안내
  if (mode === "틈새") texts.push("틈새 열차 · 내 기사 딱 " + Math.min(3, unreadCount()) + "역만");
  else texts.push(mode + " 열차 · 아직 안 읽은 내 기사 " + unreadCount() + "역");
  return texts;
}

function drawBoard() {
  let texts = boardTexts();
  if (boardIndex >= texts.length) boardIndex = 0;
  document.getElementById("boardText").textContent = texts[boardIndex];
  let dots = "";
  for (let i = 0; i < texts.length; i++) dots += '<i class="' + (i === boardIndex ? "on" : "") + '"></i>';
  document.getElementById("boardDots").innerHTML = dots;
}

function nextBoard() {
  boardIndex = boardIndex + 1;
  drawBoard();
}

function clickBoard() {
  if (recentList.length === 0) return;
  if (boardIndex === 0) {
    let text = document.getElementById("boardText").textContent;
    for (let i = 0; i < CATS.length; i++) {
      if (text.includes(CATS[i].name + "역")) openList(CATS[i].name, myTags.length ? "mine" : "all");
    }
  } else if (boardIndex === 1) {
    openList("hot", "all");
  } else {
    openList("loop", "all");
  }
}


// ---------- 8. 목록 창 (누른 노선 반대쪽에 열림) ----------
function itemMarkup(id, color, rank) {
  let a = findArticle(id);
  let read = isRead(id);
  let mine = isMine(a);
  let dot = (mine && !read) ? "border-color:" + color + ";background:" + color : "";
  const tags = tagBadges(a.tags);
  return '<div class="metro-item" onclick="openArticle(' + id + ')">' +
    '<span class="metro-item-dot" style="' + dot + '"></span>' +
    "<div><b>" + (rank ? rank + "위 · " : "") + (read ? "✓ " : "") + cleanText(a.title) + "</b>" +
    '<div class="headline-tags" style="--cat:' + catColor(a.category) + '">' + tags + '</div>' +
    "<small>" + cleanText(a.source) + " · " + timeAgo(a.publishedAt) + " · 조회 " + comma(a.views) + "</small></div></div>";
}

function tabsMarkup(key, mineCount, allCount) {
  return '<div class="metro-tabs">' +
    '<button type="button" class="' + (listTab === "mine" ? "on" : "") + '" onclick="openList(\'' + key + '\', \'mine\', true)">⇄ 내 기사 ' + mineCount + "</button>" +
    '<button type="button" class="' + (listTab === "all" ? "on" : "") + '" onclick="openList(\'' + key + '\', \'all\', true)">전체 ' + allCount + "</button></div>";
}

// key = 정치/경제/사회/문화/hot/loop/search, tab = "mine"/"all", noTrain = true면 열차 움직임 없이
function openList(key, tab, noTrain) {
  closeCard();
  closeBrief();
  if (tab) listTab = tab;
  let info = lineInfo(key);
  let sub = "";
  let tabs = "";
  let body = "";
  listIds = [];

  if (key === "hot") {
    let hot = hotIds();
    let mine = [];
    for (let i = 0; i < hot.length; i++) {
      if (isMine(findArticle(hot[i]))) mine.push(hot[i]);
    }
    sub = "조회수 순위 · 최근 24시간";
    tabs = tabsMarkup(key, mine.length, hot.length);
    listIds = (listTab === "mine") ? mine : hot;
    for (let i = 0; i < listIds.length; i++) body += itemMarkup(listIds[i], info.color, hot.indexOf(listIds[i]) + 1);
    if (listIds.length === 0) body = '<div class="metro-sep">핫이슈 중 내 태그와 맞는 기사가 없어요.</div>';
  } else if (key === "loop") {
    listIds = trainIds();
    sub = MODES[mode].text + " · 안 읽은 내 기사 " + unreadCount() + "역";
    for (let i = 0; i < listIds.length; i++) body += itemMarkup(listIds[i], info.color, 0);
    if (listIds.length === 0) body = '<div class="metro-sep">최근 24시간에 내 태그와 맞는 기사가 없어요.</div>';
  } else if (key === "search") {
    listIds = searchIds.slice();
    sub = "검색 결과 " + listIds.length + "개";
    for (let i = 0; i < listIds.length; i++) body += itemMarkup(listIds[i], info.color, 0);
    if (listIds.length === 0) body = '<div class="metro-sep">검색 결과가 없어요. 다른 키워드로 찾아보세요.</div>';
  } else {
    let ids = catIds(key);
    sub = "오늘 " + (ids.mine.length + ids.other.length) + "개 · 내 태그 " + ids.mine.length + "개";
    tabs = tabsMarkup(key, ids.mine.length, ids.mine.length + ids.other.length);
    for (let i = 0; i < ids.mine.length; i++) body += itemMarkup(ids.mine[i], info.color, 0);
    listIds = ids.mine.slice();
    if (listTab === "mine" && ids.mine.length === 0) body += '<div class="metro-sep">아직 내 태그와 맞는 기사가 없어요. 전체에서 볼 수 있어요.</div>';
    if (listTab === "all") {
      if (ids.mine.length > 0) body += '<div class="metro-sep">⇄ 여기까지 내 기사</div>';
      for (let i = 0; i < ids.other.length; i++) body += itemMarkup(ids.other[i], info.color, 0);
      listIds = listIds.concat(ids.other);
    }
  }

  let panel = document.getElementById("listPanel");
  panel.innerHTML =
    '<div class="metro-panel-head"><div class="metro-panel-row">' +
    '<span class="metro-badge" style="background:' + info.color + '">' + info.badge + "</span>" +
    '<div><div class="metro-panel-name">' + cleanText(info.name) + '</div><div class="metro-panel-sub">' + cleanText(sub) + "</div></div>" +
    '<button type="button" class="metro-x" onclick="closeList()" title="닫기">✕</button></div>' + tabs + "</div>" +
    '<div class="metro-list" style="--line-color:' + info.color + '">' + body + "</div>";
  panel.className = "metro-panel " + info.side;
  panel.style.borderColor = info.color;
  panel.hidden = false;
  panel.dataset.key = key;

  focusLine = (key === "search") ? "" : key;
  routeOn = (key === "loop");
  drawLoop();
  dimLines();
  drawChips();
  if (!noTrain) runTrain(key);
}

function closeList() {
  parkTrain();
  document.getElementById("listPanel").hidden = true;
  focusLine = "";
  routeOn = false;
  selectedId = 0;
  closeCard();
  drawAll();
}


// ---------- 9. 역 카드 (동그라미를 누르면 역 근처에) ----------
function clickHot(rank) {
  openCard("hot", hotIds(), rank);
}

function clickLoop(id) {
  let ids = trainIds();
  let index = ids.indexOf(id);
  if (index < 0) {            // 틈새 열차에 안 들어간 역
    ids = loopIds();
    index = ids.indexOf(id);
  }
  openCard("loop", ids, index);
}

function openCard(key, ids, index) {
  closeBrief();
  cardLine = key;
  cardIds = ids;
  cardIndex = index;
  let id = ids[index];
  selectedId = id;
  drawHot();
  drawLoop();

  let card = document.getElementById("stationCard");
  card.hidden = true;
  // 열차가 그 역에 도착하면 카드를 보여줌
  moveTo(key, id, function () {
    if (cardIds[cardIndex] !== id) return;   // 그사이 다른 역을 눌렀으면 무시
    drawCard();
  });
}

function drawCard() {
  let id = cardIds[cardIndex];
  let a = findArticle(id);
  let info = lineInfo(cardLine);
  let prev = cardIds[cardIndex - 1];
  let next = cardIds[cardIndex + 1];
  let rank = (cardLine === "hot") ? " · " + (cardIndex + 1) + "위" : "";

  let html = '<button type="button" class="metro-x" onclick="closeCard()" title="닫기">✕</button>';
  html += '<div class="metro-card-title">' + (isRead(id) ? "✓ " : "") + cleanText(a.title) + "</div>";
  html += '<div class="metro-card-line" style="color:' + info.color + '">' + cleanText(info.name) + rank + "</div>";

  // 지하철 표지판: ‹ 이전 기사 | 3 / 6 | 다음 기사 ›
  html += '<div class="metro-sign" style="background:' + info.color + '">';
  html += '<span onclick="cardGo(-1)" style="opacity:' + (prev ? 1 : 0.55) + '">‹ ' + (prev ? cleanText(findArticle(prev).title) : "시점") + "</span>";
  html += '<strong style="border-color:' + info.color + ";color:" + info.color + '">' + (cardIndex + 1) + " / " + cardIds.length + "</strong>";
  html += '<span onclick="cardGo(1)" style="text-align:right;opacity:' + (next ? 1 : 0.55) + '">' + (next ? cleanText(findArticle(next).title) : "종점") + " ›</span>";
  html += "</div>";

  // 태그 · 출처 · 시간 · 조회수
  html += '<div class="metro-card-info">';
  html += tagBadges(a.tags);
  html += "<span>" + cleanText(a.source) + "</span><span>" + timeAgo(a.publishedAt) + "</span><span>조회 " + comma(a.views) + "</span></div>";

  // 버튼
  let saved = scraps.includes(id);
  html += '<div class="metro-card-btns">';
  html += '<button type="button" style="background:' + info.color + ';color:#fff" onclick="openCardArticle()">기사 보기</button>';
  html += '<button type="button" class="later" onclick="toggleLater(' + id + ')">' + (saved ? "🔖 저장됨" : "🔖 나중에") + "</button></div>";

  let card = document.getElementById("stationCard");
  card.style.setProperty('--cat', catColor(a.category));
  card.innerHTML = html;
  card.hidden = false;
  placeCard(document.getElementById(cardLine + "-st-" + id));
}

// 카드를 역 바로 아래(공간이 없으면 위)에 놓기
function placeCard(station) {
  let card = document.getElementById("stationCard");
  let stage = document.getElementById("stage").getBoundingClientRect();
  let w = card.offsetWidth;
  let h = card.offsetHeight;
  let x = (stage.width - w) / 2;
  let y = 60;
  if (station) {
    let r = station.getBoundingClientRect();
    x = r.left + r.width / 2 - stage.left - w / 2;
    y = r.bottom - stage.top + 12;
    if (y + h > stage.height - 8) y = r.top - stage.top - h - 12;
  }
  x = Math.max(10, Math.min(stage.width - w - 10, x));
  y = Math.max(50, Math.min(stage.height - h - 8, y));
  card.style.left = x + "px";
  card.style.top = y + "px";
}

function cardGo(step) {
  if (cardIds[cardIndex + step]) openCard(cardLine, cardIds, cardIndex + step);
}

function closeCard() {
  document.getElementById("stationCard").hidden = true;
  if (document.getElementById("listPanel").hidden) parkTrain();
  if (selectedId) {
    selectedId = 0;
    drawHot();
    drawLoop();
  }
}

// 나중에 읽기 (팀 북마크 API 그대로)
async function toggleLater(id) {
  if (!signedIn) { parent.document.getElementById('metroDialog').close(); return parent.openAuth('login'); }
  try {
    if (scraps.includes(id)) {
      await requestApi("/api/me/scraps/" + id, "DELETE");
    } else {
      await requestApi("/api/me/scraps/" + id, "PUT");
    }
    scraps = await requestApi("/api/me/scraps");
    parent.updateMetroUser(myTags, scraps);
    toast(scraps.includes(id) ? "나중에 읽기에 저장했어요" : "저장을 취소했어요");
    drawCard();
  } catch (err) {
    toast(err.message);
  }
}


// ---------- 10. 기사 열기 (detail.html로 이동) ----------
// 상세 화면에서 "이전 역 / 다음 역은"을 보여줄 수 있게 노선 정보를 잠깐 저장
function openArticle(id) {
  let key = document.getElementById("listPanel").dataset.key || "loop";
  goArticle(key, listIds, listIds.indexOf(id));
}

function openCardArticle() {
  goArticle(cardLine, cardIds, cardIndex);
}

function goArticle(key, ids, index) {
  let info = lineInfo(key);
  try {
    sessionStorage.setItem("metroTrip", JSON.stringify({ name: info.name, color: info.color, ids: ids }));
  } catch (err) {
    // 저장이 안 되면 상세 화면에서 띠만 안 보임
  }
  parent.location.href = "detail.html?id=" + ids[index] + "&from=metro";
}


// ---------- 11. 열차 움직임 ----------
let moverTimer = null;
let moverLine = "";      // 지금 움직이는 열차가 있는 노선
let moverLength = 0;     // 그 노선에서 열차 위치 (선로 길이 기준)

// 11-1. 노선을 누르면: 열차가 미끄러지듯 들어와 정차 (카테고리선은 가운데, 핫이슈선은 1위역)
function runTrain(key) {
  cancelAnimationFrame(moverTimer);
  let path = document.getElementById("path-" + key);
  if (!path) {             // 순환선·검색은 열차 없이 점선 경로만
    parkTrain();
    return;
  }
  let total = path.getTotalLength();
  let stop = (key === "hot") ? total * 0.5 : total * 0.45;
  moverLine = key;
  moverLength = stop;
  document.getElementById("progressTrain").style.display = "";

  let streak = document.getElementById("streak");
  streak.setAttribute("d", path.getAttribute("d"));
  streak.setAttribute("stroke-dasharray", "60 " + (total + 60));

  let start = performance.now();
  let duration = 900;
  function step(now) {
    let t = Math.min(1, (now - start) / duration);
    let ease = 1 - Math.pow(1 - t, 3);          // 처음엔 빠르고 끝에서 천천히
    let length = stop * ease;
    putMover(path.getPointAtLength(length));
    streak.setAttribute("stroke-dashoffset", -(length - 60));
    streak.setAttribute("opacity", 0.6 * (1 - t));
    if (t < 1) moverTimer = requestAnimationFrame(step);
  }
  moverTimer = requestAnimationFrame(step);
}

// 11-2. 역을 누르면: 열차가 선로를 따라 그 역까지 달려간 뒤 done()을 부름
function moveTo(key, id, done) {
  cancelAnimationFrame(moverTimer);
  let loop = (key === "loop");
  let path = document.getElementById(loop ? "loopPath" : "path-hot");
  let total = path.getTotalLength();
  let station = loop ? LOOP_SLOTS[loopIds().indexOf(id)] : [HOT_X[hotIds().indexOf(id)], HOT_Y];
  let target = lengthAt(path, station[0], station[1]);

  // 출발 위치: 같은 노선에 열차가 있으면 거기서, 아니면
  // 핫이슈선은 한강 다리(1위역), 순환선은 '읽은 만큼 간 열차' 자리에서
  let from = 0;
  if (moverLine === key) {
    from = moverLength;
  } else if (loop) {
    let move = document.querySelector("#progressTrain g").getAttribute("transform").match(/[-\d.]+/g);
    from = lengthAt(path, Number(move[0]), Number(move[1]));
  } else {
    from = HOT_X[0] - 215;
  }

  let distance = target - from;
  if (loop) distance = (target - from + total) % total;   // 순환선은 앞으로만 달림
  moverLine = key;
  moverLength = target;
  document.getElementById("streak").setAttribute("opacity", 0);
  if (loop) document.getElementById("progressTrain").style.display = "none";   // 열차는 한 대만 보이게

  let reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (Math.abs(distance) < 1 || reduce) {
    putMover(path.getPointAtLength(target));
    done();
    return;
  }

  let start = performance.now();
  let duration = Math.min(800, 250 + Math.abs(distance) * 2.2);   // 멀어도 0.8초
  function step(now) {
    let t = Math.min(1, (now - start) / duration);
    let ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // 천천히 출발 → 천천히 정차
    let length = from + distance * ease;
    if (loop) length = ((length % total) + total) % total;
    putMover(path.getPointAtLength(length));
    if (t < 1) moverTimer = requestAnimationFrame(step);
    else done();
  }
  moverTimer = requestAnimationFrame(step);
}

// 선로에서 (x, y)에 가장 가까운 위치 (선로 길이 기준)
function lengthAt(path, x, y) {
  let total = path.getTotalLength();
  let best = 0;
  let bestGap = 999999;
  for (let length = 0; length <= total; length = length + 2) {
    let p = path.getPointAtLength(length);
    let gap = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (gap < bestGap) { bestGap = gap; best = length; }
  }
  return best;
}

function putMover(point) {
  let mover = document.getElementById("mover");
  mover.style.display = "";
  mover.setAttribute("transform", "translate(" + point.x + " " + point.y + ")");
}

// 열차 치우기
function parkTrain() {
  cancelAnimationFrame(moverTimer);
  moverLine = "";
  document.getElementById("mover").style.display = "none";
  document.getElementById("streak").setAttribute("opacity", 0);
  document.getElementById("progressTrain").style.display = "";
}


// ---------- 12. 검색 ----------
function startSearch(event) {
  event.preventDefault();
  let word = document.getElementById("searchInput").value.trim();
  if (word === "") {
    toast("키워드를 입력해 주세요");
    return;
  }
  searchWord = word;
  searchIds = [];
  let w = word.toLowerCase();
  for (let i = 0; i < newsList.length; i++) {
    let a = newsList[i];
    let text = (a.title + " " + (a.summary || "") + " " + a.category + " " + a.tags.join(" ")).toLowerCase();
    if (text.includes(w)) searchIds.push(a.id);
  }
  openList("search", "all");
}


// ---------- 13. 오늘 브리핑 서랍 (열차 모드 + 날씨·운세·종목) ----------
function toggleBrief() {
  let panel = document.getElementById("briefPanel");
  if (panel.hidden) {
    closeCard();
    drawTrainCard();
    panel.hidden = false;
  } else {
    closeBrief();
  }
}

function closeBrief() {
  document.getElementById("briefPanel").hidden = true;
}

function drawTrainCard() {
  let html = '<div class="metro-modes">';
  let names = Object.keys(MODES);
  for (let i = 0; i < names.length; i++) {
    let name = names[i];
    html += '<button type="button" class="' + (name === mode ? "on" : "") + '" onclick="changeMode(\'' + name + '\')">' + MODES[name].icon + " " + name + "</button>";
  }
  html += "</div>";

  // 열차 진행 막대: 내 기사 N역 중 몇 역 읽었는지
  let total = (mode === "틈새") ? Math.min(3, unreadCount()) : loopIds().length;
  let done = (mode === "틈새") ? 0 : loopIds().length - unreadCount();
  let width = total > 1 ? Math.min(done, total - 1) / (total - 1) * 100 : 0;
  html += '<div class="metro-train-title"><b>' + mode + " 열차</b><small>" + MODES[mode].text + "</small></div>";
  html += '<div class="metro-mini"><span class="metro-mini-done" style="width:' + width + '%"></span>';
  for (let i = 0; i < total; i++) {
    let cls = (i < done) ? "read" : (i === done ? "now" : "");
    html += '<i class="' + cls + '">' + (i === Math.min(done, total - 1) ? "<em>🚇</em>" : "") + "</i>";
  }
  html += "</div>";
  html += '<div class="metro-mini-row"><span>내 기사 <b>' + total + "역</b></span><span>" + (done ? "<b>" + done + "</b>역 통과 · " : "") + "남은 역 <b>" + (total - done) + "</b></span></div>";
  html += '<button type="button" class="metro-ride" onclick="openList(\'loop\', \'all\')">' + mode + " 열차 타기</button>";
  document.getElementById("trainCard").innerHTML = html;
}

function changeMode(name) {
  mode = name;
  drawTrainCard();
  drawChips();
  drawBoard();
  if (!document.getElementById("listPanel").hidden && focusLine === "loop") openList("loop", "all", true);
}


// ---------- 14. 내 태그 편집 (최대 5개) ----------
function openPicker() {
  if (!signedIn) { parent.document.getElementById('metroDialog').close(); return parent.openAuth('login'); }
  pickerTags = myTags.slice();
  document.getElementById("pickerMessage").textContent = "";
  document.getElementById("tagPicker").hidden = false;
  drawPicker();
}

function closePicker() {
  document.getElementById("tagPicker").hidden = true;
}

function drawPicker() {
  document.getElementById("pickerCount").textContent = pickerTags.length + " / " + MAX_TAGS;
  let box = document.getElementById("pickerTags");
  box.innerHTML = "";
  for (let i = 0; i < tagList.length; i++) {
    let name = tagList[i].name;
    let button = document.createElement("button");
    button.type = "button";
    button.className = pickerTags.includes(name) ? "metro-picker-tag on" : "metro-picker-tag";
    button.textContent = name;
    button.title = tagList[i].description || name;
    button.onclick = function () { clickPickerTag(name); };
    box.appendChild(button);
  }
}

function clickPickerTag(name) {
  let message = document.getElementById("pickerMessage");
  message.textContent = "";
  if (pickerTags.includes(name)) {
    pickerTags.splice(pickerTags.indexOf(name), 1);
  } else if (pickerTags.length >= MAX_TAGS) {
    message.textContent = "태그는 최대 5개예요. 다른 태그를 먼저 빼 주세요.";
    return;
  } else {
    pickerTags.push(name);
  }
  drawPicker();
}

async function savePicker() {
  try {
    myTags = await requestApi("/api/me/tags", "PUT", { tags: pickerTags });
    closePicker();
    closeList();
    parent.updateMetroUser(myTags, scraps);
    toast("내 태그를 저장했어요");
  } catch (err) {
    document.getElementById("pickerMessage").textContent = err.message;
  }
}


// ---------- 15. 글자 크기 (브라우저에 기억) ----------
function changeFont(step) {
  fontScale = Math.round((fontScale + step) * 10) / 10;
  fontScale = Math.min(1.3, Math.max(0.8, fontScale));
  save("metroFont", fontScale);
  document.getElementById("metroMap").style.setProperty("--fs", fontScale);
  toast("글자 크기 " + Math.round(fontScale * 100) + "%");
}


// ---------- 16. 버튼 연결 ----------
function connectButtons() {
  document.getElementById("briefBtn").onclick = toggleBrief;
  document.getElementById("briefClose").onclick = closeBrief;
  document.getElementById("rideBtn").onclick = function () { openList("loop", "all"); };
  document.getElementById("searchForm").onsubmit = startSearch;
  document.getElementById("board").onclick = clickBoard;
  document.getElementById("fontUp").onclick = function () { changeFont(0.1); };
  document.getElementById("fontDown").onclick = function () { changeFont(-0.1); };
  document.getElementById("pickerCancel").onclick = closePicker;
  document.getElementById("pickerSave").onclick = savePicker;

  // 지도의 노선(선)을 누르면 그 노선 목록
  let lines = document.querySelectorAll("#metroMap [data-line]");
  for (let i = 0; i < lines.length; i++) {
    let key = lines[i].dataset.line;
    lines[i].onclick = function () { openList(key, "all"); };
  }

  // Esc 키로 카드·서랍 닫기
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeCard();
      closeBrief();
    }
  });
}


// 메인에서 선택한 카테고리와 태그로만 노선을 구성한다.
function initMetro() {
  if (parent === window || !parent.metroData) return location.replace('index.html#metro');
  const data = parent.metroData();
  signedIn = !!data.user;
  readKey = "mews.read." + (data.user?.id ?? "guest");
  newsList = data.rows;
  tagList = data.options;
  myTags = data.tags;
  scraps = data.saved;
  connectButtons();
  fontScale = loadSaved('metroFont', innerWidth <= 720 ? 1.3 : 1);
  mode = modeForNow();
  drawAll();
  setInterval(nextBoard, 5000);
}
initMetro();
