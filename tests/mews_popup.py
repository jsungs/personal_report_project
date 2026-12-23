"""Interest popup, responsive panels and Korean readings on a local MEWS server."""
import secrets
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8081"
HOME = BASE + "/news/index.html"


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1366, "height": 860}, reduced_motion="reduce")
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/api/articles/*/summary", lambda r: r.fulfill(json={"summary": "테스트"}))
        api = page.request
        account = {"username": "pop_" + secrets.token_hex(6), "password": secrets.token_hex(12)}
        assert api.post(BASE + "/api/signup", data=account).ok
        assert api.post(BASE + "/api/login", data=account).ok
        try:
            items = api.get(BASE + "/api/news").json()
            seen = [a["id"] for a in items[:5]]
            for i, aid in enumerate(seen):
                page.goto(BASE + "/news/detail.html?id=" + str(aid))
                page.wait_for_selector(".detail-title")
                if i == 3:
                    page.goto(HOME)
                    page.wait_for_selector(".interest-grid a")
                    assert not page.locator("#interestPopup[open]").count()
            page.goto(HOME)
            popup = page.locator("#interestPopup[open]")
            popup.wait_for()
            title = popup.locator(".feed-title").inner_text()
            assert title in page.locator(".interest-grid a").evaluate_all("els=>els.map(e=>e.title)")
            assert int(popup.locator("a").get_attribute("href").split("id=")[1]) not in seen
            assert "%" in popup.inner_text()
            for width in (1366, 390, 320):
                page.set_viewport_size({"width": width, "height": 800})
                assert popup.evaluate("e=>e.scrollWidth<=e.clientWidth && e.offsetWidth<=innerWidth")
            popup.locator("button").click()
            page.reload()
            page.wait_for_selector(".interest-grid a")
            assert not popup.count()
            # Boundary draws should pick the corresponding displayed weight.
            uid = api.get(BASE + "/api/me").json()["id"]
            page.add_init_script("""
              if (sessionStorage.draw && location.pathname.endsWith('index.html')) {
                Math.random = () => Number(sessionStorage.draw)
                localStorage.setItem('mews.interestPopup.'+sessionStorage.member, JSON.stringify({opens:5}))
              }
            """)
            for draw in (0, 0.9999):
                page.evaluate("([n,id])=>{sessionStorage.draw=n;sessionStorage.member=id}", [draw,uid])
                page.goto(HOME)
                popup.wait_for()
                expected = page.locator(".interest-grid a").evaluate_all(
                    "els=>els.filter(e=>parseFloat(e.querySelector('b').textContent)>0).map(e=>e.title)")
                assert popup.locator(".feed-title").inner_text() == expected[0 if draw == 0 else -1]
                if draw == 0:
                    popup.locator("button").click()
                else:
                    popup.locator("a").click()
                    page.wait_for_selector("#tripMap")
                    assert page.locator(".detail-title").inner_text() == expected[-1]
            assert not errors, errors
            print("PASS interest popup after five reads, top-four weighted pool, mobile widths, one-time display")
        finally:
            assert api.delete(BASE + "/api/me", data={"current_password":account["password"]}).ok
            browser.close()


if __name__ == "__main__":
    run()
