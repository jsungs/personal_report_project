# FastAPI 서버
# 실행: uvicorn main:app --host 0.0.0.0 --port 8000
import json
import os
import random
from pathlib import Path

from fastapi import FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.sessions import SessionMiddleware
from pydantic import BaseModel

from db import transaction, query_all, query_one, execute
from pymysql.err import IntegrityError
from auth import hash_password, check_password
from news import prepare_db, register_news
from horoscope import prepare_horoscope_db, register_horoscope
from weather import register_weather
import crawler
import time
from activity import register_activity, prepare_activity, login_event, audit
import threading
from exchange import register_exchange
import stocks
from llm import brief_summary, keep_summary_model, summarize_article, summary_key
from article_text import article_text

app = FastAPI()


@app.middleware("http")
async def record_failures(request: Request, call_next):
    start = time.monotonic()
    try:
        response = await call_next(request)
    except Exception:
        await run_in_threadpool(audit, 'server', False, start)
        raise
    if response.status_code >= 500:
        await run_in_threadpool(audit, 'server', False, start)
    return response


# 세션: 로그인한 사용자 id를 쿠키에 담아 기억함
app.add_middleware(SessionMiddleware, secret_key=os.getenv("SESSION_SECRET") or os.urandom(32).hex(), https_only=os.getenv("COOKIE_SECURE", "0") == "1")

# 광고 폴더: 여기에 파일을 넣으면 바로 /api/ad-files/파일이름 으로 볼 수 있음
ADS_DIR = Path(__file__).parent / "ads"
ADS_DIR.mkdir(exist_ok=True)
app.mount("/api/ad-files", StaticFiles(directory=ADS_DIR), name="ad-files")

AD_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"]
AD_MAP_FILE = ADS_DIR / "ad_map.json"   # 태그코드 → 광고 파일 (예: "election": "politics/politics_02.png")


def ad_map():
    """광고 매칭표. 요청마다 다시 읽어서 파일을 고치면 서버 재시작 없이 바로 반영됨"""
    try:
        return json.loads(AD_MAP_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
MAX_STOCKS = 5
# ---------- 요청 데이터 모양 ----------

class LoginData(BaseModel):
    username: str
    password: str


class StockData(BaseModel):
    code: str


class UserEditData(BaseModel):
    username: str
    password: str = ""
    is_admin: bool


# ---------- 로그인 확인 도우미 ----------

def get_login_user(request: Request):
    user_id = request.session.get("user_id")
    if not user_id:
        raise HTTPException(401, "로그인이 필요합니다.")
    user = query_one("SELECT * FROM users WHERE id = %s", (user_id,))
    if not user:
        request.session.clear()
        raise HTTPException(401, "로그인이 필요합니다.")
    return user


def get_admin_user(request: Request):
    user = get_login_user(request)
    if not user["is_admin"]:
        raise HTTPException(403, "관리자만 사용할 수 있습니다.")
    return user


def user_info(user):
    """화면에 보낼 사용자 정보 (비밀번호 제외)"""
    return {
        "id": user["id"],
        "username": user["username"],
        "is_admin": bool(user["is_admin"]),
        "zodiac": user.get("zodiac"),
    }


@app.on_event("startup")
def startup():
    prepare_db()
    prepare_activity()
    prepare_horoscope_db()
    app.state.crawl_stop = crawler.schedule_crawls()
    app.state.model_stop = keep_summary_model()


@app.on_event("shutdown")
def stop_schedule():
    app.state.crawl_stop.set()
    app.state.model_stop.set()


@app.get("/api/health", include_in_schema=False)
def health():
    query_one("SELECT id FROM articles LIMIT 1")
    return {"status": "ok"}


register_activity(app, get_login_user, get_admin_user)
register_news(app, get_login_user, get_admin_user)
register_horoscope(app, get_login_user)
register_weather(app)
register_exchange(app)


def validate_account(username, password, require_password=True):
    username = username.strip()
    if not username or len(username) > 50:
        raise HTTPException(400, "아이디는 1~50자로 입력하세요.")
    if (require_password or password) and (len(password) < 8 or len(password) > 128 or not password.strip()):
        raise HTTPException(400, "비밀번호는 8~128자로 입력하세요.")
    return username


# ---------- 회원가입 / 로그인 ----------

@app.post("/api/signup")
def signup(data: LoginData):
    username = validate_account(data.username, data.password)
    try:
        execute("INSERT INTO users (username, password) VALUES (%s, %s)", (username, hash_password(data.password)))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.post("/api/login")
def login(data: LoginData, request: Request):
    user = query_one("SELECT * FROM users WHERE username = %s", (data.username.strip(),))
    if not user or len(data.password) > 128 or not check_password(data.password, user["password"]):
        login_event(user["id"] if user else None, "failed")
        raise HTTPException(401, "아이디 또는 비밀번호가 맞지 않습니다.")
    request.session.clear()
    request.session["user_id"] = user["id"]
    login_event(user["id"], "login")
    # 자동 수집을 켠 경우에만 로그인 시 기사 수집 시작
    if os.getenv("AUTO_CRAWL_ON_LOGIN", "0") == "1":
        crawler.start_crawl()
    return user_info(user)


@app.post("/api/logout")
def logout(request: Request):
    if request.session.get("user_id"):
        login_event(request.session["user_id"], "logout")
    request.session.clear()
    return {"ok": True}


@app.get("/api/me")
def me(request: Request):
    return user_info(get_login_user(request))


# ---------- 기사 수집 ----------

@app.post("/api/crawl/start")
def crawl_start(request: Request):
    get_admin_user(request)
    started = crawler.start_crawl()
    return {"started": started}


@app.get("/api/crawl/status")
def crawl_status(request: Request):
    get_login_user(request)
    return crawler.status


# ---------- 기사 요약 ----------

summary_slots = threading.BoundedSemaphore(2)
background_slot = threading.BoundedSemaphore(1)   # 노선도가 미리 만드는 요약은 한 번에 하나만 (한 자리는 직접 누른 요약용)
summary_locks = [threading.Lock() for _ in range(64)]


@app.get("/api/articles/{article_id}/summary")
def cached_article_summary(article_id: int):
    """Return a valid cached summary without generating one or recording a read."""
    article = query_one(
        "SELECT body, summary FROM articles WHERE id = %s AND is_demo = 0", (article_id,))
    if not article:
        raise HTTPException(404, "기사를 찾을 수 없습니다.")
    return {"summary": brief_summary(article["summary"], article_text(article["body"]))}


@app.post("/api/articles/{article_id}/summary")
def article_summary(article_id: int, background: bool = False):
    # 같은 기사에 대한 요청은 한 번만 생성하며, 비회원도 공개 기사만 요약한다.
    with summary_locks[article_id % len(summary_locks)]:
        article = query_one("SELECT title, body, summary FROM articles WHERE id = %s AND is_demo = 0", (article_id,))
        if not article:
            raise HTTPException(404, "기사를 찾을 수 없습니다.")
        article["body"] = article_text(article["body"])
        article["title"] = article_text(article["title"])
        cached = brief_summary(article["summary"], article["body"])
        if cached:
            return {"summary": cached}
        if not (article["body"] or "").strip() or article["body"].strip() == article["title"].strip():
            raise HTTPException(422, "수집한 기사 본문이 없어 요약을 만들 수 없습니다.")
        if background and not background_slot.acquire(blocking=False):
            raise HTTPException(503, "다른 기사를 미리 요약하는 중입니다.")
        if not summary_slots.acquire(blocking=False):
            if background:
                background_slot.release()
            raise HTTPException(503, "다른 기사를 요약 중입니다. 잠시 후 다시 시도하세요.")
        started = time.monotonic()
        valid = False
        try:
            summary = summarize_article(article["title"], article["body"])
            if not summary:
                raise ValueError("invalid summary")
            valid = True
        except (ValueError, KeyError, TypeError):
            raise HTTPException(502, "요약 결과를 확인할 수 없습니다. 원문을 읽거나 다시 시도해 주세요.")
        except Exception as error:
            print("요약 실패:", type(error).__name__)
            raise HTTPException(503, "요약 서버가 응답하지 않습니다. 잠시 후 다시 시도하세요.")
        finally:
            summary_slots.release()
            if background:
                background_slot.release()
            audit("summary", valid, started)
        stored = summary_key(article["body"]) + "\n" + summary
        execute("UPDATE articles SET summary = %s WHERE id = %s", (stored, article_id))
        return {"summary": summary}


# ---------- 관심종목 ----------

@app.get("/api/stocks")
def stock_list(request: Request):
    get_login_user(request)
    data = stocks.load_stocks()
    if data is None:
        raise HTTPException(503, "종목 목록을 준비 중입니다.")
    return data[["code", "name", "group_name"]].fillna("").sort_values(["name","code"]).to_dict("records")


@app.get("/api/stocks/search")
def stock_search(q: str, request: Request):
    get_login_user(request)
    if not q.strip():
        return []
    result = stocks.search_stocks(q)
    if result is None:
        raise HTTPException(500, "종목 목록 파일이 없습니다. make_stock_csv.py를 먼저 실행하세요.")
    return result


@app.get("/api/stocks/featured")
def featured_stocks():
    return stocks.featured_quotes()


@app.get("/api/my-stocks")
def my_stocks(request: Request):
    """내 관심종목 + 현재가 (화면에서 새로고침할 때마다 다시 조회)"""
    user = get_login_user(request)
    rows = query_all(
        "SELECT s.stock_code, s.stock_name, s.tag_code, t.name AS tag_name "
        "FROM user_stocks s LEFT JOIN tags t ON s.tag_code = t.code "
        "WHERE s.user_id = %s ORDER BY s.id",
        (user["id"],),
    )
    for row in rows:
        row["price"] = stocks.get_price(row["stock_code"])
    return rows


@app.post("/api/my-stocks")
def add_stock(data: StockData, request: Request):
    user = get_login_user(request)
    count = query_one("SELECT COUNT(*) AS n FROM user_stocks WHERE user_id = %s", (user["id"],))["n"]
    if count >= MAX_STOCKS:
        raise HTTPException(400, f"관심종목은 {MAX_STOCKS}개까지 등록할 수 있습니다.")

    stock = stocks.find_stock(data.code)
    if not stock:
        raise HTTPException(404, "종목을 찾을 수 없습니다.")
    if query_one(
        "SELECT id FROM user_stocks WHERE user_id = %s AND stock_code = %s",
        (user["id"], data.code),
    ):
        raise HTTPException(400, "이미 등록한 종목입니다.")

    execute(
        "INSERT INTO user_stocks (user_id, stock_code, stock_name, tag_code) VALUES (%s, %s, %s, %s)",
        (user["id"], stock["code"], stock["name"], stock["group_code"]),
    )
    return {"ok": True}


@app.delete("/api/my-stocks/{code}")
def delete_stock(code: str, request: Request):
    user = get_login_user(request)
    execute("DELETE FROM user_stocks WHERE user_id = %s AND stock_code = %s", (user["id"], code))
    return {"ok": True}


# ---------- 광고 ----------

@app.get("/api/ads/me")
def my_ad(request: Request, rotate: bool = False, category: str = ""):
    """기본은 첫 관심 태그, 뉴스 화면을 새로 열면 관심 태그 중 무작위 선택
    태그 전용 이미지 → ad_map.json의 카테고리 광고 → 글자 순서로 고름"""
    user = get_login_user(request)
    tags = query_all(
        "SELECT nt.code, nt.name FROM user_tags ut JOIN news_tags nt ON nt.id = ut.tag_id "
        "WHERE ut.user_id = %s AND nt.is_active = 1 ORDER BY ut.selection_order, ut.created_at, nt.sort_order",
        (user["id"],),
    )
    folder = {"정치": "politics", "사회": "society", "경제": "economy", "문화": "culture"}.get(category)
    if folder:
        mapping = ad_map()
        tags = [t for t in tags if mapping.get(t["code"], "").startswith(folder + "/")]
        if not tags:
            code = next((k for k, v in mapping.items() if v.startswith(folder + "/")), "default")
            return ad_for_tag({"code": code, "name": category})
    if not tags:
        return default_ad()
    return ad_for_tag(random.choice(tags) if rotate else tags[0])


@app.get("/api/ads/default")
def default_ad():
    return ad_for_tag({"code": "default", "name": "맞춤 뉴스"})


def ad_for_tag(tag):

    # 1) 태그 전용 이미지(예: judiciary.png)가 있으면 그것부터
    # 2) 없으면 ad_map.json에서 이 태그에 정해 둔 카테고리 광고(예: politics/politics_01.png)
    candidates = [f"{tag['code']}.{ext}" for ext in AD_EXTENSIONS]
    mapped = ad_map().get(tag["code"])
    if mapped:
        candidates.append(mapped)

    image_url = None
    for name in candidates:
        file = ADS_DIR / name
        if file.is_file() and file.resolve().is_relative_to(ADS_DIR.resolve()):
            image_url = f"/api/ad-files/{name}?v={int(file.stat().st_mtime)}"
            break

    return {"tag_code": tag["code"], "tag_name": tag["name"], "image_url": image_url,
            "text": f"{tag['name']} 광고"}


# ---------- 관리자 ----------

@app.get("/api/admin/users")
def admin_users(request: Request):
    get_admin_user(request)
    return query_all(
        "SELECT id, username, is_admin, created_at FROM users ORDER BY id"
    )


@app.post("/api/admin/users")
def admin_add_user(data: UserEditData, request: Request):
    get_admin_user(request)
    username = validate_account(data.username, data.password)
    try:
        execute("INSERT INTO users (username, password, is_admin) VALUES (%s, %s, %s)",
                (username, hash_password(data.password), int(data.is_admin)))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.put("/api/admin/users/{user_id}")
def admin_edit_user(user_id: int, data: UserEditData, request: Request):
    admin = get_admin_user(request)
    username = validate_account(data.username, data.password, False)
    if admin["id"] == user_id and not data.is_admin:
        raise HTTPException(400, "자기 자신의 관리자 권한은 해제할 수 없습니다.")
    if not query_one("SELECT id FROM users WHERE id=%s", (user_id,)):
        raise HTTPException(404, "사용자가 없습니다.")
    try:
        if data.password:
            execute("UPDATE users SET username=%s,password=%s,is_admin=%s WHERE id=%s", (username,hash_password(data.password),int(data.is_admin),user_id))
        else:
            execute("UPDATE users SET username=%s,is_admin=%s WHERE id=%s", (username,int(data.is_admin),user_id))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, request: Request):
    admin = get_admin_user(request)
    if admin["id"] == user_id:
        raise HTTPException(400, "지금 로그인한 계정은 삭제할 수 없습니다.")
    execute("DELETE FROM users WHERE id = %s", (user_id,))
    return {"ok": True}


class ProfileEdit(BaseModel):
    username: str
    current_password: str
    new_password: str = ''


class Withdrawal(BaseModel):
    current_password: str


def verify_owner(cur, user_id, password):
    cur.execute('SELECT * FROM users WHERE id=%s FOR UPDATE', (user_id,))
    user = cur.fetchone()
    if not user or len(password)>128 or not check_password(password, user['password']):
        raise HTTPException(403, '현재 비밀번호를 확인하세요.')
    return user


@app.put('/api/me')
def edit_profile(data: ProfileEdit, request: Request):
    uid = get_login_user(request)['id']
    name = validate_account(data.username, data.new_password, require_password=False)
    try:
        with transaction() as cur:
            user = verify_owner(cur, uid, data.current_password)
            password = hash_password(data.new_password) if data.new_password else user['password']
            cur.execute('UPDATE users SET username=%s,password=%s WHERE id=%s', (name,password,uid))
    except IntegrityError:
        raise HTTPException(409, '이미 있는 아이디입니다.')
    return user_info(dict(user, username=name))


@app.delete('/api/me')
def withdraw(data: Withdrawal, request: Request):
    uid = get_login_user(request)['id']
    with transaction() as cur:
        user = verify_owner(cur, uid, data.current_password)
        if user['is_admin']:
            raise HTTPException(403, '관리자 계정은 직접 탈퇴할 수 없습니다.')
        cur.execute('DELETE FROM users WHERE id=%s', (uid,))
    request.session.clear()
    return {'ok': True}
