"""Check registration and read-only category shares on the local MEWS server."""
from decimal import Decimal
import secrets
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8081"
HOME = BASE + "/news/index.html"


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
        page.set_default_timeout(12000)
        api = page.request
        errors, category_posts = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: category_posts.append(r.url) if r.url.endswith("/api/me/category") else None)
        assert api.get(BASE + "/api/me/reading-distribution").status == 401
        page.goto(BASE + "/?page=signup")
        page.wait_for_selector("#authDialog[open]")
        assert page.locator("#authTitle").inner_text() == "회원가입"
        page.click("#authDialog .auth-switch")
        assert page.locator("#authTitle").inner_text() == "로그인"
        page.keyboard.press("Escape")
        page.click("#guestRail a")
        page.click("#authDialog .auth-top button")
        url = page.url
        page.click("#menuSignup")
        assert page.url == url
        password = secrets.token_hex(12)
        page.fill("#authDialog [name=username]", "pct_" + secrets.token_hex(6))
        page.fill("#authDialog [name=password]", password)
        page.click("#authDialog form button")
        page.wait_for_selector("#welcome[open]")
        try:
            assert page.locator("#applyTags").is_disabled() and not page.locator("#interests").count()
            for _ in range(3):
                page.keyboard.press("Escape")
            assert page.locator("#welcome[open]").count() == 1
            page.locator("#welcomeTags button").first.click()
            page.click("#applyTags")
            bars = page.locator("#interests button b")
            bars.first.wait_for()
            assert bars.all_text_contents() == ["25%"] * 4
            assert page.locator("#interests h3").last.inner_text() == "추천 기사"
            picks = page.locator("#interests .interest-grid a")
            assert picks.count() == 4 and all(page.locator("#interests .pick-cat").all_text_contents())
            page.locator("#interests button").first.click()
            page.locator(".story-btn").filter(has_text="경제").click()
            assert bars.all_text_contents() == ["25%"] * 4
            assert not category_posts
            page.click("#mobileMenu")
            page.click("#menuAll")
            page.locator(".feed-link").first.click()
            page.wait_for_selector("#detailBox")
            opened = page.locator("#detailBox").get_attribute("data-id")
            first = page.locator(".article-byline .badge-cat").inner_text()
            page.goto(HOME)
            bars.first.wait_for()
            assert sorted(bars.all_text_contents()) == ["0%", "0%", "0%", "100%"]
            assert page.locator(".preference-donut button").filter(has_text=first).locator("b").inner_text() == "100%"
            assert picks.count() == 4
            assert sum(Decimal(t[:-1]) for t in page.locator(".pick-share").all_text_contents()) == 100
            assert not page.locator(f'#interests a[href$="id={opened}"]').count()
            articles = api.get(BASE + "/api/news").json()
            for section in sorted({"정치","경제","사회","문화"} - {first})[:2]:
                item = next(r for r in articles if r["category"] == section)
                assert api.get(BASE + "/api/news/" + str(item["id"])).ok
            page.reload()
            bars.first.wait_for()
            values = [Decimal(t[:-1]) for t in bars.all_text_contents()]
            assert sum(values) == 100 and sorted(values) == [0, Decimal("33.3"), Decimal("33.3"), Decimal("33.4")]
            assert not errors, errors
            print("PASS signup modal, category filters, article opens and 100% rounding")
        finally:
            assert api.delete(BASE + "/api/me", data={"current_password": password}).ok
            browser.close()


if __name__ == "__main__":
    run()
