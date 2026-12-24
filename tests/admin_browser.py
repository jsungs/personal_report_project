"""Admin UI test with synthetic API responses. Run with python tests/admin_browser.py."""
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

base = 'http://localhost:8081'
categories = ['정치', '사회', '경제', '문화']
me = dict(id=1, username='관리자', is_admin=True)
articles = [dict(id=i, title='오늘의 주요 뉴스 ' + str(i), source='경제신문',
                 category=categories[i % 4], views=i, publishedAt='2026-12-22T12:00:00')
            for i in range(1053, 0, -1)]


def mock(route):
    parsed = urlparse(route.request.url)
    path = parsed.path
    if path == '/api/admin/articles':
        params = parse_qs(parsed.query)
        category = params.get('category', [''])[0]
        q = params.get('q', [''])[0]
        rows = [a for a in articles if (not category or a['category'] == category) and q in a['title']]
        pages = max(1, (len(rows) + 29) // 30)
        current = min(pages, int(params['page'][0]))
        route.fulfill(json=dict(page=current, pages=pages, total=len(rows), items=rows[(current-1)*30:current*30]))
    else:
        route.fulfill(json={'/api/me':me,
                            '/api/admin/tag-trends':dict(dates=[],totals=[],series=[],rising=[],comparable=False),
                            '/api/admin/tag-interest':dict(members=0,items=[]), '/api/admin/users':[me], '/api/admin/stats':dict(articles=len(articles)),
                            '/api/crawl/status':dict(running=False)}.get(path, []))


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page(viewport={'width':1280, 'height':900}, reduced_motion='reduce')
    page.set_default_timeout(6000)
    page.clock.install()
    page.route('**/api/**', mock)
    page.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
    page.goto(base + '/?page=admin')
    page.wait_for_selector('.article-table tbody tr')
    rows = page.locator('.article-table tbody tr')
    assert rows.count() == 30
    page.locator('a[href="#articles"]').click()
    page.get_by_role('button', name='다음', exact=True).click()
    page.wait_for_selector('.admin-pages [aria-current=page]:text-is("2")')
    assert rows.first.locator('.article-number').inner_text() == '1023'
    page.get_by_role('button', name='마지막 페이지').click()
    page.wait_for_selector('.admin-pages [aria-current=page]:text-is("36")')
    assert rows.count() == 3
    for category in categories:
        page.get_by_role('button', name=category, exact=True).click()
        page.wait_for_selector('.admin-pages [aria-current=page]:text-is("1")')
        assert rows.count() == 30 and set(page.locator('.admin-category').all_text_contents()) == {category}
    page.fill('.admin-search', '뉴스 3')
    expected = sum(a['category']=='문화' and '뉴스 3' in a['title'] for a in articles)
    page.wait_for_selector('.article-count span:text-is("' + str(expected) + '건")')
    articles.insert(0, dict(articles[0],id=1054,title='뉴스 3000',category='문화'))
    page.clock.fast_forward(31000)
    page.wait_for_selector('.col-title a:text-is("뉴스 3000")')
    page.fill('.admin-search', '없는 검색어')
    page.get_by_text('표시할 기사가 없습니다.').wait_for()
    page.fill('.admin-search', '')
    page.get_by_role('button', name='전체', exact=True).click()
    page.wait_for_selector('.article-table tbody tr')
    for width in (1280, 900, 768, 390, 320):
        page.set_viewport_size({'width':width,'height':900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        assert page.locator('.article-rows').evaluate("e => e.scrollWidth <= e.clientWidth"), width
    print('PASS admin category filters, pagination, search, automatic refresh, mobile layout')
    browser.close()
