"""End-to-end recommendation checks using a disposable local member."""
import secrets
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8081'


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        api = page.request
        page.goto(BASE + '/news/metro.html')
        page.wait_for_selector('.route-stop')
        assert page.locator('#metroHome').is_visible()
        assert page.locator('.line-badge').count()==5
        for label in page.locator('.line-badge').all():
            rect = label.bounding_box()
            assert 0 <= rect['x'] and rect['x'] + rect['width'] <= 390
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        hot = page.locator('[data-route=hot] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)')
        page.goto(BASE + '/news/index.html')
        page.wait_for_selector('.feed-tile')
        credentials = dict(username='rank_' + secrets.token_hex(5), password=secrets.token_hex(12))
        assert api.post(BASE + '/api/signup', data=credentials).ok
        page.click('#menuLogin')
        page.fill('#authDialog input[name=username]', credentials['username'])
        page.fill('#authDialog input[name=password]', credentials['password'])
        page.click('#authDialog form button')
        try:
            page.locator('#welcomeTags button').first.click()
            page.click('#applyTags')
            page.wait_for_selector('#metroDialog[open]')
            frame = page.frame_locator('#metroFrame')
            frame.locator('.route-canvas [data-station]').first.wait_for()
            assert frame.locator('[data-route=hot] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)') == hot
            page.click('#metroClose')
            rows = api.get(BASE + '/api/news').json()
            seed = next(a for a in rows if a['tags'] and a['id'] not in hot)
            tag = seed['tags'][0]
            assert api.put(BASE + '/api/me/tags', data={'tags':[tag]}).ok
            assert api.post(BASE + '/api/me/category', data={'category':seed['category']}).ok
            assert api.put(BASE + '/api/me/scraps/' + str(seed['id'])).ok
            page.reload()
            page.wait_for_selector('.recommend-reason')
            assert page.locator('.suggest-btn').evaluate_all('els=>els.map(e=>+e.dataset.id)') == hot[:4]
            assert any(a['score']>0 for a in api.get(BASE+'/api/news/personalized').json())
            link = page.locator('.feed-link').first
            link.scroll_into_view_if_needed()
            aid = int(link.get_attribute('data-id'))
            page.wait_for_function("async()=> (await (await fetch('/api/me/recommendation-stats')).json()).impressions>0")
            link.click()
            page.wait_for_selector('.detail-title')
            trip = page.evaluate('JSON.parse(sessionStorage["mews.trip."+new URLSearchParams(location.search).get("trip")])')
            assert trip['fromFeed'] and trip['ids'][trip['index']]==aid
            assert page.locator('#tripNav > *').all_text_contents() == ['← 이전역', '뉴스 노선도', '다음역 →']
            assert page.locator('#tripNav > :first-child').get_attribute('aria-disabled') == 'true'
            page.wait_for_function("""async () => {
                const stats = await (await fetch('/api/me/recommendation-stats')).json();
                return stats.clicks === 1 && stats.impressions >= stats.clicks;
            }""")
            before = api.get(BASE + '/api/news/personalized').json()
            assert any(a['id'] == aid and a['read'] for a in before)
            page.wait_for_timeout(1200)
            page.goto(BASE + '/news/index.html')
            page.wait_for_selector('.recommend-reason')
            after = api.get(BASE + '/api/news/personalized').json()
            assert any(a['score'] != b['score'] for a, b in zip(before, after))
            assert not any(a['id'] == aid for a in api.get(BASE + '/api/news/recommended').json())
            with page.expect_response('**/api/news/recommended?*'):
                page.locator('.story-btn').filter(has_text=seed['category']).click()
            page.wait_for_function("document.querySelectorAll('.feed-link').length > 0 && [...document.querySelectorAll('.feed-link')].every(a => a.innerText.includes(document.querySelector('.story-btn.active').lastChild.textContent))")
            page.locator('.feed-link').first.click()
            page.wait_for_selector('#tripMap')
            selected = int(page.locator('#detailBox').get_attribute('data-id'))
            trip = page.evaluate('JSON.parse(sessionStorage["mews.trip."+new URLSearchParams(location.search).get("trip")])')
            assert trip['key']==seed['category']
            page.click('#tripMap')
            frame.locator(f'[aria-current=step][data-station="{selected}"]').first.click()
            frame.locator('#stationCard').wait_for()
            assert int(frame.locator('#stationCard').get_attribute('data-id')) == selected
            visible=frame.locator('[data-route="'+seed['category']+'"] [data-station]').evaluate_all('els=>els.map(e=>+e.dataset.station)')
            assert selected in visible
            assert set(visible)<={a['id'] for a in rows if a['category']==seed['category']}
            page.click('#metroClose')
            page.click('#mobileMenu')
            page.click('#myPage')
            page.wait_for_function("document.querySelector('#modelStats')?.textContent.includes('클릭 2건')")
            assert not errors, errors
            print('PASS login map, mobile, standalone map, global hot, reading, personalized ranking, CTR')
        finally:
            assert api.delete(BASE + '/api/me', data={'current_password':credentials['password']}).ok
            browser.close()


if __name__ == '__main__':
    run()
