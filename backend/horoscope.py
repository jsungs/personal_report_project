# 별자리 오늘의 운세
# - 화면에서는 한글 이름으로 고르고, 운세 API에는 아래 표의 영어 코드로 보냄
# - 사용자가 고른 별자리는 users.zodiac에 영어 코드로 저장
# - 운세 API는 영어로 답하므로 LLM은 번역에만 사용
# - 번역한 운세는 별자리·날짜별로 DB(horoscopes)에 저장해서 같은 날에는 다시 번역하지 않음
import os
import re
import time
import threading
from datetime import datetime, timedelta, timezone

import requests
from fastapi import HTTPException, Request
from pydantic import BaseModel

from db import query_one, execute
from llm import translate_to_korean, is_korean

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
fallbacks = {}
# Original Korean readings for days when the translation service is unavailable.
READINGS = {
    "aries": ("먼저 내딛는 한 걸음", "미뤄 두었던 일을 시작하기 좋은 날이에요.", "속도를 조금 늦추면 놓쳤던 기회가 보여요."),
    "taurus": ("차곡차곡 쌓이는 결실", "익숙한 일에서 뜻밖의 성과가 나타나요.", "작은 습관을 바꾸면 하루가 한결 편안해져요."),
    "gemini": ("대화가 여는 기회", "짧은 안부가 반가운 소식으로 돌아올 수 있어요.", "다른 사람의 이야기에 아이디어가 숨어 있어요."),
    "cancer": ("마음이 쉬어 가는 날", "가까운 사람과 시간을 보내면 기운을 되찾아요.", "혼자만의 시간이 복잡한 생각을 정리해 줘요."),
    "leo": ("빛나는 존재감", "자신 있게 꺼낸 의견에 힘이 실려요.", "주변의 공을 알아주면 내 매력도 함께 빛나요."),
    "virgo": ("작은 발견의 힘", "세심하게 살핀 덕분에 좋은 선택을 할 수 있어요.", "완벽함을 내려놓으면 일에 속도가 붙어요."),
    "libra": ("균형을 찾는 순간", "서로 다른 의견 사이에서 좋은 답을 찾게 돼요.", "오늘은 내 마음에 더 귀를 기울여도 좋아요."),
    "scorpio": ("집중이 만드는 변화", "하나에 깊이 몰입하기 좋은 날이에요.", "익숙한 문제를 새 각도로 보면 실마리가 풀려요."),
    "sagittarius": ("새로운 길의 설렘", "처음 만나는 사람에게서 배울 점을 발견해요.", "낯선 풍경이 새로운 계획에 영감을 줘요."),
    "capricorn": ("꾸준함의 보상", "쌓아 온 노력이 눈에 보이기 시작해요.", "목표를 작게 나누면 막막함이 사라져요."),
    "aquarius": ("틀을 깨는 영감", "엉뚱해 보이던 생각이 멋진 제안이 될 수 있어요.", "협업에서 나만의 강점을 발견할 수 있어요."),
    "pisces": ("직감이 전하는 힌트", "문득 떠오른 생각이 길잡이가 되어 줘요.", "마음을 움직이는 일에 집중하면 활력이 생겨요."),
}
TIPS = ("오늘 하고 싶은 한 가지를 적어 보세요.", "점심 후엔 잠깐 산책하며 여유를 찾아보세요.",
        "고마웠던 사람에게 짧은 메시지를 보내 보세요.", "오후에는 가장 중요한 일에 시간을 남겨 두세요.",
        "오래 묵힌 계획을 다시 펼쳐 보세요.", "저녁에는 좋아하는 음악으로 하루를 마무리해 보세요.",
        "작은 성취도 잊지 말고 스스로 칭찬해 주세요.")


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
    token = os.getenv("HOROSCOPE_API_KEY", "").strip()
    if token:
        try:
            result = requests.get("https://api.api-ninjas.com/v1/horoscope",
                                  headers={"X-Api-Key": token}, params={"zodiac": sign}, timeout=4)
            result.raise_for_status()
            horoscope = result.json()["horoscope"]
            if isinstance(horoscope, str) and horoscope.strip():
                return horoscope.strip()
        except (requests.RequestException, ValueError, TypeError, KeyError):
            pass
    r = requests.get(HOROSCOPE_URL, params={"sign": sign}, headers={"User-Agent": "Mozilla/5.0"}, timeout=5)
    r.raise_for_status()
    text = (r.json().get("data") or {}).get("horoscope", "").strip()
    if not text:
        raise ValueError("운세 API 응답에 운세가 없습니다.")
    return text


def korean_only(text):
    return bool(text and is_korean(text) and not re.search(r"[a-zA-Z]", text))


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
    return "✨ " + READINGS[sign][0]


def daily_reading(sign):
    today = datetime.now(KST).date()
    with translate_locks[sign]:
        saved = query_one("SELECT text_ko FROM horoscopes WHERE sign=%s AND fortune_date=%s", (sign, today))
        if saved and korean_only(saved["text_ko"]):
            return saved["text_ko"], "번역 운세"

        if time.monotonic() >= fallbacks.get(sign, 0):
            try:
                original = fetch_horoscope(sign)
                text = translate_to_korean(original, SIGN_INFO[sign]["name"])
                if not korean_only(text):
                    raise ValueError("한국어 번역 확인 실패")
            except Exception as error:
                print("별자리 운세 대체 콘텐츠 사용", type(error).__name__)
                fallbacks[sign] = time.monotonic() + 900
            else:
                execute("INSERT INTO horoscopes (sign, fortune_date, text_en, text_ko) VALUES (%s,%s,%s,%s) "
                        "ON DUPLICATE KEY UPDATE text_en=VALUES(text_en), text_ko=VALUES(text_ko)",
                        (sign, today, original, text))
                return text, "번역 운세"

        seed = today.toordinal() + list(SIGN_INFO).index(sign)
        return READINGS[sign][1 + seed % 2] + " " + TIPS[seed % len(TIPS)], "뮤스 자체 운세"


def register_horoscope(app, get_login_user):
    @app.get("/api/zodiac/signs")
    def zodiac_signs(request: Request):
        """선택 목록에 보여줄 별자리 (한글 이름 + 영어 코드)"""
        return [SIGN_INFO[code] for code, *_ in ZODIAC_SIGNS]

    @app.get("/api/horoscope/{sign}")
    def daily(sign: str):
        if sign not in SIGN_INFO:
            raise HTTPException(400, "없는 별자리입니다.")
        text, source = daily_reading(sign)
        return {"sign": SIGN_INFO[sign], "text": text, "source": source,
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
