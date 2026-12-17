# 메인 화면(공통 태그 맞춤 뉴스)에서 사용하는 DB와 API
from fastapi import HTTPException, Request
from pydantic import BaseModel

from uuid import uuid4
from typing import Literal
from db import transaction, query_all, query_one, execute
from auth import hash_password
from tags_data import TAGS
from tagger import tag_untagged_articles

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
    # 예전에 쓰다가 지금은 쓰지 않는 컬럼·테이블 정리
    execute('ALTER TABLE articles DROP COLUMN IF EXISTS tag_code, DROP COLUMN IF EXISTS keywords')
    execute('ALTER TABLE tags DROP COLUMN IF EXISTS category')
    execute('DROP TABLE IF EXISTS project_settings')
    execute('CREATE TABLE IF NOT EXISTS user_scraps (user_id INT NOT NULL, article_id INT NOT NULL, PRIMARY KEY(user_id, article_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE)')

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
    """화면에 보낼 기사 정보. tags는 맞춤 추천 계산에만 쓰고 화면에는 표시하지 않음"""
    return {
        'id': a['id'],
        'title': a['title'],
        'summary': a['description'] or a['preview'],
        'category': a['category'],
        'source': SOURCE_NAMES.get(a['source'], a['source']),
        'publishedAt': str(a['published_at']),
        'views': a['views'],
        'tags': a['tags'].split('|') if a['tags'] else [],
        'url': a['url'],
        'isDemo': bool(a['is_demo']),
    }


SELECT_ARTICLES = '''
    SELECT a.id, a.title, a.description, LEFT(a.body, 160) AS preview, a.category, a.source,
           a.published_at, a.views, a.url, a.is_demo,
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


def get_user_tags(user_id):
    rows = query_all(
        'SELECT nt.name FROM user_tags ut JOIN news_tags nt ON nt.id = ut.tag_id '
        'WHERE ut.user_id = %s AND nt.is_active = 1 ORDER BY ut.selection_order, ut.created_at, nt.sort_order',
        (user_id,),
    )
    return [r['name'] for r in rows]


def register_news(app, get_login_user, get_admin_user):
    @app.get('/api/news')
    def news_list(request: Request):
        get_login_user(request)
        rows = query_all(SELECT_ARTICLES + 'WHERE a.is_demo=0 GROUP BY a.id '
                         'ORDER BY a.published_at DESC, a.id DESC LIMIT %s', (NEWS_LIMIT,))
        return [article_info(a) for a in rows]

    @app.get('/api/news/recommended')
    def recommended(request: Request, category: str = '', q: str = '',
                    sort: Literal['match', 'date', 'views'] = 'match'):
        user = get_login_user(request)
        order = {'match': 'matches.hits DESC, ', 'views': 'a.views DESC, ', 'date': ''}[sort]
        sql = SELECT_ARTICLES + '''
            JOIN (
                SELECT t.article_id, COUNT(*) AS hits
                FROM user_tags u JOIN news_tags n ON n.id=u.tag_id AND n.is_active=1
                JOIN article_tags t ON t.tag_id=u.tag_id
                WHERE u.user_id=%s GROUP BY t.article_id
            ) matches ON matches.article_id=a.id
            WHERE a.is_demo=0
        '''
        params = [user['id']]
        if category:
            sql += ' AND a.category=%s'
            params.append(category)
        if q.strip():
            sql += " AND (LOCATE(%s,a.title)>0 OR LOCATE(%s,COALESCE(NULLIF(a.description,''),LEFT(a.body,160)))>0)"
            params.extend([q.strip(), q.strip()])
        sql += ' GROUP BY a.id, matches.hits ORDER BY ' + order + 'a.published_at DESC, a.id DESC LIMIT 10'
        return [article_info(row) for row in query_all(sql, tuple(params))]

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
    def commute_news(request: Request):
        """출퇴근 핫이슈: 최근 24시간 기사 중 본문이 짧아 금방 읽는 기사 5개
        (본문 200자 미만은 사진·알림 기사일 수 있어서 뺌. 글자 수는 화면에 보내지 않음)
        본문을 못 긁어와서 RSS 요약을 본문 대신 저장한 기사는 실제로 짧은 기사가 아니므로 뺌"""
        get_login_user(request)
        real_body = 'is_demo=0 AND body_length >= 200 AND (description IS NULL OR body <> description)'
        rows = query_all(
            'SELECT id, title, source, category FROM articles '
            f'WHERE {real_body} AND published_at >= NOW() - INTERVAL 1 DAY '
            'ORDER BY body_length ASC LIMIT 5')
        if not rows:   # 최근 24시간 기사가 없으면 최신 50개 중에서 고름
            rows = query_all(
                'SELECT * FROM (SELECT id, title, source, category, body_length FROM articles '
                f'WHERE {real_body} ORDER BY published_at DESC LIMIT 50) recent '
                'ORDER BY body_length ASC LIMIT 5')
        return [{'id': r['id'], 'title': r['title'], 'category': r['category'],
                 'source': SOURCE_NAMES.get(r['source'], r['source'])} for r in rows]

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
        return [{'id': r['id'], 'body': r['body'],
                 'minutes': min(10, max(1, -(-r['length'] // 500)))} for r in rows]

    @app.get('/api/news/{article_id}')
    def news_detail(article_id: int, request: Request):
        get_login_user(request)
        a = query_one(SELECT_ARTICLES + 'WHERE a.id=%s AND a.is_demo=0 GROUP BY a.id', (article_id,))
        if not a:
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        extra = query_one('SELECT body, summary FROM articles WHERE id=%s', (article_id,))
        execute('UPDATE articles SET views=views+1 WHERE id=%s', (article_id,))
        result = article_info(a)
        result['views'] += 1
        result['content'] = extra['body']
        result['aiSummary'] = extra['summary']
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
        """내 관심 태그 저장 (최대 5개, 태그 목록에 있는 이름만)"""
        user = get_login_user(request)
        names = list(dict.fromkeys(n.strip() for n in data.tags if n.strip()))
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
        execute('INSERT IGNORE INTO user_scraps (user_id,article_id) VALUES (%s,%s)', (user['id'], article_id))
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

    @app.get('/api/admin/articles')
    def admin_articles(request: Request):
        get_admin_user(request)
        rows = query_all(SELECT_ARTICLES + 'WHERE a.is_demo=0 GROUP BY a.id ORDER BY a.id DESC LIMIT %s', (NEWS_LIMIT,))
        return [article_info(a) for a in rows]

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
