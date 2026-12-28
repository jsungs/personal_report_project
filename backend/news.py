# 메인 화면(공통 태그 맞춤 뉴스)에서 사용하는 DB와 API
from fastapi import HTTPException, Query, Request
from pydantic import BaseModel, Field
from datetime import datetime
from recommend import MODEL, rank, recommended_items, tag_interest, weights_for

from activity import Scope, cohort, open_article, popular, record_progress, hot_at
import time
from uuid import UUID, uuid4
from typing import Literal
from db import transaction, query_all, query_one, execute
from auth import hash_password
from tags_data import TAGS
from llm import brief_summary
from article_text import article_text
from tagger import tag_untagged_articles
from trends import sample_history, sample_rows, tag_trends, window_start

CATEGORIES = ['정치', '사회', '경제', '문화']
MAX_USER_TAGS = 5
NEWS_LIMIT = 1000   # 목록에 한 번에 보낼 최신 기사 수
SOURCE_NAMES = {'donga': '동아일보', 'mk': '매일경제'}   # 예전 수집기가 영어로 저장한 언론사 이름


def prepare_db():
    """기존 DB 볼륨을 지우지 않고 필요한 컬럼과 테이블만 추가"""
    execute('ALTER TABLE users MODIFY password VARCHAR(255) NOT NULL')
    execute("ALTER TABLE articles ADD COLUMN IF NOT EXISTS category VARCHAR(20) NOT NULL DEFAULT '경제'")
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS views INT NOT NULL DEFAULT 0')
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS is_demo TINYINT(1) NOT NULL DEFAULT 0')
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS description TEXT NULL')
    execute('ALTER TABLE articles MODIFY source VARCHAR(100) NOT NULL')
    # 구버전의 articles.tag_code는 tags.code를 참조할 수 있어 기존 스키마는 보존한다.
    execute('CREATE TABLE IF NOT EXISTS user_scraps (user_id INT NOT NULL, article_id INT NOT NULL, PRIMARY KEY(user_id, article_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE)')

    execute('ALTER TABLE user_scraps ADD COLUMN IF NOT EXISTS saved_at DATETIME(6) DEFAULT NULL')
    execute('''CREATE TABLE IF NOT EXISTS user_reads (
        user_id INT NOT NULL, article_id INT NOT NULL, read_at DATETIME(6) NOT NULL,
        PRIMARY KEY (user_id, article_id), INDEX (user_id, read_at),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
    )''')

    execute('ALTER TABLE user_reads ADD COLUMN IF NOT EXISTS read_count INT NOT NULL DEFAULT 1')
    execute('ALTER TABLE user_reads ADD COLUMN IF NOT EXISTS seconds_read INT NOT NULL DEFAULT 0')
    execute('''CREATE TABLE IF NOT EXISTS user_categories (
        user_id INT NOT NULL,
        category VARCHAR(20) NOT NULL,
        strength DOUBLE NOT NULL DEFAULT 1,
        selected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, category),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )''')
    execute('''CREATE TABLE IF NOT EXISTS recommendation_events (
        user_id INT NOT NULL,
        article_id INT NOT NULL,
        page_id CHAR(36) NOT NULL,
        model VARCHAR(40) NOT NULL,
        position INT NOT NULL,
        clicked TINYINT NOT NULL DEFAULT 0,
        shown_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, page_id, article_id),
        INDEX (user_id, shown_at),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
    )''')

    # 공통 태그
    execute('''CREATE TABLE IF NOT EXISTS news_tags (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(40) NOT NULL UNIQUE,
        name VARCHAR(50) NOT NULL,
        description VARCHAR(200) NULL,
        words TEXT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1)''')
    execute('''CREATE TABLE IF NOT EXISTS article_tags (
        article_id INT NOT NULL,
        tag_id INT NOT NULL,
        source VARCHAR(10) NOT NULL DEFAULT 'word',
        score FLOAT NOT NULL DEFAULT 0,
        PRIMARY KEY (article_id, tag_id),
        INDEX idx_article_tags_tag (tag_id),
        FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE)''')
    execute('''CREATE TABLE IF NOT EXISTS user_tags (
        user_id INT NOT NULL,
        tag_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, tag_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE)''')
    execute('ALTER TABLE user_tags ADD COLUMN IF NOT EXISTS selection_order INT NOT NULL DEFAULT 0')
    execute('ALTER TABLE news_tags ADD COLUMN IF NOT EXISTS customized TINYINT(1) NOT NULL DEFAULT 0')
    execute('CREATE INDEX IF NOT EXISTS idx_recommendation_time ON recommendation_events (user_id,article_id,shown_at)')
    execute('CREATE INDEX IF NOT EXISTS idx_news_recent ON articles (is_demo,published_at,id)')
    sync_tags()

    for user in query_all('SELECT id, password FROM users'):
        if not user['password'].startswith('pbkdf2_sha256$'):
            execute('UPDATE users SET password=%s WHERE id=%s', (hash_password(user['password']), user['id']))
    # 샘플 기사만 제거. 연결된 스크랩은 외래키 ON DELETE CASCADE로 삭제됩니다.
    execute('DELETE FROM articles WHERE is_demo=1')
    tag_untagged_articles()


def sync_tags():
    """tags_data.py의 태그 목록을 DB에 반영 (목록에서 뺀 태그는 숨김 처리)"""
    codes = []
    for order, (code, name, description, words) in enumerate(TAGS, 1):
        codes.append(code)
        execute(
            'INSERT INTO news_tags (code, name, description, words, sort_order, is_active) VALUES (%s,%s,%s,%s,%s,1) '
            'ON DUPLICATE KEY UPDATE name=IF(customized,name,VALUES(name)), description=IF(customized,description,VALUES(description)), words=IF(customized,words,VALUES(words)), '
            'sort_order=IF(customized,sort_order,VALUES(sort_order)), is_active=IF(customized,is_active,1)',
            (code, name, description, ','.join(words), order),
        )
    marks = ','.join(['%s'] * len(codes))
    execute(f'UPDATE news_tags SET is_active=0 WHERE customized=0 AND code NOT IN ({marks})', tuple(codes))


def article_info(a):
    """기존에 수집된 기사도 동일하게 특수문자를 정리한다."""
    return {
        'id': a['id'],
        'title': article_text(a['title']),
        'summary': article_text(a['description'] or a['preview']),
        'category': a['category'],
        'source': SOURCE_NAMES.get(a['source'], a['source']),
        'publishedAt': str(a['published_at']),
        'views': a['views'],
        'minutes': max(1, (a['body_length']+499)//500),
        'bodyState': a.get('body_state','full'),
        'tags': a['tags'].split('|') if a['tags'] else [],
        'url': a['url'],
        'isDemo': bool(a['is_demo']),
    }


SELECT_ARTICLES = '''
    SELECT a.id, a.title, a.description, LEFT(a.body, 160) AS preview, a.category, a.source,
           a.published_at, a.views, a.url, a.is_demo, a.body_length,
           CASE WHEN TRIM(a.body)='' OR TRIM(a.body)=TRIM(a.title) THEN 'missing'
                WHEN a.body=a.description THEN 'excerpt' ELSE 'full' END body_state,
           GROUP_CONCAT(nt.name ORDER BY nt.sort_order SEPARATOR '|') AS tags
    FROM articles a
    LEFT JOIN article_tags at ON at.article_id = a.id
    LEFT JOIN news_tags nt ON nt.id = at.tag_id AND nt.is_active = 1
'''


class TagsData(BaseModel):
    tags: list[str]


class TagEdit(BaseModel):
    name: str
    description: str = ''
    words: str
    is_active: bool = True


class CategoryData(BaseModel):
    category: str


class Reading(BaseModel):
    seconds: int = Field(ge=1, le=3600)
    completion: int = Field(default=0, ge=0, le=100)
    event: int | None = None


class Impression(BaseModel):
    id: int
    position: int = Field(ge=1, le=NEWS_LIMIT)
    clicked: bool = False


class Impressions(BaseModel):
    page: UUID
    items: list[Impression] = Field(min_length=1, max_length=20)


def get_user_tags(user_id):
    rows = query_all(
        'SELECT nt.name FROM user_tags ut JOIN news_tags nt ON nt.id = ut.tag_id '
        'WHERE ut.user_id = %s AND nt.is_active = 1 ORDER BY ut.selection_order, ut.created_at, nt.sort_order',
        (user_id,),
    )
    return [r['name'] for r in rows]


def register_news(app, get_login_user, get_admin_user):
    def recent_articles():
        return query_all(SELECT_ARTICLES + '''
            JOIN (SELECT id FROM articles WHERE is_demo=0
                  AND TRIM(body)<>'' AND TRIM(body)<>TRIM(title) AND NOT (body <=> description)
                  ORDER BY published_at DESC,id DESC LIMIT %s) recent ON recent.id=a.id
            GROUP BY a.id ORDER BY a.published_at DESC, a.id DESC''', (NEWS_LIMIT,))

    @app.get('/api/news')
    def news_list():
        rows = recent_articles()
        return decorate(rows)

    def decorate(rows):
        scores = hot_at(int(time.time()//60))
        return [dict(article_info(a),heat=scores.get(a['id'],(0,0))[1]) for a in rows]

    def personalized(uid):
        rows = recent_articles()
        items = [dict(item, published=a['published_at']) for item,a in zip(decorate(rows),rows)]
        history = query_all('''
            SELECT h.article_id, a.category, COALESCE(r.read_count,0) AS `reads`,
                   COALESCE(r.completion,0) completion, COALESCE(r.seconds_read,0) AS seconds, s.article_id IS NOT NULL AS saved,
                   GREATEST(0,COALESCE(TIMESTAMPDIFF(HOUR,r.read_at,NOW()),0))/24e0 AS read_days,
                   GREATEST(0,COALESCE(TIMESTAMPDIFF(HOUR,s.saved_at,NOW()),0))/24e0 AS save_days,
                   (SELECT GROUP_CONCAT(n.name SEPARATOR '|') FROM article_tags t
                    JOIN news_tags n ON n.id=t.tag_id AND n.is_active=1
                    WHERE t.article_id=a.id) AS tags
            FROM (SELECT article_id FROM user_reads WHERE user_id=%s AND MICROSECOND(read_at)<>777777
                  UNION SELECT article_id FROM user_scraps WHERE user_id=%s) h
            JOIN articles a ON a.id=h.article_id AND a.is_demo=0
            LEFT JOIN user_reads r ON r.user_id=%s AND r.article_id=h.article_id AND MICROSECOND(r.read_at)<>777777
            LEFT JOIN user_scraps s ON s.user_id=%s AND s.article_id=h.article_id
            ORDER BY GREATEST(COALESCE(r.read_at,0),COALESCE(s.saved_at,0)) DESC LIMIT 120
        ''', (uid, uid, uid, uid))
        choices = query_all('''SELECT category, strength * POW(0.5,TIMESTAMPDIFF(HOUR,selected_at,NOW())/168)
                               AS strength FROM user_categories WHERE user_id=%s''', (uid,))
        hidden = {r['article_id'] for r in query_all('SELECT article_id FROM article_feedback WHERE user_id=%s',(uid,))}
        rank(items, get_user_tags(uid), [h for h in history if h['article_id'] not in hidden], choices, datetime.now(), hidden)
        return items

    @app.get('/api/news/personalized')
    def personal_feed(request: Request):
        return personalized(get_login_user(request)['id'])

    @app.get('/api/news/recommended')
    def recommended(request: Request, category: str = '', q: str = '',
                    sort: Literal['match', 'date', 'views'] = 'match', board: bool = False):
        uid = get_login_user(request)['id']
        items = personalized(uid)
        if category:
            tags = set(get_user_tags(uid))
            items = [a for a in items if tags.intersection(a['tags'])]
        term = q.strip().casefold()
        rows = recommended_items([a for a in items if (not category or a['category'] == category)
                                  and term in (a['title'] + ' ' + a['summary']).casefold()], NEWS_LIMIT)
        if sort != 'match':
            rows.sort(key=lambda a: (a['views'] if sort == 'views' else 0, a['publishedAt'], a['id']), reverse=True)
        return rows if board else rows[:9]

    @app.post('/api/me/category')
    def select_category(data: CategoryData, request: Request):
        uid = get_login_user(request)['id']
        if data.category not in CATEGORIES:
            raise HTTPException(400, '분야를 확인하세요.')
        execute('''INSERT INTO user_categories (user_id,category) VALUES (%s,%s)
                   ON DUPLICATE KEY UPDATE strength=LEAST(3,1+strength*POW(0.5,TIMESTAMPDIFF(HOUR,selected_at,NOW())/168)),
                   selected_at=NOW()''', (uid, data.category))
        return {'ok': True}

    @app.post('/api/me/reading/{article_id}')
    def reading(article_id: int, data: Reading, request: Request):
        return record_progress(request, article_id, data)

    @app.post('/api/me/impressions')
    def impressions(data: Impressions, request: Request):
        uid = get_login_user(request)['id']
        with transaction() as cur:
            for item in data.items:
                cur.execute('''INSERT INTO recommendation_events
                               (user_id,article_id,page_id,model,position,clicked)
                               SELECT %s,id,%s,%s,%s,%s FROM articles WHERE id=%s AND is_demo=0
                               ON DUPLICATE KEY UPDATE clicked=GREATEST(clicked,VALUES(clicked))''',
                            (uid, str(data.page), MODEL, item.position, item.clicked, item.id))
        return {'ok': True}

    @app.get('/api/me/reading-distribution')
    def reading_distribution(request: Request, days: int = Query(0,ge=0,le=30)):
        uid = get_login_user(request)['id']
        counts = query_all('''SELECT a.category, SUM(r.read_count) AS hits
                              FROM user_reads r JOIN articles a ON a.id=r.article_id
                              WHERE r.user_id=%s AND a.is_demo=0 AND MICROSECOND(r.read_at)<>777777
                              GROUP BY a.category''', (uid,))
        if days:
            counts = query_all('''SELECT a.category,COUNT(*) hits FROM reading_events e JOIN articles a
                 ON e.article_id=a.id WHERE e.user_id=%s AND e.opened>=CURDATE()-INTERVAL %s DAY
                 GROUP BY a.category''',(uid,days-1))
        totals = {row['category']: int(row['hits']) for row in counts}
        return {category: totals.get(category, 0) for category in CATEGORIES}

    @app.get('/api/me/recommendation-stats')
    def stats(request: Request):
        uid = get_login_user(request)['id']
        totals = query_one('''SELECT COUNT(*) AS impressions, COALESCE(SUM(clicked),0) AS clicks
                              FROM recommendation_events WHERE user_id=%s AND model=%s
                              AND shown_at >= NOW() - INTERVAL 30 DAY''', (uid, MODEL))
        return dict(totals, model=MODEL, weights=weights_for(get_user_tags(uid)))

    @app.get('/api/news/hot')
    def hot_news():
        return popular(SELECT_ARTICLES, article_info)

    @app.get('/api/admin/tags')
    def admin_tags(request: Request):
        get_admin_user(request)
        return query_all('SELECT id,name,description,words,is_active FROM news_tags ORDER BY sort_order,id')

    def store_tag(data, tag_id=None):
        name = data.name.strip()
        words = ','.join(dict.fromkeys(w.strip() for w in data.words.split(',') if w.strip()))
        if not name or '|' in name or len(name)>50 or len(data.description)>200 or not words or len(words)>5000:
            raise HTTPException(400, '태그명(1~50자, | 제외), 설명(200자 이하), 키워드(1~5000자)를 확인하세요.')
        with transaction() as cur:
            cur.execute('SELECT id FROM news_tags WHERE name=%s FOR UPDATE', (name,))
            if any(row['id'] != tag_id for row in cur.fetchall()):
                raise HTTPException(409, '이미 등록된 태그입니다.')
            values = (name, data.description.strip(), words, data.is_active)
            if tag_id is None:
                cur.execute('INSERT INTO news_tags (name,description,words,is_active,code,customized,sort_order) '
                            'VALUES (%s,%s,%s,%s,%s,1,10000)', values + (uuid4().hex,))
                tag_id = cur.lastrowid
            else:
                cur.execute('SELECT id FROM news_tags WHERE id=%s FOR UPDATE', (tag_id,))
                if not cur.fetchone():
                    raise HTTPException(404, '태그가 없습니다.')
                cur.execute('UPDATE news_tags SET name=%s,description=%s,words=%s,is_active=%s,customized=1 WHERE id=%s',
                            values + (tag_id,))
        return {'id': tag_id}

    @app.post('/api/admin/tags')
    def create_tag(data: TagEdit, request: Request):
        get_admin_user(request)
        return store_tag(data)

    @app.put('/api/admin/tags/{tag_id}')
    def update_tag(tag_id: int, data: TagEdit, request: Request):
        get_admin_user(request)
        return store_tag(data, tag_id)

    @app.get('/api/commute-news')
    def commute_news():
        return hot_news()[:4]

    @app.get('/api/news/search')
    def search(request: Request, q: str = Query(min_length=1,max_length=100),
               category: str = '', sort: str = 'date', page: int = Query(1,ge=1)):
        term = q.strip()
        where = ''' WHERE a.is_demo=0 AND TRIM(a.body)<>'' AND TRIM(a.body)<>TRIM(a.title) AND (INSTR(a.title,%s) OR INSTR(a.source,%s)
          OR INSTR(a.description,%s) OR INSTR(a.body,%s) OR EXISTS
          (SELECT 1 FROM article_tags t JOIN news_tags n ON n.id=t.tag_id
           WHERE t.article_id=a.id AND n.is_active=1 AND INSTR(n.name,%s)))'''
        args = (term,)*5
        if not term:
            raise HTTPException(400,'검색어를 입력하세요.')
        if category:
            where += ' AND a.category=%s'
            args += (category,)
        total = query_one('SELECT COUNT(*) n FROM articles a'+where,args)['n']
        current = min(page,max(1,(total+8)//9))
        order = {'views':'a.views DESC,','match':'(INSTR(a.title,%s)>0) DESC,'}.get(sort,'')
        if sort=='match':
            args += (term,)
        ids = [r['id'] for r in query_all('SELECT a.id FROM articles a'+where+
            ' ORDER BY '+order+'a.published_at DESC,a.id DESC LIMIT 9 OFFSET %s',args+((current-1)*9,))]
        items = []
        if ids:
            marks = ','.join(['%s']*len(ids))
            results = query_all(SELECT_ARTICLES+f' WHERE a.id IN ({marks}) GROUP BY a.id',tuple(ids))
            items = [article_info(r) for r in sorted(results,key=lambda r:ids.index(r['id']))]
        return dict(page=current,total=total,items=items)

    @app.get('/api/news/previews')
    def news_previews(ids: str, request: Request):
        """지하철 노선 브리핑용: 기사 본문 전체와 읽는 시간(분). 조회수는 올리지 않음
        ids는 '3,5,9'처럼 쉼표로 이은 기사 번호 (최대 8개)"""
        get_login_user(request)
        id_list = [int(x) for x in ids.split(',') if x.strip().isdigit()][:8]
        if not id_list:
            return []
        marks = ','.join(['%s'] * len(id_list))
        rows = query_all(
            'SELECT id, COALESCE(NULLIF(body, \'\'), description, \'\') AS body, '
            'COALESCE(body_length, CHAR_LENGTH(body), 0) AS length '
            f'FROM articles WHERE id IN ({marks})', tuple(id_list))
        # 한국어 기사는 1분에 약 500자 읽는다고 보고(올림), 1~10분 사이로 맞춤 (글자 수는 화면에 보내지 않음)
        return [{'id': r['id'], 'body': article_text(r['body']),
                 'minutes': min(10, max(1, -(-r['length'] // 500)))} for r in rows]

    @app.get('/api/news/{article_id}')
    def news_detail(article_id: int, request: Request):
        a = query_one(SELECT_ARTICLES + 'WHERE a.id=%s AND a.is_demo=0 GROUP BY a.id', (article_id,))
        if not a:
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        extra = query_one('SELECT body, summary FROM articles WHERE id=%s', (article_id,))
        result = article_info(a)
        if result['bodyState']=='missing':
            return dict(result, content='', aiSummary=None, counted=False, event=None)
        result.update(open_article(request, article_id))
        result['content'] = article_text(extra['body'])
        result['aiSummary'] = brief_summary(extra['summary'], result['content'])
        return result

    # ---------- 공통 태그 ----------

    @app.get('/api/tags')
    def tag_list(request: Request):
        """사용자가 고를 수 있는 태그 목록"""
        get_login_user(request)
        return query_all('SELECT id, code, name, description FROM news_tags WHERE is_active=1 ORDER BY sort_order')

    @app.get('/api/me/tags')
    def my_tags(request: Request):
        user = get_login_user(request)
        return get_user_tags(user['id'])

    @app.put('/api/me/tags')
    def set_my_tags(data: TagsData, request: Request):
        """내 관심 태그 저장 (1~5개, 태그 목록에 있는 이름만)"""
        user = get_login_user(request)
        names = list(dict.fromkeys(n.strip() for n in data.tags if n.strip()))
        if not names:
            raise HTTPException(400, '관심 태그를 1개 이상 골라 주세요.')
        if len(names) > MAX_USER_TAGS:
            raise HTTPException(400, f'관심 태그는 최대 {MAX_USER_TAGS}개입니다.')
        with transaction() as cur:
            cur.execute('SELECT id FROM users WHERE id=%s FOR UPDATE', (user['id'],))
            if not cur.fetchone():
                raise HTTPException(401, '로그인이 필요합니다.')
            cur.execute('DELETE FROM user_tags WHERE user_id=%s', (user['id'],))
            for position, name in enumerate(names, 1):
                cur.execute('SELECT id,name FROM news_tags WHERE name=%s AND is_active=1 LOCK IN SHARE MODE', (name,))
                row = cur.fetchone()
                if not row or row['name'] != name:
                    raise HTTPException(400, f'없는 태그입니다: {name}')
                cur.execute('INSERT INTO user_tags (user_id,tag_id,selection_order) VALUES (%s,%s,%s)',
                            (user['id'], row['id'], position))
        return get_user_tags(user['id'])

    # ---------- 스크랩 ----------

    @app.get('/api/me/activity')
    def recent_activity(request: Request):
        uid = get_login_user(request)['id']
        fields = 'SELECT a.id, a.title, a.source, a.category FROM articles a '
        activity = {
            'reads': query_all(fields + 'JOIN user_reads r ON r.article_id=a.id '
                               'WHERE r.user_id=%s AND a.is_demo=0 '
                               'ORDER BY r.read_at DESC, a.id DESC LIMIT 3', (uid,)),
            'scraps': query_all(fields + 'JOIN user_scraps s ON s.article_id=a.id '
                                'WHERE s.user_id=%s AND a.is_demo=0 '
                                'ORDER BY s.saved_at DESC, a.published_at DESC, a.id DESC LIMIT 3', (uid,)),
        }
        for articles in activity.values():
            for row in articles:
                row['title'] = article_text(row['title'])
                row['source'] = SOURCE_NAMES.get(row['source'], row['source'])
        return activity

    @app.get('/api/me/scraps/articles')
    def saved_articles(request: Request):
        user = get_login_user(request)
        rows = query_all(SELECT_ARTICLES + ' JOIN user_scraps s ON s.article_id=a.id '
                         'WHERE s.user_id=%s AND a.is_demo=0 GROUP BY a.id '
                         'ORDER BY a.published_at DESC, a.id DESC', (user['id'],))
        return [article_info(row) for row in rows]

    @app.get('/api/me/scraps')
    def scraps(request: Request):
        user = get_login_user(request)
        return [a['article_id'] for a in query_all('SELECT article_id FROM user_scraps WHERE user_id=%s', (user['id'],))]

    @app.put('/api/me/scraps/{article_id}')
    def add_scrap(article_id: int, request: Request):
        user = get_login_user(request)
        if not query_one('SELECT id FROM articles WHERE id=%s AND is_demo=0', (article_id,)):
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        execute('INSERT IGNORE INTO user_scraps (user_id,article_id,saved_at) VALUES (%s,%s,NOW(6))', (user['id'], article_id))
        return {'ok': True}

    @app.delete('/api/me/scraps/{article_id}')
    def delete_scrap(article_id: int, request: Request):
        user = get_login_user(request)
        execute('DELETE FROM user_scraps WHERE user_id=%s AND article_id=%s', (user['id'], article_id))
        return {'ok': True}

    # ---------- 관리자 ----------

    @app.get('/api/admin/stats')
    def stats(request: Request):
        get_admin_user(request)
        return {
            'users': query_one('SELECT COUNT(*) AS n FROM users')['n'],
            'articles': query_one('SELECT COUNT(*) AS n FROM articles')['n'],
            'user_scraps': query_one('SELECT COUNT(*) AS n FROM user_scraps')['n'],
            'tag_users': query_one('SELECT COUNT(DISTINCT user_id) AS n FROM user_tags')['n'],
            'untagged': query_one('SELECT COUNT(*) AS n FROM articles a WHERE NOT EXISTS '
                                  '(SELECT 1 FROM article_tags t WHERE t.article_id=a.id)')['n'],
            'demo': query_one('SELECT COUNT(*) AS n FROM articles WHERE is_demo=1')['n'],
        }

    @app.get('/api/admin/tag-interest')
    def admin_tag_interest(request: Request, days: int = Query(30, ge=0, le=365), sample: bool = False, scope: Scope="real"):
        """회원 전체의 태그별 관심도. days=0이면 전체 기간, sample=true면 DB 대신 예시 데이터"""
        get_admin_user(request)

        def result(history, selected):
            members, rows = tag_interest(history)
            return {'days': days, 'sample': sample, 'members': members,
                    'items': [dict(row, selected=selected.get(row['tag'], 0)) for row in rows]}

        if sample:
            return result(*sample_history(days))
        history = query_all(f'''
            SELECT h.user_id, IF(r.article_id IS NULL,0,r.read_count) AS `reads`, COALESCE(r.completion,0) completion,
                   COALESCE(r.seconds_read,0) AS seconds, s.article_id IS NOT NULL AS saved,
                   GREATEST(0,COALESCE(TIMESTAMPDIFF(HOUR,r.read_at,NOW()),0))/24e0 AS read_days,
                   GREATEST(0,COALESCE(TIMESTAMPDIFF(HOUR,s.saved_at,NOW()),0))/24e0 AS save_days,
                   (SELECT GROUP_CONCAT(n.name SEPARATOR '|') FROM article_tags t
                    JOIN news_tags n ON n.id=t.tag_id AND n.is_active=1
                    WHERE t.article_id=a.id) AS tags
            FROM (SELECT user_id, article_id FROM user_reads
                  UNION SELECT user_id, article_id FROM user_scraps) h
            JOIN articles a ON a.id=h.article_id AND a.is_demo=0
            JOIN users u ON u.id=h.user_id AND {cohort(scope)}
            LEFT JOIN user_reads r ON r.user_id=h.user_id AND MICROSECOND(r.read_at)<>777777 AND r.article_id=h.article_id
                 AND (%s=0 OR r.read_at >= NOW() - INTERVAL %s DAY)
            LEFT JOIN user_scraps s ON s.user_id=h.user_id AND s.article_id=h.article_id
                 AND (%s=0 OR s.saved_at >= NOW() - INTERVAL %s DAY)
            WHERE r.article_id IS NOT NULL OR s.article_id IS NOT NULL
        ''', (days, days, days, days))
        selected = {row['name']: row['n'] for row in query_all(
            'SELECT nt.name, COUNT(*) AS n FROM user_tags ut JOIN news_tags nt ON nt.id=ut.tag_id '
            f"JOIN users u ON u.id=ut.user_id WHERE {cohort(scope)} AND nt.is_active=1 GROUP BY nt.id, nt.name")}
        return result(history, selected)

    @app.get('/api/admin/tag-trends')
    def admin_tag_trends(request: Request, sample: bool = False):
        """발행일 기준 태그별 기사 비율. 수집을 쉬었으면 마지막 기사 날짜까지 보여 준다.
        sample=true면 DB를 쓰지 않고 예시 데이터로 계산한다"""
        get_admin_user(request)
        if sample:
            today = datetime.now().date()
            return dict(tag_trends(sample_rows(today), today), sample=True)
        end = query_one('SELECT DATE(MAX(published_at)) AS d FROM articles '
                        'WHERE is_demo=0 AND published_at <= NOW()')['d'] or datetime.now().date()
        rows = query_all('''
            SELECT a.id, DATE(a.published_at) AS day, n.name AS tag
            FROM articles a
            LEFT JOIN (article_tags t JOIN news_tags n ON n.id=t.tag_id AND n.is_active=1) ON t.article_id=a.id
            WHERE a.is_demo=0 AND a.published_at >= %s AND a.published_at < %s + INTERVAL 1 DAY
              AND a.published_at <= NOW()
        ''', (window_start(end), end))
        return dict(tag_trends(rows, end), sample=False)

    @app.get('/api/admin/articles')
    def admin_articles(request: Request, page: int = Query(1, ge=1),
                       category: str = '', q: str = Query('', max_length=300)):
        get_admin_user(request)
        if category and category not in CATEGORIES:
            raise HTTPException(400, '카테고리를 확인하세요.')
        where = ' FROM articles WHERE is_demo=0'
        params = []
        if category:
            where += ' AND category=%s'
            params.append(category)
        if q.strip():
            where += ' AND LOCATE(%s, title)>0'
            params.append(q.strip())

        # 수집 중에도 개수와 목록은 같은 시점의 데이터를 사용한다.
        size = 30
        with transaction() as cur:
            cur.execute('SELECT COUNT(*) AS n' + where, tuple(params))
            total = cur.fetchone()['n']
            pages = max(1, (total + size - 1) // size)
            page = min(page, pages)
            cur.execute('SELECT id,title,category,source,views,published_at AS publishedAt' + where +
                        ' ORDER BY published_at DESC,id DESC LIMIT %s OFFSET %s',
                        (*params, size, (page - 1) * size))
            rows = cur.fetchall()
        for row in rows:
            row['title'] = article_text(row['title'])
            row['source'] = SOURCE_NAMES.get(row['source'], row['source'])
        return {'items': rows, 'page': page, 'pages': pages, 'total': total}

    @app.put('/api/admin/articles/{article_id}')
    def edit_article(article_id: int, data: CategoryData, request: Request):
        get_admin_user(request)
        if data.category not in CATEGORIES:
            raise HTTPException(400, '카테고리를 확인하세요.')
        if not query_one('SELECT id FROM articles WHERE id=%s AND is_demo=0', (article_id,)):
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        execute('UPDATE articles SET category=%s WHERE id=%s', (data.category, article_id))
        return {'ok': True}

    @app.delete('/api/admin/articles/{article_id}')
    def delete_article(article_id: int, request: Request):
        get_admin_user(request)
        execute('DELETE FROM articles WHERE id=%s', (article_id,))
        return {'ok': True}
