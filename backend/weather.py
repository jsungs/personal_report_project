# 오늘·내일 날씨 (Open-Meteo, 키 필요 없음)
# - 오늘: 지금 날씨 1개 + 그 뒤 1시간 단위 4개 (화면에서 기온 꺾은선 그래프 + 날씨 아이콘)
# - 내일: 날짜, 최저·최고 기온, 날씨, 강수확률
# - 같은 내용을 10분 동안 저장해 두고 다시 쓰므로 새로고침해도 API를 매번 부르지 않음
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import requests
from fastapi import HTTPException
from pydantic import BaseModel, Field


class Location(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
CITY = {"name": "서울", "latitude": 37.5665, "longitude": 126.978}
KST = timezone(timedelta(hours=9))
CACHE_SECONDS = 600
NEXT_HOURS = 4   # 지금 날씨 뒤로 그래프에 보여줄 시간 수
WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"]

cache = {}
cache_lock = threading.Lock()


def weather_kind(code):
    """WMO 날씨 코드 → (아이콘 종류, 한글 설명). 아이콘 종류는 화면에서 그림을 고를 때 씀"""
    if code in (0,):
        return "clear", "맑음"
    if code in (1,):
        return "clear", "대체로 맑음"
    if code in (2,):
        return "partly", "구름 조금"
    if code in (3,):
        return "cloudy", "흐림"
    if code in (45, 48):
        return "fog", "안개"
    if code in (51, 53, 55, 56, 57):
        return "drizzle", "이슬비"
    if code in (61, 63, 65, 66, 67):
        return "rain", {61: "약한 비", 63: "비", 65: "강한 비"}.get(code, "어는 비")
    if code in (80, 81, 82):
        return "rain", "소나기"
    if code in (71, 73, 75, 77, 85, 86):
        return "snow", {71: "약한 눈", 73: "눈", 75: "많은 눈", 77: "싸락눈"}.get(code, "소낙눈")
    if code in (95, 96, 99):
        return "thunder", "뇌우"
    return "cloudy", "알 수 없음"


def keyed_weather(key, latitude, longitude):
    response = requests.get("https://api.weatherapi.com/v1/forecast.json",
                            params={"key": key, "q": f"{latitude},{longitude}",
                                    "days": 2, "lang": "ko"}, timeout=4)
    response.raise_for_status()
    data = response.json()
    def hour(item):
        return {"hour": datetime.fromtimestamp(item["time_epoch"], KST).hour,
                "temp": round(item["temp_c"]), "label": item["condition"]["text"],
                "is_day": bool(item["is_day"])}

    current = dict(data["current"], time_epoch=data["current"]["last_updated_epoch"])
    forecast = data["forecast"]["forecastday"]
    upcoming = [hour(item) for day in forecast for item in day["hour"]
                if item["time_epoch"] > time.time()][:NEXT_HOURS]
    day = forecast[1]["day"]
    tomorrow = datetime.fromisoformat(forecast[1]["date"])
    return {"city": data["location"]["name"], "region": data["location"]["region"],
            "now": hour(current), "next": upcoming, "provider": "WeatherAPI",
            "tomorrow": {"date": f"{tomorrow.month}월 {tomorrow.day}일 ({WEEKDAYS[tomorrow.weekday()]})",
                         "min": round(day["mintemp_c"]), "max": round(day["maxtemp_c"]),
                         "rain_chance": day["daily_chance_of_rain"], "label": day["condition"]["text"]}}


def fetch_forecast(latitude, longitude):
    """날씨 응답 (10분 캐시)"""
    key = (round(latitude, 2), round(longitude, 2))
    with cache_lock:
        previous = cache.get(key)
        if previous and time.monotonic() - previous[0] < CACHE_SECONDS:
            return previous[1]
    token = os.getenv("WEATHER_API_KEY", "").strip()
    if token:
        try:
            result = keyed_weather(token, *key)
            return cache_result(key, result)
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
            pass
    r = requests.get(WEATHER_URL, timeout=10, params={
        "latitude": key[0],
        "longitude": key[1],
        "hourly": "temperature_2m,weather_code,is_day",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "timezone": "Asia/Seoul",
        "forecast_days": 2,
    })
    r.raise_for_status()
    return cache_result(key, dict(build_weather(r.json()), provider="Open-Meteo"))


def cache_result(key, raw):
    with cache_lock:
        if len(cache) >= 256:
            cache.pop(next(iter(cache)))
        cache[key] = (time.monotonic(), raw)
    return raw


def build_weather(raw):
    now = datetime.now(KST).replace(tzinfo=None)
    hourly = raw["hourly"]
    times = [datetime.fromisoformat(t) for t in hourly["time"]]

    # 지금 시각(정시로 내림) 1개 + 그 뒤 1시간 단위 4개 (그래프용)
    start = now.replace(minute=0, second=0, microsecond=0)
    hours = []
    for i, t in enumerate(times):
        if t >= start and len(hours) < 1 + NEXT_HOURS:
            kind, label = weather_kind(hourly["weather_code"][i])
            hours.append({"hour": t.hour, "temp": round(hourly["temperature_2m"][i]),
                          "kind": kind, "label": label, "is_day": bool(hourly["is_day"][i])})

    daily = raw["daily"]
    tomorrow_date = datetime.fromisoformat(daily["time"][1]).date()
    kind, label = weather_kind(daily["weather_code"][1])
    tomorrow = {
        "date": f"{tomorrow_date.month}월 {tomorrow_date.day}일 ({WEEKDAYS[tomorrow_date.weekday()]})",
        "min": round(daily["temperature_2m_min"][1]),
        "max": round(daily["temperature_2m_max"][1]),
        "rain_chance": daily["precipitation_probability_max"][1],
        "kind": kind, "label": label, "is_day": True,
    }
    return {"city": CITY["name"], "now": hours[0] if hours else None, "next": hours[1:], "tomorrow": tomorrow}


def register_weather(app):
    def forecast(latitude, longitude):
        try:
            return dict(fetch_forecast(latitude, longitude))
        except Exception as e:
            print("날씨 불러오기 실패:", type(e).__name__)
            raise HTTPException(502, "날씨를 불러오지 못했습니다. 잠시 후 다시 시도하세요.")

    @app.get("/api/weather")
    def weather():
        return forecast(CITY["latitude"], CITY["longitude"])

    @app.post("/api/weather")
    def local_weather(location: Location):
        result = forecast(location.latitude, location.longitude)
        result["city"] = "현재 위치"
        return result
