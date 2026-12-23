"""Check the four six-stop routes on a running MEWS instance."""
from playwright.sync_api import sync_playwright, expect


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.goto('http://localhost:8081/news/metro.html')
        stations = page.locator('[data-route]:not([data-route=hot]) .route-stop')
        expect(stations).to_have_count(24)
        categories = {str(a['id']): a['category'] for a in page.request.get(
            'http://localhost:8081/api/news').json()}
        for width, height in [(320, 568), (390, 844), (1280, 800)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_function("""() => {
                const svg=document.querySelector('.route-canvas svg')
                return Math.abs(svg.width.baseVal.value-svg.parentElement.clientWidth)<1
            }""")
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert stations.evaluate_all("""stops => stops.every(stop => {
                const r = stop.getBoundingClientRect()
                return stop.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })""")
        # Travel from politics to culture via the intermediate line.
        stations.first.click()
        expect(page.locator('#stationCard')).to_have_attribute('data-line','정치')
        page.keyboard.press('Escape')
        page.evaluate('''() => {
            const canvas = document.querySelector('.route-canvas')
            const observer = new MutationObserver(() => {
                const marker = canvas.querySelector('.route-train g')
                if (marker) {
                    window.originX = marker.transform.baseVal.getItem(0).matrix.e
                    window.originY = marker.transform.baseVal.getItem(0).matrix.f
                    observer.disconnect()
                }
            })
            observer.observe(canvas,{subtree:true,childList:true,attributes:true})
        }''')
        stations.last.click()
        expect(page.locator('#stationCard')).to_have_attribute('data-line','문화')
        assert stations.first.evaluate('''el => Math.abs(el.offsetLeft-window.originX)<2 &&
            Math.abs(el.offsetTop-window.originY)<2''')
        page.keyboard.press('Escape')
        for name in ['정치', '경제', '사회', '문화']:
            page.locator('.route-menu').get_by_role('button',name=name).click()
            expect(stations.locator('b')).to_have_text(list('123456'))
            expect(page.locator('.route-index button')).to_have_count(6)
            positions = stations.evaluate_all('els=>els.map(e=>e.getBoundingClientRect().x)')
            assert positions == sorted(set(positions))
            ids = stations.evaluate_all('els=>els.map(e=>e.dataset.station)')
            assert len(set(ids)) == 6 and all(categories[i]==name for i in ids)
            stations.nth(2).click()
            expect(page.locator('#stationCard')).to_have_attribute('data-id',ids[2])
            page.locator('.station-nav button').last.click()
            expect(page.locator('#stationCard')).to_have_attribute('data-id',ids[3])
            page.keyboard.press('Escape')
            page.click('.route-all')
            expect(stations).to_have_count(24)
        page.locator('.route-menu .story-btn').last.click()
        page.locator('.route-index button').last.click()
        page.locator('.metro-card-btns button').first.click()
        page.click('#tripMap')
        expect(page.locator('#stationCard')).to_have_attribute('data-id',ids[-1])
        page.keyboard.press('Escape')
        expect(page.locator('.route-menu .active')).to_have_attribute('aria-label','문화')
        assert stations.evaluate_all('els=>els.map(e=>e.dataset.station)') == ids
        assert not errors, errors
        browser.close()
        print('PASS categories, 24 targets, mobile and desktop, navigation and map restore')


if __name__ == '__main__':
    run()
