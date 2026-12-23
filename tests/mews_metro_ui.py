"""Exercise the animated metro UI with the local news feed."""
from playwright.sync_api import sync_playwright, expect


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(viewport={'width': 1100, 'height': 730})
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        pending = []
        page.route('**/api/news', lambda route: pending.append(route))
        page.goto('http://localhost:8081/news/metro.html', wait_until='domcontentloaded')
        expect(page.locator('.rail-loading i')).to_be_visible()
        assert not page.locator('body').inner_text().strip()
        for _ in range(50):
            if pending:
                break
            page.wait_for_timeout(50)
        pending[0].continue_()
        board = page.locator('.departure')
        expect(board).to_be_enabled()
        hot = page.request.get('http://localhost:8081/api/news/hot').json()
        expect(page.locator('.departure-headline')).to_have_text(hot[0]['title'])
        expect(page.locator('.departure-headline')).to_have_text(hot[1]['title'], timeout=9000)
        first = page.locator('[data-route=정치] [data-station]').first
        first_id = first.get_attribute('data-station')
        first.click()
        expect(page.locator('[data-travel=moving] .route-train')).to_be_visible()
        card = page.locator('dialog#stationCard:modal')
        expect(card).to_have_attribute('data-id', first_id)
        expect(page.locator('.metro-mapbox[inert]')).to_have_count(1)
        expect(page.locator('#stationTitle')).to_have_css('background-image', 'none')
        page.mouse.click(100, 300)
        expect(card).to_have_attribute('data-id', first_id)
        page.keyboard.press('Escape')
        expect(card).to_have_count(0)
        board.click()
        expect(card).to_have_attribute('data-id', str(hot[1]['id']))
        assert page.evaluate('window.departed === window.arrived')
        title = page.locator('#stationTitle').inner_text()
        assert len(title) <= 23 and hot[1]['title'].startswith(title.removesuffix('…'))
        expect(card.locator('.metro-card-line b')).to_have_text(hot[1]['category'])
        page.keyboard.press('Escape')
        page.set_viewport_size({'width': 390, 'height': 844})
        expect(page.locator('#briefBtn,#switchMap,.later')).to_have_count(0)
        for label, count in [('출근길 베스트',6), ('퇴근길 베스트',6), ('지금 이 순간',3)]:
            page.select_option('.mode-select select',label=label)
            expect(page.locator('option:checked')).to_have_text(label)
            expect(page.locator('[data-route=hot] .route-stop')).to_have_count(5)
            for cat in ('정치','경제','사회','문화'):
                expect(page.locator(f'[data-route={cat}] .route-stop')).to_have_count(count)
        page.fill('input[type=search]', 'unmatched-987654321')
        expect(page.locator('.map-empty')).to_be_visible()
        page.fill('input[type=search]', '')
        expect(page.locator('.route-stop')).to_have_count(17)
        assert not errors, errors
        browser.close()
        print('PASS metro loading, train, modal, global hot, modes, search')


if __name__ == '__main__':
    run()
