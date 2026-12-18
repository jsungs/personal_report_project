"""Recent reference exchange rates for the sidebar."""
import threading
import time

import requests
from fastapi import HTTPException

RATES_URL = "https://api.frankfurter.dev/v2/rates"
CACHE_SECONDS = 300
cache = {"expires": 0, "data": None}
cache_lock = threading.Lock()


def fetch_rates():
    with cache_lock:
        if cache["data"] and time.time() < cache["expires"]:
            return cache["data"]
        try:
            response = requests.get(
                RATES_URL,
                params={"base": "KRW", "quotes": "USD,EUR,JPY"},
                timeout=10,
            )
            response.raise_for_status()
            rows = response.json()
        except (requests.RequestException, ValueError):
            raise HTTPException(502, "환율 정보를 불러오지 못했습니다. 잠시 후 다시 시도하세요.")

        values = {row.get("quote"): row for row in rows if row.get("rate")}
        if not all(code in values for code in ("USD", "EUR", "JPY")):
            raise HTTPException(502, "환율 제공처에서 원화 기준 환율을 찾지 못했습니다.")
        dates = [row.get("date") for row in values.values() if row.get("date")]
        result = {
            "date": max(dates) if dates else None,
            "rates": {
                "USD": round(1 / values["USD"]["rate"], 2),
                "EUR": round(1 / values["EUR"]["rate"], 2),
                "JPY100": round(100 / values["JPY"]["rate"], 2),
            },
        }
        cache["data"] = result
        cache["expires"] = time.time() + CACHE_SECONDS
        return result


def register_exchange(app):
    @app.get("/api/exchange-rates")
    def exchange_rates():
        return fetch_rates()
