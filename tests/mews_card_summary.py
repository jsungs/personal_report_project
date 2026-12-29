"""Test the read-only summary preview and explicit generation on the new map."""
from playwright.sync_api import expect, sync_playwright


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(reduced_motion="reduce", viewport=dict(width=390, height=844))
        page.set_default_timeout(5500)
        requests = []
        cached = {}
        lines = "\n".join(f"요약 {n}" for n in range(1, 4))

        def summary(route):
            if "background=true" in route.request.url:
                # Keep advance preparation out of the way: this test covers the card itself.
                route.fulfill(status=503, json={"detail": "busy"})
                return
            method = route.request.method
            article = route.request.url.split("/")[-2]
            requests.append((method, article))
            if method == "POST":
                cached[article] = lines
            route.fulfill(json={"summary": cached.get(article)})

        page.route("**/api/articles/*/summary*", summary)
        page.goto("http://localhost:8081/news/metro.html")
        stops = page.locator("[data-route=정치] .route-stop")
        first, second = [stops.nth(i).get_attribute("data-station") for i in (0,1)]
        cached[first] = lines
        stops.first.click()
        sentences = page.locator(".station-summary li")
        expect(sentences).to_have_count(2)
        assert requests == [("GET", first)]
        page.click(".station-summary button")
        expect(sentences).to_have_count(3)
        page.click(".station-summary button")
        expect(sentences).to_have_count(2)
        page.click(".go-next")
        expect(page.locator("#stationCard")).to_have_attribute("data-id",second)
        expect(page.locator(".summary-open")).to_be_visible()
        assert not any(method=="POST" for method,_ in requests)
        page.click(".summary-open")
        expect(sentences).to_have_count(3)
        page.click(".station-summary button")
        page.click(".station-summary button")
        assert [i for m,i in requests if m=="POST"] == [second]
        page.click(".go-prev")
        expect(page.locator("#stationCard")).to_have_attribute("data-id",first)
        expect(sentences).to_have_count(2)
        assert page.locator("#stationCard").evaluate("el=>el.scrollWidth<=el.clientWidth")
        browser.close()
        print("PASS cached preview, requested generation, collapse, no duplicate POST, station change")


if __name__ == "__main__":
    run()
