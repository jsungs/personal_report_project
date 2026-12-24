"""Run against local MEWS with Playwright and Chrome. Uses a temporary account."""
import secrets
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8081"


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1366, "height": 850})
        page.set_default_timeout(9000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(BASE + "/news/index.html", wait_until="domcontentloaded")
        page.wait_for_selector(".feed-tile")
        assert page.title() == "MEWS"
        assert page.locator(".feed-tile").count() == 9
        page.click("#viewToggle")
        assert page.locator(".news-table tbody tr").count() == 9
        page.click("#viewToggle")
        page.locator("#metroOpen").click()
        frame = page.frame_locator("#metroFrame")
        frame.locator(".route-stop").first.wait_for()
        page.locator("#metroClose").click()
        api = page.request
        account = {"username": "mews_" + secrets.token_hex(6), "password": secrets.token_hex(12)}
        assert api.post(BASE + "/api/signup", data=account).ok
        assert api.post(BASE + "/api/login", data=account).ok
        try:
            rows = api.get(BASE + "/api/news").json()
            article = next(a for a in rows if a["tags"])
            tag, category = article["tags"][0], article["category"]
            assert api.put(BASE + "/api/me/tags", data={"tags": [tag]}).ok
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#memberCard")
            page.wait_for_function("document.querySelector('#statTags').textContent === '1'")
            assert not page.locator("#menuBrief").count()
            page.wait_for_selector('#interests a')
            assert page.locator('#interests button').count()==4
            assert 'KNN' in page.locator('#interests small').inner_text()
            page.click("#menuAll")
            page.wait_for_selector("#newsList .feed-tile:nth-child(9)")
            page.wait_for_timeout(500)
            tiles = page.locator(".tile-category")
            order = tiles.all_text_contents()
            assert len(order) == 9
            for i in range(0, 8, 4):
                assert set(order[i:i+4]) == {"정치", "경제", "사회", "문화"}, order
            page.click("#viewToggle")
            page.click("#viewToggle")
            assert order == tiles.all_text_contents()
            page.locator("#pageBox button").nth(1).click()
            page.locator("#pageBox button").first.click()
            assert order == tiles.all_text_contents()
            page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            page.locator("#weatherPanel .panel-toggle").click()
            page.wait_for_function("document.querySelector('#weatherPanelBody').clientHeight === 0")
            page.locator("#weatherPanel .panel-toggle").click()
            page.wait_for_function("document.querySelector('#weatherPanelBody').clientHeight > 0")
            page.emulate_media(reduced_motion="reduce")
            assert page.locator("#weatherPanelBody").evaluate("e => getComputedStyle(e).transitionDuration") == "0s"
            for width in [1440, 1280, 1101, 1024, 768, 390, 360]:
                page.set_viewport_size({"width":width, "height":850})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                assert page.evaluate("""() => {
                    const rects = [...document.querySelectorAll('.feed-tile')].map(t => t.getBoundingClientRect());
                    return rects.every(r => Math.abs(r.width-rects[0].width)<1 && r.height===rects[0].height)
                }"""), width
            page.set_viewport_size({"width":1366, "height":850})
            page.emulate_media(reduced_motion="no-preference")
            page.locator(".story-btn").filter(has_text=category).click()
            page.wait_for_selector(".feed-tile")
            page.reload()
            page.wait_for_selector(".feed-tile")
            assert page.locator(".story-btn.active").evaluate("e=>e.lastChild.textContent") == category
            assert api.get(BASE+"/api/me/tags").json()==[tag]
            assert set(tiles.all_text_contents()) == {category}
            page.locator("#metroOpen").click()
            frame.locator("[data-route=hot] [data-station]").first.wait_for()
            allowed={a["id"] for a in rows if a["category"]==category and tag in a["tags"]}
            selected_ids = frame.locator(f'[data-route="{category}"] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)')
            assert len(selected_ids)==6
            assert set(selected_ids[:min(len(allowed),6)]) <= allowed
            hot_ids = frame.locator('[data-route=hot] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)')
            assert not frame.locator(".later").count()
            # Global hot articles may predate the latest 1,000 feed entries.
            hot_urls = {a["id"]: a["url"] for a in api.get(BASE + "/api/news/hot").json()}
            frame.locator("[data-route=hot] [data-station]").first.click()
            frame.locator(".metro-card-btns .later").click()
            frame.locator('.later[aria-pressed=true]').wait_for()
            assert api.get(BASE+'/api/me/scraps').json()==[hot_ids[0]]
            frame.locator(".metro-card-btns button").first.click()
            page.wait_for_url("**/detail.html*")
            page.wait_for_selector("#aiSummary")
            assert not page.locator("#summaryButton").count()
            assert page.locator(".article-heading .detail-title").inner_text()
            assert not page.locator("#summaryDialog").count()
            assert page.evaluate("""() => !!document.querySelector('#summaryResult progress') ===
                !!document.querySelector('#summaryResult #summaryAd')""")
            page.wait_for_selector("#summaryResult li, #summaryResult progress, #summaryResult button")
            page.wait_for_selector("#relatedBox .related-card")
            current = page.locator('.article-byline .badge-cat').inner_text()
            assert page.locator('#relatedBox .badge-cat').all_text_contents() == [current]*3
            other = page.locator('#otherBox .badge-cat').all_text_contents()
            assert len(other) == 3 and current not in other
            assert page.locator('.related-card').evaluate_all(
                "els=>els.every(e=>getComputedStyle(e).backgroundImage.includes('gradient'))")
            assert page.locator('#interests').count()==0
            assert page.locator("#sourceLink").get_attribute("href") == hot_urls[hot_ids[0]]
            assert page.locator(".article-heading .detail-buttons").is_visible()
            assert page.locator(".bottom-tools").is_visible()
            assert page.locator(".bottom-tools .tool-list").inner_text().endswith("목록으로")
            assert page.locator(".detail-content + #aiSummary").count() == 1
            assert page.locator(".bottom-tools .tool-list").get_attribute("href") == "index.html"
            assert page.locator(".detail-buttons .source-link").count() == 2
            assert page.locator("#sourceLinkBottom").get_attribute("href") == hot_urls[hot_ids[0]]
            assert page.locator("#sourceLinkBottom").get_attribute("target") == "_blank"
            for heading in ["#relatedHeading", "#sameHeading", "#otherHeading"]:
                assert "linear-gradient" in page.locator(heading).evaluate("e => getComputedStyle(e).backgroundImage")
            page.click("#fontLargerBottom")
            assert page.locator(".detail-content").evaluate("node => getComputedStyle(node).fontSize") == "18px"
            page.click("#fontSmaller")
            assert page.locator("#scrapButton").get_attribute("aria-pressed") == "true"
            assert page.locator("#scrapButtonBottom").get_attribute("aria-pressed") == "true"
            page.click("#scrapButtonBottom")
            page.wait_for_selector('#scrapButton[aria-pressed="false"]')
            assert page.locator("#scrapButtonBottom").get_attribute("aria-pressed") == "false"
            for panel in ["weatherPanel", "stockPanel", "exchangePanel", "fortunePanel", "tripNav"]:
                assert page.locator("#" + panel).is_visible(), panel
            assert page.locator('#tripNav > *').all_text_contents() == ['← 이전역', '뉴스 노선도', '다음역 →']
            page.click('#tripMap')
            page.wait_for_selector("#metroDialog[open]")
            frame.locator('[data-route=hot] .route-stop[aria-current=step]').click()
            frame.locator('#stationCard').wait_for()
            assert int(frame.locator('#stationCard').get_attribute('data-id')) == hot_ids[0]
            assert frame.locator('[data-route=hot] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)') == hot_ids
            assert frame.locator('.metro-card-btns .later').get_attribute('aria-pressed') == 'false'
            page.locator("#metroClose").click()
            for width in [1440, 1200, 1024, 768, 390]:
                page.set_viewport_size({"width": width, "height": 850})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            assert not errors, errors
            print("PASS guest, tags, balanced shuffle, card grid, sidebar, reduced motion, category, refresh, map, bookmark, article panels, return, responsive layout")
        finally:
            assert api.delete(BASE + "/api/me", data={"current_password": account["password"]}).ok
            browser.close()


if __name__ == "__main__":
    run()
