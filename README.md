# MEWS · 퍼스널 리포트

## 관리자 기사 목록

마이페이지의 관리자 모드에서 기사 관리로 이동하면 전체 수집 기사에서 제목 검색과 분야 필터를 적용할 수 있습니다. 발행일이 최신인 순서로 30건씩 표시하며 발행 시각이 같으면 기사 번호가 큰 기사가 먼저 나옵니다. 목록은 30초마다, 수집 중에는 5초마다 갱신됩니다. 다른 탭에서 돌아오거나 수집이 끝나면 바로 갱신됩니다.

관리자 전용 `GET /api/admin/articles`는 `page`(1부터), `category`(빈 값이면 전체), `q`(제목 검색어)를 받습니다. 응답은 현재 페이지의 `items`, 현재 페이지 번호 `page`, 총 페이지 수 `pages`, 조건에 맞는 전체 기사 수 `total`을 포함합니다.

## 노선도에서 기사 읽기

**전체 보기**에서는 정치·경제·사회·문화의 기사 역과 전체 조회수 상위 5건의 핫이슈선을 표시합니다. 왼쪽 버튼으로 분야를 선택하고 검색창에서 기사 제목, 요약, 분야, 태그를 검색할 수 있습니다. 전광판은 7초마다 다음 핫이슈로 넘어갑니다.

**태그 환승**은 같은 태그, 공통 핵심 단어, 관련 주제 그룹 순으로 연결합니다. 기본 지도에서는 최대 다섯 쌍을 표시하며 기사 카드를 열면 연결된 기사와 연결 이유를 확인할 수 있습니다. 북마크 버튼은 기사 카드와 상세 화면에 표시됩니다.

**상단 추천 모드**는 맞춤 뉴스, 출근길 베스트, 퇴근길 베스트, 지금 이 순간 중 선택합니다. 맞춤 뉴스는 관심 태그와 개인화 점수, 출근길은 최근 24시간과 관심사, 퇴근길은 조회수를 기준으로 합니다. 출퇴근 모드는 미열람 기사를 먼저 배치합니다. 지금 이 순간은 분야별 최신 미열람 기사 최대 3건, 나머지 모드는 분야별 최대 6건입니다.

메인과 노선도에서 기사를 열면 상단에 **← 이전역 · 뉴스 노선도 · 다음역 →**이 표시됩니다. 이전역과 다음역은 기사를 선택한 목록의 순서를 따릅니다. 메인에서 가운데 버튼을 누르면 현재 기사가 노선도에 표시됩니다. 두 경로 모두 같은 열람·북마크 기록과 개인화 모델을 사용합니다.

노선도에서 기사를 열고 **뉴스 노선도**를 누르면 같은 탭의 검색어, 목록 순서, 스크롤 위치, 선택한 역과 열차 모드가 복원됩니다. 탭마다 최근 6회 이동을 기억합니다. 원문은 새 탭으로 열립니다.

- 핫이슈선은 전체 기사 누적 조회수 상위 5건을 보여 줍니다. 기사 상세에서도 해당 순위 안에서 이동합니다.
- 관리자 권한이 있는 회원은 마이페이지에서 **관리자 모드**로 이동할 수 있습니다.

## 2026-12-22 맞춤 추천과 노선도

- [TF-IDF 추천 모델](backend/recommend.py)은 최신 기사 1,000건의 제목과 요약에서 단어와 한글 두 글자 조합을 학습합니다. 제목은 두 번 반영합니다. 태그가 없는 기사도 관심 태그별 대표 벡터 및 개인 열람 벡터와 비교합니다.
- 태그를 고른 회원의 항목별 최대 점수는 직접 관심사 44점, 기사 내용 20점, 열람·저장 주제 16점, 분야 8점, 최신성 12점입니다. 태그 미선택 시에는 기사 내용 30점, 행동 주제 16점, 분야 10점, 최신성 8점입니다. 점수는 정렬에 쓰이며 확률을 뜻하지 않습니다.
- 최근 열람·저장 120건을 사용합니다. 열람 가중치는 0.3점부터 시작해 화면이 보인 시간 45초당 1점(누적 90초 한도), 재열람당 0.25점(3회 한도)을 더합니다. 북마크는 3점입니다. 열람과 분야 선택은 7일, 북마크는 21일마다 영향이 절반으로 줄어듭니다. 피드 밖의 과거 기사는 분야와 태그를 반영합니다.
- 마이페이지에서 추천 근거와 최근 30일의 본인 노출·클릭·클릭률을 확인합니다. 맞춤 추천순에서 화면에 링크가 50% 이상 보이거나 클릭되면 페이지 방문당 기사별 1회 기록합니다. 계정 삭제 시 해당 행동 기록도 삭제됩니다.
- 실행 중인 서비스에서 `python tests/evaluate_ranking.py`로 최신 30%의 태그를 가린 주제 검색 평가를 실행합니다. 과거 같은 주제의 기사 3건을 읽고 그중 1건을 저장한 가상 사용자로 상위 5건의 일치 비율과 순위 품질을 측정합니다. 실제 클릭률은 별도로 집계합니다. `python tests/mews_recommendations.py`는 임시 계정으로 모바일 노선도, 추천, 열람 및 클릭 집계를 확인합니다.
- 배포용 ZIP 및 복제본은 Git에서 제외합니다. 환경 변수 파일은 `.env.example`만 공유합니다.

## 2026-12-18 업데이트

[최신 main 소스 ZIP 다운로드](https://github.com/jsungs/personal_report_project/archive/refs/heads/main.zip) · [12월 18일 변경 파일 28개](https://github.com/jsungs/personal_report_project/commit/fcb66fd0012f341067edc9e98ae6e70f911b22d8) · [12월 17일 통합 기록](https://github.com/jsungs/personal_report_project/pull/2/files)

**MEWS**에서 로그인 없이 기사를 읽고 검색하거나 뉴스 노선도를 열 수 있습니다. 로그인하면 관심 태그를 최대 5개까지 고르고 맞춤 추천과 북마크를 사용할 수 있습니다.

### 화면별 변경 사항

| 화면 | 달라진 점 |
|---|---|
| [메인 피드](frontend/src/news/Feed.jsx) | 핫이슈 최대 4개와 별도로 기사 목록을 페이지당 9개씩 표시합니다. 로그인 후 **전체 뉴스**를 누르면 정치·사회·경제·문화의 순서를 무작위로 섞습니다. 페이지를 이동해도 순서가 유지됩니다. |
| [뉴스 노선도](frontend/src/metro/MetroPage.jsx) | 상단의 지하철 브리핑 메뉴를 없애고 핫이슈와 오늘의 뉴스 사이에 **뉴스 노선도** 버튼을 배치했습니다. 팝업에서 역을 눌러 기사를 열고 이전 역과 다음 역으로 이동할 수 있습니다. |
| [생활·금융 정보](frontend/src/news/Panels.jsx) | 메인과 기사 상세 화면에서 날씨, 별자리 운세, 기준 환율, 종목 시세를 확인할 수 있습니다. 패널 제목을 누르면 접거나 펼칠 수 있습니다. |
| [기사 상세](frontend/src/news/Detail.jsx) | 기사 위아래에 목록, 북마크, 글자 크기, 링크 복사, 원문 버튼을 배치했습니다. 하단에는 같은 분야 3개와 다른 분야 3개를 추천합니다. 다른 분야는 분야별로 한 건씩 우선 배치합니다. |
| [AI 핵심 요약](backend/llm.py) | 기사를 열면 본문 위에서 요약을 시작합니다. 진행 중에만 해당 영역에 광고를 표시하고, 완료되면 5줄 요약으로 교체합니다. 저장된 요약은 광고 없이 바로 표시합니다. |
| [디자인](frontend/public/news/style.css) | 제목, 태그, 관련 뉴스에 분야별 그라데이션을 적용했습니다. 모바일에서는 관련 뉴스를 한 열로 보여주며 기기의 동작 줄이기 설정을 따릅니다. |

### 기사 수집과 설정

- [자동 수집](backend/crawler.py)은 기본 15분 간격으로 실행됩니다. 메인 화면은 1분마다 새 기사를 확인하고 현재 검색어와 정렬 조건을 유지합니다. 기사 갱신을 위해 다시 빌드할 필요는 없습니다.
- [특수문자 처리](backend/article_text.py)를 개선해 기존 기사와 새 기사에 남은 `hellip;`, `quot;`, `middot;` 등을 `…`, `"`, `·`로 표시합니다. 본문에 섞인 공유용 iframe 코드도 제거합니다.
- 기존 설치에서는 [환경 설정 예시](.env.example)를 참고해 필요한 항목만 로컬 `.env`에 추가하세요. 실제 키는 GitHub에 올리지 않습니다.

| 설정 | 사용 방법 |
|---|---|
| `CRAWL_INTERVAL_SECONDS` | 기본값은 `900`초입니다. `0`을 지정하면 주기적 자동 수집을 중지합니다. |
| `SUMMARY_OLLAMA_URL`, `SUMMARY_MODEL` | 요약 전용 Ollama 서버와 모델을 지정할 때 사용합니다. 생략하면 `OLLAMA_URL`과 `LLM_MODEL`을 사용합니다. 새 요약을 만들려면 해당 서버가 실행 중이고 모델이 설치되어 있어야 합니다. |

**검증 범위** · [브라우저 테스트](tests/mews_browser.py)로 로그인 전후 피드, 노선도, 북마크, 기사 도구와 화면 크기별 배치를 확인했습니다. [문자 변환 테스트](tests/test_article_text.py)와 실제 기사 5줄 요약도 확인했습니다. [생활 정보 테스트](tests/mews_services.py)는 모의 GPS 좌표와 실제 날씨, 별자리 운세 응답을 이용합니다.

### 이미 설치한 팀원이 업데이트할 때

기존 프로젝트 폴더에서 `git status`로 작업 중인 변경 사항을 확인하고 먼저 저장하세요. Git으로 복제한 경우 아래 명령을 순서대로 실행합니다. 충돌이나 오류가 발생하면 다음 단계로 넘어가기 전에 해결하세요.

```powershell
git switch main
git pull --ff-only origin main
git log -1 --oneline
docker compose up -d --build
docker compose ps
```

[뉴스 메인 화면](http://localhost:8081/news/index.html)을 열고 Ctrl+F5로 새로고침하세요. 이전 화면이 계속 보이면 `docker compose ps`에서 현재 폴더의 frontend가 8081 포트를 사용하는지 확인하세요.

ZIP으로 받은 경우 기존 압축 파일은 자동으로 갱신되지 않습니다. 위 링크에서 새로 받으세요. 기존 DB를 계속 사용하려면 프로젝트 이름, DB 볼륨, 기존 `.env`를 유지하세요.

- 실제 `.env`는 공유하지 않습니다. 신규 설치는 아래 절차에서 [환경 설정 예시](.env.example)를 사용합니다.
- 수집한 기사와 사용자 데이터는 각 환경의 MariaDB에 저장됩니다. 새 DB에서 기사 목록이 비어 있으면 관리자 화면에서 기사 수집을 시작하세요.
- 관심 종목은 기본 제공하는 `backend/data/stocks.csv`를 사용합니다. 종목을 갱신하려면 서버 실행 후 `docker compose exec backend python make_stock_csv.py`로 생성하세요.

**추천 방식: 공통 태그 53개**
- 카테고리(정치·사회·경제·문화)는 기사를 가져온 RSS로 정해집니다.
- 태그는 카테고리와 상관없이 기사를 주제별로 나눈 것입니다 (`backend/tags_data.py`).
- 사용자는 관심 태그를 최대 5개 고를 수 있고, 태그를 고르지 않아도 열람 및 저장 이력에 따라 추천을 받습니다.
- 기사의 태그를 추천 계산에 사용하고 목록과 상세 화면에 배지로 표시합니다.
- 기사 태그 붙이는 순서: 뉴스가 아닌 코너 거르기(`non_news.py`) → 확인 단어 매칭 → 못 찾은 기사만 로컬 LLM(`LLM_MODEL`) → 그래도 없으면 태그 없음.

## 1. 최초 실행 (Windows / VS Code PowerShell)

Docker Desktop을 켜고 압축을 풀어 `docker-compose.yml`이 있는 폴더를 VS Code로 엽니다. 터미널에서 실행:

```powershell
# 최초 실행만: 기존 .env가 있다면 덮어쓰지 않음
if (!(Test-Path .env)) {
    Copy-Item .env.example .env
    $secret = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    (Get-Content .env) -replace '^SESSION_SECRET=.*', "SESSION_SECRET=$secret" -replace '^DB_ROOT_PASSWORD=$', "DB_ROOT_PASSWORD=$([guid]::NewGuid().ToString('N'))" -replace '^DB_PASSWORD=$', "DB_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content -Encoding utf8 .env
}
docker compose up -d --build
```

브라우저: http://localhost:8081 / Swagger: http://localhost:8081/docs

| 아이디 | 비밀번호 | 권한 |
|---|---|---|
| admin | admin1234 | 관리자 |
| user1 | user1234 | 일반 |

`.env.example`을 복사해서 `.env`를 만듭니다 (이미 있으면 그대로 사용). 새 DB에서만 위 계정이 생성됩니다. 기존 DB 계정과 데이터는 유지하며 비밀번호는 시작 시 해시로 전환합니다. **기존 프로젝트에서 사용하던 DB를 연결할 경우 기존 .env와 Docker Compose 프로젝트 이름/볼륨을 그대로 사용하세요.** 변경 전 DB 백업 권장. 기존 비밀번호와 .env의 DB 설정이 다르면 접속 오류가 발생합니다.

기본 실행은 MariaDB, FastAPI, nginx 3개만 시작합니다. 로그인/관리자/메인/스크랩/관심 태그는 Ollama 없이 사용할 수 있습니다. 샘플 기사는 넣지 않으며, 처음에는 **기사 수집 시작**으로 실제 기사를 모으세요.

## 2. 동작 확인

1. `user1` 로그인 → 프로필의 **관심 태그 설정**에서 태그 최대 5개 선택 → 맞춤 추천 피드(최대 9개), 검색/정렬/카테고리/게시판형 확인.
2. 기사 상세 → 스크랩 → 목록의 스크랩함 → 새로고침/재로그인 후 유지 확인.
3. 일반 사용자는 관리자 메뉴가 없고, `/api/admin/users` 직접 호출도 403. 비로그인은 401.
4. 로그아웃 → `admin` 로그인 → 관리자 → 회원 추가/수정/비밀번호 재설정/삭제, 기사 카테고리 수정·삭제 확인.
5. Swagger에서 로그인 API 호출 후 동일 브라우저 세션으로 API 테스트.

자동 API 점검: 서버 실행 후 프로젝트 루트에서 `python tests/smoke_test.py` (기본 테스트 계정이 있는 새 개발 DB에서 권장). 테스트 회원을 임시로 생성 후 제거합니다. 기사 상세 조회수는 1 증가할 수 있습니다.

## 3. 본인 담당 핵심 파일

| 파일 | 담당 기능 |
|---|---|
| `frontend/src/App.jsx` | 로그인 상태 확인, 팀원 화면 이동 |
| `frontend/src/components/LoginPage.jsx` | 로그인 / 회원가입 |
| `frontend/src/components/AdminPage.jsx` | 회원 CRUD, 기사 관리, DB 통계 |
| `backend/main.py` | 로그인, 세션, 권한 및 기존 API |
| `backend/auth.py` | PBKDF2-SHA256 비밀번호 해시 검증 |
| `backend/news.py` | 뉴스 API, 관심 태그, 스크랩, DB 자동 확장, 태그 목록 DB 반영 |
| `backend/tags_data.py` | 공통 태그 53개 (영어 코드, 이름, 설명, 확인 단어) |
| `backend/tagger.py` | 기사 태그 붙이기 (단어 매칭 → LLM) |
| `backend/non_news.py` | 뉴스가 아닌 코너 거르기 |
| `backend/crawler.py` | 4개 카테고리 RSS 수집 |
| `tools/collect_rss.py` | 태그 점검용 RSS 샘플 수집 (파트당 100개) |
| `backend/db.py` | MariaDB 연결 및 SQL 실행 (원본 유지) |
| `db/init.sql` | 초기 테이블과 테스트 계정 |
| `frontend/public/news/` | 공용 스타일과 카테고리 색상 |
| `frontend/src/news/` | 메인, 기사, 노선도 React 컴포넌트와 공용 훅 |

## 4. 팀원 2번 백엔드 연동 규약

`frontend/src/api.js`에서 동일 출처 nginx 프록시를 사용합니다. 이 구조에서는 CORS 설정 없이 쿠키가 전달됩니다. 별도 서버로 분리할 경우 프록시 또는 세션/CORS 구성이 필요합니다. 기존 경제뉴스 수집기는 유지했으며 신규 수집기는 `articles` 테이블에 저장하거나 합의된 API 형식에 맞추면 됩니다.

| API | 기능 |
|---|---|
| POST `/api/signup`, `/api/login`, `/api/logout` | 계정·세션 |
| GET `/api/me` | 로그인 사용자 정보 |
| GET `/api/news` | 뉴스 목록 |
| GET `/api/news/{id}` | 상세 및 조회수 증가 |
| GET `/api/tags` | 고를 수 있는 태그 목록 |
| GET/PUT `/api/me/tags` | 내 관심 태그 (최대 5개, PUT body: `{"tags":["거시경제","선거"]}`) |
| GET `/api/me/scraps` | 스크랩 기사 ID 배열 |
| PUT/DELETE `/api/me/scraps/{id}` | 스크랩 추가/제거 |
| GET/POST `/api/admin/users` | 회원 목록/추가 |
| PUT/DELETE `/api/admin/users/{id}` | 회원 수정/삭제 |
| GET `/api/admin/stats`, `/api/admin/articles` | 통계, 기사 목록 |
| PUT/DELETE `/api/admin/articles/{id}` | 기사 분류 변경(`{"category":"정치"}`)/삭제 |

뉴스 목록 JSON 예시: `{"id":1,"title":"제목","summary":"요약","category":"경제","source":"동아일보","publishedAt":"2026-12-11 09:30:00","views":0,"tags":["거시경제"],"url":"https://example.com","isDemo":false}`. 상세는 `content` 추가.

DB 테이블: `news_tags`(태그 53개, 서버 시작 때 `tags_data.py` 내용으로 자동 반영), `article_tags`(기사별 태그, 최대 3개, 단어/LLM 구분), `user_tags`(사용자 관심 태그). `tags` 테이블은 관심종목 업종 그룹으로만 남았습니다. 기존 DB를 써도 서버가 켜질 때 새 테이블·컬럼을 자동으로 추가하고, 태그 없는 기존 기사에는 단어 매칭으로 태그를 붙입니다.

태그나 확인 단어를 고치려면 `backend/tags_data.py`를 수정하고 backend를 다시 시작하세요 (`docker compose restart backend`).

## 5. 기사 수집 · LLM 태그 분류 · AI 요약

MEWS에서 기사를 열면 본문 위의 **AI 핵심 요약** 영역에 진행 상태와 광고가 표시되고, 요약이 완성되면 해당 자리에 5줄 요약이 나타납니다. 저장된 요약이 있으면 광고 없이 바로 표시됩니다. 수집한 기사에서 사건의 핵심, 배경, 구체적인 수치와 근거, 영향과 후속 내용을 우선합니다. 요약 중에도 바로 본문을 읽을 수 있습니다.

요약 전용 모델을 설정하려면 로컬 환경의 `SUMMARY_OLLAMA_URL`과 `SUMMARY_MODEL`을 지정합니다. 기본값은 기존 Ollama 주소와 모델입니다. 본문과 요약 형식이 그대로인 동안 저장한 결과를 재사용합니다.

```powershell
docker compose --profile llm up -d --build
# .env.example 기준입니다. LLM_MODEL을 변경했다면 해당 모델 이름을 사용하세요.
docker compose exec ollama ollama pull exaone3.5:2.4b
docker compose run --rm backend python make_stock_csv.py
```

GPU 환경은 위 첫 줄 대신 `docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile llm up -d --build` 사용. Windows Ollama와 Docker Ollama 동시 실행 시 VRAM 부족 가능. 관리자 페이지의 **기사 수집 시작**을 누르면 정치·사회·경제·문화 RSS(경향·한겨레·조선·동아·매경·세계·프레시안)를 수집합니다. Ollama가 꺼져 있어도 수집은 되고, 이 경우 단어 매칭으로만 태그를 붙입니다. 관심 종목은 목록을 열어 업종을 선택하거나 종목명과 코드를 검색해 등록할 수 있습니다.

## 6. 운영 및 보안 주의

- `docker compose logs -f backend` 오류 확인 / `docker compose down` 종료 / `docker compose up -d --build` 변경 반영.
- `docker compose down -v`는 DB를 삭제하므로 사용하지 마세요.
- `.env.example`은 개발용 설정 예시입니다. 실서비스 공개 전 DB 비밀번호/기본 계정/세션 키 교체, HTTPS 및 `COOKIE_SECURE=1`, 로그인 요청 제한 및 추가 보안 검토 필요. .env는 Git에서 제외되어 있습니다.
- 관리자 API는 매 요청 DB에서 권한 확인; 비밀번호 원문 및 해시는 사용자 목록 API에 반환하지 않음. 자기 계정 삭제/관리자 권한 해제 금지. 사용자 삭제 시 관심 태그/스크랩/관심종목도 삭제됩니다.
- 이 버전의 원래 `portfolio/`는 기존 프로젝트의 설명과 스크린샷이며 통합본의 최신 화면은 아닙니다.


### 생활 정보 이용 방법

- 서버가 시작할 때 환경 변수와 프로젝트 루트의 `.env`에서 `WEATHER_API_KEY`(WeatherAPI), `HOROSCOPE_API_KEY`(API Ninjas)를 읽습니다. 키를 바꾼 후에는 `docker compose up -d --force-recreate backend`로 반영합니다. 브라우저에는 키를 보내지 않습니다.
- 날씨는 HTTPS 또는 localhost에서 브라우저 위치 권한을 허용하면 현재 위치를 기준으로 표시합니다. 위도와 경도를 소수점 둘째 자리까지 반올림해 서버를 경유하여 WeatherAPI 또는 키가 없거나 실패하면 Open-Meteo로 보냅니다. 위치 권한이 없으면 기본 지역인 서울을 표시합니다. 시각은 한국 시간 기준입니다.
- 별자리 운세는 API Ninjas를 우선 사용하며 키가 없거나 요청이 실패하면 FreeHoroscopeAPI에서 가져옵니다. 원문이나 한국어 번역을 사용할 수 없으면 날짜와 별자리별로 작성한 한국어 자체 운세를 표시하고 출처를 밝힙니다.
- React 화면의 진입 파일은 `frontend/news/`에 있습니다. 메인, 상세, 노선도는 같은 React 진입점과 데이터 훅을 사용합니다.

### 맞춤 뉴스와 노선도

메인 화면의 선호 분야는 회원별 기사 열람 횟수를 네 분야로 나눈 비율입니다. 첫 열람 전에는 25%씩 표시하고, 이후에는 재열람을 포함해 소수점 첫째 자리로 배분하여 총합을 100%로 유지합니다. 분야 선택은 목록만 필터링합니다. 추천 기사에는 관심 점수가 높은 미열람 기사 최대 4건을 표시하며, 표시된 기사들의 관심 점수 합을 100%로 환산합니다. 점수가 모두 0이면 최신 미열람 기사에 균등 배분합니다. 추천 목록은 여기에 최신성과 읽음 여부를 반영합니다. KNN은 최근 열람 및 북마크 기사 120개 중 시간 감쇠를 반영한 행동 점수가 높은 최대 40개를 후보로 삼습니다. 본문 유사도 55%, 태그 일치도 30%, 분야 일치도 15%로 가까운 최대 5개 기사를 선택하며 자기 자신은 제외합니다. 표시 점수는 클릭 확률이 아닙니다.



### 관심 기사 팝업

로그인한 회원이 같은 브라우저에서 기사 상세를 5회 열 때마다 메인 화면에 관심 기사 한 건이 표시됩니다. 새로고침과 뒤로 가기는 집계에서 제외합니다. 메인 추천 기사 최대 4건의 표시 비율을 추첨 확률로 사용하고 읽은 기사는 후보에서 제외합니다. 노선도나 다른 대화상자를 사용 중이면 표시를 미룹니다.
