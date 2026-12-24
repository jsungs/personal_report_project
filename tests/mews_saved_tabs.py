"""Check saved tags, bookmark actions and restricted analytics on the local server."""
import secrets
from playwright.sync_api import sync_playwright, expect

base = "http://localhost:8081"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width":390, "height":844})
    page.set_default_timeout(6000)
    api = page.request
    account = dict(username="tabs_" + secrets.token_hex(6), password=secrets.token_hex(12))
    assert api.post(base + "/api/signup", data=account).ok
    assert api.post(base + "/api/login", data=account).ok
    try:
        for path in ["tag-interest", "tag-trends"]:
            assert api.get(base + "/api/admin/" + path).status == 403
        page.goto(base + "/news/metro.html")
        modes = page.locator(".metro-modes button")
        expect(modes).to_have_text(["출근길", "퇴근길", "북마크"])
        picker = page.locator(".metro-mytags button")
        picker.click()
        tags = page.locator(".tag-picker .keyword-btn")
        tags.first.wait_for()
        selected = sorted(tags.all_text_contents(), key=len, reverse=True)[:5]
        for name in selected:
            page.get_by_role("button", name=name, exact=True).click()
        page.locator(".tag-picker .btn-blue").click()
        chips = page.locator(".selected-tags > .tag-chip")
        extra = page.locator(".selected-tags > .tag-extra")
        expect(extra).to_be_visible()
        for width in [320, 390, 620, 621, 900, 901, 1600]:
            page.set_viewport_size(dict(width=width, height=844))
            page.wait_for_timeout(120)
            count = chips.count()
            assert chips.all_text_contents() == ["#" + t for t in selected[:count]]
            if count < 5:
                expect(extra).to_have_text(str(5-count) + "개 더 선택됨")
            else:
                expect(extra).to_have_count(0)
            assert page.locator(".selected-tags").evaluate("""
                row => [...row.children].slice(1).every(el =>
                  el.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.1)
            """)
            assert picker.bounding_box()["x"] < 40
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
        expect(chips).to_have_count(5)
        page.reload()
        expect(chips).to_have_text(["#" + t for t in selected])
        page.set_viewport_size(dict(width=390, height=844))
        picker.click()
        expect(page.locator(".tag-picker .keyword-btn.selected")).to_have_count(5)
        page.locator(".tag-picker .btn-gray").click()
        modes.first.click()
        stop = page.locator("[data-route=정치] .route-stop").first
        article = stop.get_attribute("data-station")
        assert api.put(base + "/api/me/scraps/" + article).ok
        page.reload()
        modes.last.click()
        expect(page.locator(".bookmark-item")).to_have_count(1)
        assert page.evaluate('document.body.scrollWidth <= innerWidth')
        page.locator(".bookmark-item small button").click()
        expect(page.locator("#stationCard")).to_have_attribute("data-id", article)
        page.keyboard.press("Escape")
        modes.last.click()
        page.click(".bookmark-off")
        expect(page.locator(".bookmark-item")).to_have_count(0)
        assert api.get(base + "/api/me/scraps").json() == []
        print("PASS saved tag order and overflow, bookmark to station, removal and admin permissions")
    finally:
        assert api.delete(base + "/api/me", data={"current_password":account["password"]}).ok
        browser.close()
