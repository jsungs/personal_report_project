"""Verify exact, related and unrelated article tags without relying on live rankings."""
from playwright.sync_api import sync_playwright, expect


def article(number, category, tag):
    return dict(id=number, category=category, tags=[tag], title=f'테스트 기사 {number}',
                summary='', source='테스트', views=number, publishedAt='2026-12-22 10:00:00')


def run():
    rows = [article(1, '정치', '의료·보건'), article(2, '경제', '의료·보건'),
            article(3, '사회', '생활·건강'), article(4, '문화', '공연·전시')]
    hot = [article(5, '사회', '의료·보건'), article(6, '문화', '무역·통상')]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(reduced_motion='reduce', viewport=dict(width=390, height=844))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/api/news', lambda route: route.fulfill(json=rows))
        page.route('**/api/news/hot', lambda route: route.fulfill(json=hot))
        page.goto('http://localhost:8081/news/metro.html')
        card = page.locator('#stationCard')
        choices = card.locator('.transfer-options button')
        for mode in ('출근','퇴근'):
            page.locator('.metro-modes button').nth(['출근','퇴근'].index(mode)).click()
            link = page.locator('.transfer-dash').first
            link.wait_for(state='attached')
            assert link.evaluate('path=>path.getTotalLength()>0 && getComputedStyle(path).stroke!=="none"')
            page.locator('[data-station="1"]').click()
            expect(choices).to_have_count(3)
            expect(choices.filter(has_text='사회선 1번')).to_contain_text('의료·보건 ↔ 생활·건강')
            choices.filter(has_text='경제선 1번').click()
            expect(card).to_have_attribute('data-id','2')
            choices.filter(has_text='핫이슈선 1번').click()
            expect(card).to_have_attribute('data-id','5')
            page.keyboard.press('Escape')
            page.locator('[data-station="4"]').click()
            expect(card).to_have_attribute('data-id','4')
            expect(choices).to_have_count(0)
            page.keyboard.press('Escape')
        assert not errors, errors
        browser.close()
        print('PASS cross-category transfers, related tags, hot transfer and unrelated articles')


if __name__ == '__main__':
    run()
