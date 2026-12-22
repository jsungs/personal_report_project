"""Run with the backend Python environment. Fixtures exist only on this MariaDB connection."""
from contextlib import contextmanager
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import news
from db import get_conn


@contextmanager
def temporary_articles():
    with connection.cursor() as cursor:
        class FixtureCursor:
            def execute(self, sql, params):
                assert ' FROM articles WHERE ' in sql
                cursor.execute(sql.replace(' FROM articles WHERE ', ' FROM fixture_articles WHERE '), params)

            fetchone = cursor.fetchone
            fetchall = cursor.fetchall

        yield FixtureCursor()


app = FastAPI()
news.register_news(app, None, lambda request: {'is_admin': True})
with get_conn() as connection, patch.object(news, 'transaction', temporary_articles):
    with connection.cursor() as cur:
        cur.execute("""CREATE TEMPORARY TABLE fixture_articles (
            id INT PRIMARY KEY, title VARCHAR(300), category VARCHAR(20), source VARCHAR(100),
            views INT DEFAULT 0, published_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            is_demo INT DEFAULT 0)""")
        cur.executemany('INSERT INTO fixture_articles(id,title,category,source) VALUES (%s,%s,%s,%s)',
                        [(i, f'뉴스 {i}', news.CATEGORIES[i % 4], 'mk') for i in range(1, 1054)])
    with TestClient(app) as client:
        def get(**params):
            response = client.get('/api/admin/articles', params=params)
            assert response.status_code == 200, response.text
            return response.json()

        first = get()
        assert first['total'] == 1053 and first['pages'] == 36 and len(first['items']) == 30
        assert [a['id'] for p in range(1,37) for a in get(page=p)['items']] == list(range(1053,0,-1))
        assert get(page=99)['page'] == 36 and len(get(page=36)['items']) == 3
        for category in news.CATEGORIES:
            data = get(category=category, page=2)
            assert len(data['items']) == 30 and all(a['category']==category for a in data['items'])
        assert get(category=news.CATEGORIES[2], q='뉴스 2')['items'][-1]['id'] == 2
        assert get(q='missing')['total'] == 0
        assert client.get('/api/admin/articles?page=0').status_code == 422
        assert client.get('/api/admin/articles?category=bad').status_code == 400
        print('PASS MariaDB pagination across 1053 articles, filters, search and page bounds')
