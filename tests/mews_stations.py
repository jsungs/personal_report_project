"""Check main-feed and map navigation against a local MEWS instance."""
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8081/news/'
LABELS = ['← 이전역', '뉴스 노선도', '다음역 →']


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        page.set_default_timeout(7000)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        frame = page.frame_locator('#metroFrame')
        for selector, line in [('.feed-link', 'feed'), ('.suggest-btn', 'hot'),
                               ('.news-table a[href^="detail"]', 'feed')]:
            page.goto(BASE + 'index.html')
            page.wait_for_selector('.feed-link')
            gradient = page.locator('#metroOpen').evaluate('el => getComputedStyle(el).backgroundImage')
            if 'news-table' in selector:
                page.click('#viewToggle')
            links = page.locator(selector)
            ids = links.evaluate_all("links => links.map(a => +new URL(a.href).searchParams.get('id'))")
            links.nth(1).click()
            page.wait_for_selector('#tripMap')
            assert page.locator('#tripNav > *').all_text_contents() == LABELS
            assert page.locator('#tripMap .route-symbol i').count() == 3
            assert page.locator('#tripNav').evaluate('el => getComputedStyle(el).backgroundImage') == gradient
            trip = page.evaluate('JSON.parse(sessionStorage["mews.trip."+new URLSearchParams(location.search).get("trip")])')
            assert trip['ids'][:3]==ids[:3]
            for width in (320, 390, 1280):
                page.set_viewport_size({'width':width,'height':844})
                assert page.locator('#tripNav').evaluate("""nav => nav.scrollWidth <= nav.clientWidth &&
                  new Set([...nav.children].map(e=>e.offsetTop)).size === 1""")
            page.click('#tripNav > :last-child')
            page.wait_for_selector('#tripMap')
            assert int(page.locator('#detailBox').get_attribute('data-id')) == ids[2]
            page.click('#tripNav > :first-child')
            page.wait_for_selector('#tripMap')
            assert int(page.locator('#detailBox').get_attribute('data-id')) == ids[1]
            neighbors=page.locator('.article-neighbors > a')
            assert neighbors.count()==2
            assert [int(a.split('id=')[1].split('&')[0]) for a in neighbors.evaluate_all('els=>els.map(e=>e.href)')]==[ids[0],ids[2]]
            assert neighbors.evaluate_all('els=>Math.abs(els[0].offsetWidth-els[1].offsetWidth)<=1')
            url=page.url
            page.click('#tripMap')
            frame.locator(f'[data-station="{ids[1]}"][aria-current=step]').first.wait_for()
            assert page.url.split('#')[0]==url
            page.click('#metroClose')
            page.wait_for_selector('#metroDialog',state='detached')
            assert page.url==url
        assert not errors, errors
        browser.close()
        print('PASS main feed, hot, board, previous/next, selected station and mobile navigation')


if __name__ == '__main__':
    run()
