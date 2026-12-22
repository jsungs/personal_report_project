"""Run against local MEWS. Only the new temporary account is removed."""
import secrets
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8081"


def check_layout(page):
    for width in (1440, 1101, 960, 701, 390, 320):
        page.set_viewport_size({"width": width, "height": 740})
        overflow = page.evaluate("""() => {
            const selectors = 'html,.feed-link,.panel-content>div,.extra-sidebar,.profile-activity,.detail-buttons,.suggest-card';
            return [...document.querySelectorAll(selectors)]
              .filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
              .map(e => [e.id || e.className, e.scrollWidth, e.clientWidth]);
        }""")
        assert not overflow, (width, overflow)
    page.set_viewport_size({"width": 1366, "height": 800})


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(reduced_motion="reduce")
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        api = page.request
        account = {"username": "updates_" + secrets.token_hex(5), "password": secrets.token_hex(12)}
        assert api.get(BASE + "/api/me/activity").status == 401
        assert api.post(BASE + "/api/signup", data=account).ok
        assert api.post(BASE + "/api/login", data=account).ok
        try:
            ids = [a["id"] for a in api.get(BASE + "/api/news").json()[:4]]
            assert api.get(BASE + "/api/me/activity").json() == {"reads": [], "scraps": []}
            for article in ids:
                assert api.put(f"{BASE}/api/me/scraps/{article}").ok
                assert api.get(f"{BASE}/api/news/{article}").ok
            assert api.get(f"{BASE}/api/news/{ids[0]}").ok
            activity = api.get(BASE + "/api/me/activity").json()
            assert [a["id"] for a in activity["reads"]] == [ids[0], ids[3], ids[2]]
            assert [a["id"] for a in activity["scraps"]] == ids[:0:-1]

            rates = dict(USD=1300, EUR=1500, JPY100=950, CNY=180, GBP=1700)
            page.route("**/api/exchange-rates", lambda r: r.fulfill(json={"rates": rates}))
            page.route("**/api/weather", lambda r: r.fulfill(json={
                "city": "서울", "now": None, "next": [],
                "tomorrow": {"date": "12/23", "kind": "clear", "min": 1, "max": 4, "label": "맑음"}
            }))
            page.clock.install()
            page.goto(BASE + "/news/index.html")
            page.wait_for_selector(".feed-tile")
            page.wait_for_selector("#rateList li:nth-child(3)")
            page.click("#rateToggle")
            for code in ("CNY", "GBP"):
                page.check(f"#rateOptions input[value={code}]")
            assert page.locator("#rateOptions input:enabled").count() == 5
            assert page.locator("#rateList li").count() == 5
            check_layout(page)
            rates.update(USD=1301.25, EUR=1498)
            with page.expect_request("**/api/my-stocks"):
                page.clock.fast_forward(60000)
            with page.expect_request("**/api/exchange-rates"):
                page.clock.fast_forward(240000)
            page.get_by_text("↑ 1.25원", exact=True).wait_for()
            page.get_by_text("↓ 2.00원", exact=True).wait_for()
            assert page.locator("#rateList").inner_text().count("보합") == 3
            with page.expect_request("**/api/weather"):
                page.clock.fast_forward(300000)
            page.click("#myPage")
            page.wait_for_selector("#recentReads a")
            for selector in ("#recentReads", "#recentScraps"):
                assert page.locator(selector + " a").count() == 3
            columns = page.locator(".profile-activity section").evaluate_all(
                "items => items.map(e => [e.offsetTop, e.offsetWidth])")
            assert columns[0] == columns[1]
            check_layout(page)
            page.locator("#recentReads a").first.click()
            page.wait_for_selector(".detail-title")
            page.wait_for_selector("#rateList li:nth-child(5)")
            check_layout(page)
            assert not errors, errors
            print("PASS recent reads, bookmarks, automatic updates, exchange selection and responsive layout")
        finally:
            assert api.delete(BASE + "/api/me", data={"current_password": account["password"]}).ok
            browser.close()


if __name__ == "__main__":
    run()
