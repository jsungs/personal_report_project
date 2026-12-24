# Run only against an empty temporary MariaDB initialized with db/init.sql.
import os
from secrets import token_hex

if os.environ.get('DB_NAME') != 'personalization_test' or os.getenv('AUTO_CRAWL_ON_LOGIN') != '0':
    raise RuntimeError('Use the isolated test database with crawling disabled')

from fastapi.testclient import TestClient
from main import app
from db import query_one, execute
from news import sync_tags
from tagger import load_tags

password = token_hex(12)


def call(client, path, method='GET', body=None, status=200):
    response = client.request(method, '/api/' + path, json=body)
    assert response.status_code == status, (path, response.status_code, response.text[:200])
    return response.json()


def account(name, admin=False):
    client = TestClient(app)
    data = dict(username=name, password=password)
    call(client, 'signup', 'POST', data)
    if admin:
        execute('UPDATE users SET is_admin=1 WHERE username=%s', (name,))
    call(client, 'login', 'POST', data)
    return client


with TestClient(app) as guest:
    feed = 'news/recommended'
    call(guest, feed, status=401)
    admin = account('manager', True)
    a, b = account('first'), account('second')
    call(a, 'admin/tags', status=403)
    call(admin, 'me', 'DELETE', dict(current_password=password), 403)
    assert call(a, feed) == []
    x, y, z = call(a, 'tags')[:3]
    names = [y['name'], x['name']]
    assert call(a, 'me/tags', 'PUT', dict(tags=names)) == names
    call(a, 'me/tags', 'PUT', dict(tags=[x['name'], 'missing-test-tag']), 400)
    call(a, 'me/tags', 'PUT', dict(tags=[]), 400)
    assert call(a, 'me/tags') == names
    call(b, 'me/tags', 'PUT', dict(tags=[z['name']]))
    assert call(a, 'ads/me')['tag_name'] == names[0]
    assert call(b, 'ads/me')['tag_name'] == z['name']
    for i in range(14):
        article = execute('INSERT INTO articles (source,title,url,body,body_length,published_at) '
                          'VALUES (%s,%s,%s,%s,1,NOW())', ('test', f'item-{i}', f'https://example.org/{i}', 'x'))
        for tag in ([x,y] if i == 0 else [z] if i == 1 else [x]):
            execute('INSERT INTO article_tags (article_id,tag_id) VALUES (%s,%s)', (article, tag['id']))
    rows = call(a, feed)
    assert len(rows) == 9 and rows[0]['title'] == 'item-0'
    assert len(call(a, feed+'?board=true')) == 13
    sparse = call(b, feed)
    assert len(sparse) == 9 and sparse[0]['title'] == 'item-1'
    assert all(not a['personal'] for a in sparse[1:])
    assert call(a, feed+'?q=item-13&sort=date')[0]['title'] == 'item-13'
    assert not call(a, feed+'?category=other')
    tag = dict(name='custom', words='one, two')
    tid = call(admin, 'admin/tags', 'POST', tag)['id']
    call(admin, 'admin/tags', 'POST', tag, 409)
    call(admin, 'admin/tags/'+str(z['id']), 'PUT', dict(name='renamed',words='three',is_active=False))
    sync_tags()
    assert any(t['id']==tid and t['word_list']==['one','two'] for t in load_tags())
    assert not any(a['personal'] for a in call(b, feed)) and not call(b, 'me/tags')
    assert any(t['name']=='renamed' and not t['is_active'] for t in call(admin, 'admin/tags'))
    uid = call(a, 'me')['id']
    new = token_hex(12)
    call(a, 'me', 'PUT', dict(username='changed', current_password='wrong'), 403)
    call(a, 'me', 'PUT', dict(username='changed', current_password=password, new_password=new))
    call(a, 'logout', 'POST')
    call(a, 'login', 'POST', dict(username='changed', password=password), 401)
    call(a, 'login', 'POST', dict(username='changed', password=new))
    assert call(a, 'me/tags') == names
    call(a, 'me/scraps/'+str(article), 'PUT')
    assert call(a, 'me/scraps/articles')[0]['id'] == article
    assert not call(b, 'me/scraps/articles')
    call(a, 'me', 'DELETE', dict(current_password=new))
    call(a, 'me/tags', status=401)
    for table in ('user_tags', 'user_scraps'):
        assert not query_one(f'SELECT * FROM {table} WHERE user_id=%s', (uid,))
    print('PASS: recommendations, ads, rollback, tag management, profile, withdrawal')
