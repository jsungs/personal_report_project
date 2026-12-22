"""Check React service panels with a temporary account and a simulated GPS fix."""
import secrets
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8081"


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 390, "height": 844},
                                geolocation={"latitude": 35.1796, "longitude": 129.0756},
                                permissions=["geolocation"])
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        api = page.request
        assert api.get(BASE + "/api/stocks").status == 401
        assert api.post(BASE + "/api/weather", data={"latitude": 91, "longitude": 0}).status == 422
        account = {"username": "life_" + secrets.token_hex(5), "password": secrets.token_hex(12)}
        assert api.post(BASE + "/api/signup", data=account).ok
        assert api.post(BASE + "/api/login", data=account).ok
        try:
            with page.expect_request(lambda r: r.url.endswith("/api/weather") and r.method == "POST") as gps:
                page.goto(BASE + "/news/index.html")
            assert gps.value.post_data_json == {"latitude": 35.18, "longitude": 129.08}
            page.wait_for_selector("#weatherNow")
            assert "현재 위치" in page.locator("#weatherCity").inner_text()
            page.click("#stockToggle")
            rows = page.locator(".stock-choices button")
            rows.first.wait_for()
            assert rows.count() == 30
            first = rows.first.inner_text()
            page.locator(".catalog").get_by_text("다음", exact=True).click()
            assert rows.first.inner_text() != first
            page.fill("#stockQuery", "005930")
            assert "삼성전자" in rows.first.inner_text()
            rows.first.click()
            page.wait_for_selector("#stockList li")
            assert "005930" in page.locator("#stockList").inner_text()
            page.fill("#stockQuery", "하이닉스")
            assert "SK하이닉스" in rows.first.inner_text()
            page.locator("#stockList button").first.click()
            page.wait_for_selector("#stockList li", state="detached")
            page.fill("#stationQuery", "서울역")
            page.click("#stationForm button")
            page.locator("#busResults button").first.wait_for()
            page.fill("#stationQuery", "02005")
            page.click("#stationForm button")
            page.locator("#busResults button").filter(has_text="02005").first.click()
            page.wait_for_selector("#busResults p")
            page.select_option("#zodiacSelect", "aries")
            page.wait_for_selector("#fortuneText:not(:empty)", timeout=30000)
            assert api.get(BASE + "/api/me").json()["zodiac"] == "aries"
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            print("PASS GPS, stock list and search, registration, removal, Seoul bus, horoscope")
        finally:
            assert api.delete(BASE + "/api/me", data={"current_password": account["password"]}).ok
            browser.close()


if __name__ == "__main__":
    run()
