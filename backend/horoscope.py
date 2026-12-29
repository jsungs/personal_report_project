# 별자리 오늘의 운세
# - 화면에서는 한글 이름으로 고르고, 운세 API에는 아래 표의 영어 코드로 보냄
# - 사용자가 고른 별자리는 users.zodiac에 영어 코드로 저장
# - 운세 API는 영어로 답하므로 LLM은 번역에만 사용
# - 번역한 운세는 별자리·날짜별로 DB(horoscopes)에 저장해서 같은 날에는 다시 번역하지 않음
import threading
import random
import lightweight
from datetime import datetime, timedelta, timezone

import requests
from fastapi import HTTPException, Request
from pydantic import BaseModel

from db import query_one, execute
from llm import translate_to_korean

HOROSCOPE_URL = "https://freehoroscopeapi.com/api/v1/get-horoscope/daily"
KST = timezone(timedelta(hours=9))

# (영어 코드, 한글 이름, 기호, 기간)
ZODIAC_SIGNS = [
    ("aries", "양자리", "♈", "3.21 ~ 4.19"),
    ("taurus", "황소자리", "♉", "4.20 ~ 5.20"),
    ("gemini", "쌍둥이자리", "♊", "5.21 ~ 6.21"),
    ("cancer", "게자리", "♋", "6.22 ~ 7.22"),
    ("leo", "사자자리", "♌", "7.23 ~ 8.22"),
    ("virgo", "처녀자리", "♍", "8.23 ~ 9.22"),
    ("libra", "천칭자리", "♎", "9.23 ~ 10.22"),
    ("scorpio", "전갈자리", "♏", "10.23 ~ 11.22"),
    ("sagittarius", "사수자리", "♐", "11.23 ~ 12.21"),
    ("capricorn", "염소자리", "♑", "12.22 ~ 1.19"),
    ("aquarius", "물병자리", "♒", "1.20 ~ 2.18"),
    ("pisces", "물고기자리", "♓", "2.19 ~ 3.20"),
]
SIGN_INFO = {code: {"code": code, "name": name, "symbol": symbol, "period": period}
             for code, name, symbol, period in ZODIAC_SIGNS}

# 같은 별자리를 여러 사람이 동시에 열어도 번역은 한 번만 하도록 잠금
translate_locks = {sign: threading.Lock() for sign in SIGN_INFO}
# 운세 카드의 제목 (본문에서 주제를 찾지 못했을 때)
TITLES = {
    "aries": "먼저 내딛는 한 걸음",
    "taurus": "차곡차곡 쌓이는 결실",
    "gemini": "대화가 여는 기회",
    "cancer": "마음이 쉬어 가는 날",
    "leo": "빛나는 존재감",
    "virgo": "작은 발견의 힘",
    "libra": "균형을 찾는 순간",
    "scorpio": "집중이 만드는 변화",
    "sagittarius": "새로운 길의 설렘",
    "capricorn": "꾸준함의 보상",
    "aquarius": "틀을 깨는 영감",
    "pisces": "직감이 전하는 힌트",
}


class ZodiacData(BaseModel):
    sign: str   # 영어 코드 (화면의 선택 목록 value)


def prepare_horoscope_db():
    execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS zodiac VARCHAR(20) NULL")
    execute('''CREATE TABLE IF NOT EXISTS horoscopes (
        sign        VARCHAR(20) NOT NULL,
        fortune_date DATE       NOT NULL,
        text_en     TEXT        NOT NULL,
        text_ko     TEXT        NOT NULL,
        created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (sign, fortune_date))''')


def fetch_horoscope(sign):
    """운세 API에서 오늘 운세(영어)를 가져옴"""
    r = requests.get(HOROSCOPE_URL, params={"sign": sign}, headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
    r.raise_for_status()
    text = (r.json().get("data") or {}).get("horoscope", "").strip()
    if not text:
        raise ValueError("운세 API 응답에 운세가 없습니다.")
    return text


def fortune_title(sign, text):
    for words, title in [
        (("사랑", "연애", "인연"), "💗 마음이 닿는 순간"),
        (("금전", "재물", "지출"), "🪙 오늘의 금전운"),
        (("직장", "업무", "목표"), "🎯 일과 성취"),
        (("친구", "대화", "동료"), "💬 사람과의 연결"),
        (("휴식", "여유", "건강"), "🌿 나를 돌보는 시간"),
    ]:
        if any(word in text for word in words):
            return title
    return "✨ " + TITLES[sign]


SIGN_HINTS = {
    "aries": ("혼자 고민하던 계획을 먼저 제안해 보세요.", "시작하기 전 가장 중요한 한 가지를 정해 보세요."),
    "taurus": ("익숙한 일에서 꾸준히 쌓은 실력을 발휘해 보세요.", "오늘 지킨 작은 약속을 기록해 보세요."),
    "gemini": ("대화 중 마음에 남은 표현을 메모해 보세요.", "오랜 친구와 서로의 근황을 나눠 보세요."),
    "cancer": ("편안하게 쉴 수 있는 공간을 마련해 보세요.", "가까운 사람에게 고마움을 표현해 보세요."),
    "leo": ("함께한 사람에게 공을 돌리면 관계가 더 빛날 거예요.", "좋아하는 일을 다른 사람에게 소개해 보세요."),
    "virgo": ("오래 미룬 서류 한 장부터 정리해 보세요.", "사소해 보였던 질문을 다시 살펴보세요."),
    "libra": ("서로 다른 의견에서 공통점을 찾아보세요.", "일정 사이에 산책할 여유를 남겨 보세요."),
    "scorpio": ("알림을 잠시 끄고 한 가지에만 집중해 보세요.", "궁금했던 주제를 조금 더 깊이 파고들어 보세요."),
    "sagittarius": ("평소 걷지 않던 길로 가 보세요.", "가 보고 싶은 여행지의 지도를 펼쳐 보세요."),
    "capricorn": ("장기 목표를 이번 주에 할 수 있는 일로 나눠 보세요.", "한 달 전과 비교해 달라진 점을 찾아보세요."),
    "aquarius": ("늘 쓰는 도구를 새로운 방식으로 써 보세요.", "엉뚱한 아이디어도 일단 그림으로 그려 보세요."),
    "pisces": ("오늘의 기분을 음악 한 곡으로 표현해 보세요.", "마음에 남은 풍경을 글로 남겨 보세요."),
}


def local_reading(sign, day):
    """한국 날짜와 별자리마다 동일하게 제공하는 자체 제작 오락 콘텐츠."""
    rng = random.Random(f"{day}-{sign}")
    theme, opening = rng.choice([
        ("🌱 작은 시작", "미뤄 온 일을 가볍게 시작하기 좋은 날이에요."),
        ("💬 대화의 온도", "뜻밖의 대화가 새로운 생각으로 이어질 수 있어요."),
        ("🎨 반가운 영감", "익숙한 풍경에서 새로운 아이디어가 떠오를 수 있어요."),
        ("🌿 나만의 속도", "오늘은 잠깐의 여유가 좋은 흐름을 만들어 줄 거예요."),
        ("✨ 작은 발견", "평소 지나치던 것에서 즐거움을 찾을 수 있는 날이에요."),
        ("☀️ 기분 좋은 변화", "일상의 순서를 조금 바꾸면 기분이 한결 가벼워질 거예요."),
    ])
    suggestion = rng.choice(SIGN_HINTS[sign])
    closing = rng.choice(["오늘의 작은 성취를 기록해 두면 내일의 힘이 됩니다.",
                          "결과를 서두르지 않아도 괜찮아요.",
                          "저녁에는 오늘 가장 고마웠던 순간을 떠올려 보세요.",
                          "계획에 없던 즐거움도 반갑게 맞아 보세요."])
    return {"sign": SIGN_INFO[sign], "title": theme + " · " + TITLES[sign],
            "text": " ".join([opening, suggestion, closing]),
            "source": "MEWS 자체 제작 · 재미로 보는 운세", "date": str(day)}


def daily_reading(sign):
    """오늘(한국 날짜) 운세. 저장된 번역이 있으면 그대로, 없으면 가져와서 번역 후 저장"""
    today = datetime.now(KST).date()
    with translate_locks[sign]:
        saved = query_one("SELECT text_ko FROM horoscopes WHERE sign=%s AND fortune_date=%s", (sign, today))
        if saved:
            return saved["text_ko"]
        try:
            original = fetch_horoscope(sign)
        except (requests.RequestException,ValueError,TypeError,AttributeError) as error:
            print("운세 원문 수신 실패:",type(error).__name__)
            raise HTTPException(503,"오늘의 운세 원문을 가져오지 못했습니다. 잠시 후 다시 시도하세요.")
        try:
            text = translate_to_korean(original, SIGN_INFO[sign]["name"])
        except Exception as error:
            print("운세 번역 실패:",type(error).__name__)
            raise HTTPException(503,"운세를 한국어로 번역하지 못했습니다. 잠시 후 다시 시도하세요.")
        execute("INSERT INTO horoscopes (sign, fortune_date, text_en, text_ko) VALUES (%s,%s,%s,%s) "
                "ON DUPLICATE KEY UPDATE text_en=VALUES(text_en), text_ko=VALUES(text_ko)",
                (sign, today, original, text))
        return text


def register_horoscope(app, get_login_user):
    @app.get("/api/zodiac/signs")
    def zodiac_signs(request: Request):
        """선택 목록에 보여줄 별자리 (한글 이름 + 영어 코드)"""
        return [SIGN_INFO[code] for code, *_ in ZODIAC_SIGNS]

    @app.get("/api/horoscope/{sign}")
    def daily(sign: str):
        if sign not in SIGN_INFO:
            raise HTTPException(400, "없는 별자리입니다.")
        if lightweight.ENABLED:
            return local_reading(sign, datetime.now(KST).date())
        text = daily_reading(sign)
        return {"sign": SIGN_INFO[sign], "text": text, "source": "번역 운세",
                "title": fortune_title(sign, text), "date": str(datetime.now(KST).date())}

    @app.put("/api/me/zodiac")
    def set_my_zodiac(data: ZodiacData, request: Request):
        user = get_login_user(request)
        if data.sign not in SIGN_INFO:
            raise HTTPException(400, "없는 별자리입니다.")
        execute("UPDATE users SET zodiac=%s WHERE id=%s", (data.sign, user["id"]))
        return SIGN_INFO[data.sign]

    @app.get("/api/me/horoscope")
    def my_horoscope(request: Request):
        """내 별자리의 오늘 운세. 별자리를 아직 안 골랐으면 sign이 null"""
        user = get_login_user(request)
        sign = user.get("zodiac")
        if sign not in SIGN_INFO:
            return {"sign": None}
        return daily(sign)
