"""발표 시연용 가짜 일반 회원 50명과 관심 태그, 열람, 북마크 기록을 DB에 넣는다.
backend 컨테이너에서 실행한다. 회원 이름은 모두 sample_user_01 ~ 50 이라 실제 회원과 구분된다.

docker compose cp tools/seed_sample_users.py backend:/tmp/seed.py
넣기:   docker compose exec backend python /tmp/seed.py
지우기: docker compose exec backend python /tmp/seed.py --delete

기존 회원에게 열람 기록 추가: docker compose exec backend python /tmp/seed.py --existing
추가한 기록만 지우기:         docker compose exec backend python /tmp/seed.py --delete-existing
"""
import sys
from datetime import datetime, timedelta
from random import Random
from secrets import token_hex

sys.path.insert(0, '/app')
from auth import hash_password
from db import query_all, query_one, transaction

USERS = 50
DAYS = 30
POPULAR = 'AI·IT·플랫폼'    # 이 태그만 많이, 나머지는 골고루
NAMES = [f'sample_user_{i:02}' for i in range(1, USERS + 1)]
MARK = 777777    # 기존 회원에게 넣은 가짜 열람은 read_at의 마이크로초를 이 값으로 표시
IN_NAMES = '(' + ','.join(['%s'] * USERS) + ')'


def delete():
    # 태그, 열람, 북마크는 회원과 함께 지워진다 (ON DELETE CASCADE)
    with transaction() as cur:
        cur.execute('DELETE FROM users WHERE is_admin=0 AND username IN ' + IN_NAMES, NAMES)
        print('가짜 회원', cur.rowcount, '명을 지웠습니다.')


def load_pool(now):
    """태그마다 최근 기사 (id, 발행 시각) 목록"""
    pool = {}
    for row in query_all('''SELECT n.id AS tag_id, n.name, a.id, a.published_at FROM news_tags n
                            JOIN article_tags t ON t.tag_id=n.id JOIN articles a ON a.id=t.article_id
                            WHERE n.is_active=1 AND a.is_demo=0 AND a.published_at BETWEEN %s AND %s
                            ORDER BY n.id, a.id''', (now - timedelta(days=DAYS), now - timedelta(hours=1))):
        pool.setdefault((row['tag_id'], row['name']), []).append((row['id'], row['published_at']))
    return pool


def seed():
    if query_one('SELECT COUNT(*) AS n FROM users WHERE username IN ' + IN_NAMES, NAMES)['n']:
        raise SystemExit('가짜 회원이 이미 있습니다. 먼저 --delete로 지우세요.')
    random, now = Random(20261224), datetime.now()
    pool = load_pool(now)
    popular = next(tag for tag in pool if tag[1] == POPULAR)
    others, queue = [tag for tag in pool if tag != popular], []

    def next_tag():
        # 섞은 태그를 한 바퀴 다 쓴 뒤 다시 섞어서 골고루 나오게 함
        if not queue:
            queue.extend(random.sample(others, len(others)))
        return queue.pop()

    members = []
    for name in NAMES:
        tags = [popular] if random.random() < .6 else []
        for _ in range(random.randint(1, 4)):
            tag = next_tag()
            if tag not in tags:
                tags.append(tag)
        random.shuffle(tags)
        reads = {}
        for _ in range(random.randint(20, 40)):
            pick = random.random()
            tag = popular if pick < .25 else random.choice(tags) if pick < .5 else next_tag()
            article, published = random.choice(pool[tag])
            read_at = published + (now - published) * random.random()
            count = random.choices((1, 2, 3), (75, 20, 5))[0]
            saved_at = read_at + (now - read_at) * random.random() * .1 if random.random() < .15 else None
            reads[article] = (read_at, count, min(90, count * random.randint(8, 60)), saved_at)
        # 아무도 모르는 임의의 비밀번호라 이 계정으로는 로그인할 수 없음
        members.append((name, hash_password(token_hex(24)), now - timedelta(days=random.randint(DAYS, 45)), tags, reads))

    with transaction() as cur:
        for name, password, joined, tags, reads in members:
            cur.execute('INSERT INTO users (username,password,is_admin,created_at,is_sample) VALUES (%s,%s,0,%s,1)', (name, password, joined))
            uid = cur.lastrowid
            cur.executemany('INSERT INTO user_tags (user_id,tag_id,created_at,selection_order) VALUES (%s,%s,%s,%s)',
                            [(uid, tag[0], joined, i) for i, tag in enumerate(tags)])
            cur.executemany('INSERT INTO user_reads (user_id,article_id,read_at,read_count,seconds_read) VALUES (%s,%s,%s,%s,%s)',
                            [(uid, a, r[0], r[1], r[2]) for a, r in reads.items()])
            saves = [(uid, a, r[3]) for a, r in reads.items() if r[3]]
            if saves:
                cur.executemany('INSERT INTO user_scraps (user_id,article_id,saved_at) VALUES (%s,%s,%s)', saves)
    print('가짜 회원', len(members), '명, 열람', sum(len(m[4]) for m in members), '건을 넣었습니다.')


def add_existing():
    """기존 회원이 아직 안 읽은 기사만 추가한다. 관리자는 48건, 일반 회원은 25건"""
    random, now = Random(777), datetime.now()
    pool, plans = load_pool(now), []
    for user in query_all('SELECT id, is_admin FROM users WHERE username NOT IN ' + IN_NAMES + ' ORDER BY id', NAMES):
        rows = query_all('SELECT article_id, MICROSECOND(read_at) AS mark FROM user_reads WHERE user_id=%s', (user['id'],))
        if any(row['mark'] == MARK for row in rows):
            raise SystemExit('이미 추가했습니다. 먼저 --delete-existing으로 지우세요.')
        seen, chosen = {row['article_id'] for row in rows}, {row['tag_id'] for row in query_all(
            'SELECT tag_id FROM user_tags WHERE user_id=%s', (user['id'],))}
        mine = [tag for tag in pool if tag[0] in chosen or tag[1] == POPULAR]
        added = {}
        while len(added) < (48 if user['is_admin'] else 25):
            article, published = random.choice(pool[random.choice(mine if random.random() < .5 else list(pool))])
            if article in seen or article in added:
                continue
            count = random.choices((1, 2, 3), (75, 20, 5))[0]
            read_at = (published + (now - published) * random.random()).replace(microsecond=0)
            added[article] = (read_at + timedelta(microseconds=MARK) - timedelta(seconds=1), count,
                              min(90, count * random.randint(8, 60)))
        plans.append((user, added))
    with transaction() as cur:
        for user, added in plans:
            cur.executemany('INSERT INTO user_reads (user_id,article_id,read_at,read_count,seconds_read) VALUES (%s,%s,%s,%s,%s)',
                            [(user['id'], a, *r) for a, r in added.items()])
            print('관리자' if user['is_admin'] else '일반 회원', len(added), '건 추가')


def delete_existing():
    with transaction() as cur:
        cur.execute('DELETE r FROM user_reads r JOIN users u ON u.id=r.user_id '
                    'WHERE MICROSECOND(r.read_at)=%s AND u.username NOT IN ' + IN_NAMES, (MARK, *NAMES))
        print('추가했던 열람', cur.rowcount, '건을 지웠습니다.')


actions = {'--delete': delete, '--existing': add_existing, '--delete-existing': delete_existing}
actions.get(sys.argv[1], lambda: print('알 수 없는 옵션입니다.'))() if len(sys.argv) > 1 else seed()
