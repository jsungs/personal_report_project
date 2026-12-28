"""Activity events and aggregate reports. No request bodies, IP addresses or passwords logged."""
from datetime import datetime
from functools import lru_cache
import time
from uuid import uuid4
from typing import Literal

from fastapi import HTTPException, Request
from db import execute, transaction, query_all, query_one

Scope = Literal['real', 'demo', 'all']


def prepare_activity():
    # Only classify legacy rows once. Subsequent username changes do not change membership.
    column = query_one("SHOW COLUMNS FROM users LIKE 'is_sample'")
    if column is None:
        execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_sample TINYINT NULL DEFAULT NULL')
    execute("""UPDATE users SET is_sample=(username REGEXP '^sample_user_[0-9]+$')
               WHERE is_sample IS NULL""")
    if not column or column['Null']=='YES':
        execute('ALTER TABLE users MODIFY is_sample TINYINT NOT NULL DEFAULT 0')
    execute('ALTER TABLE user_reads ADD COLUMN IF NOT EXISTS completion INT NOT NULL DEFAULT 0')
    execute("""CREATE TABLE IF NOT EXISTS reading_events (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, reader VARCHAR(48) NOT NULL,
        article_id INT NOT NULL, opened DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        seconds_read INT NOT NULL DEFAULT 0, completion INT NOT NULL DEFAULT 0,
        INDEX(reader,article_id,opened), INDEX(opened,article_id), INDEX(user_id,opened),
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY(article_id) REFERENCES articles(id) ON DELETE CASCADE)""")
    execute("""CREATE TABLE IF NOT EXISTS article_feedback (
        user_id INT NOT NULL, article_id INT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(user_id,article_id), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY(article_id) REFERENCES articles(id) ON DELETE CASCADE)""")
    execute("""CREATE TABLE IF NOT EXISTS login_history (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, action VARCHAR(12) NOT NULL,
        occurred DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX(occurred), INDEX(user_id,occurred),
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)""")
    execute("""CREATE TABLE IF NOT EXISTS service_events (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(32), success TINYINT,
        elapsed_ms INT, occurred DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX(occurred))""")


def audit(kind, success, start):
    try:
        execute('INSERT INTO service_events(kind,success,elapsed_ms) VALUES (%s,%s,%s)',
                (kind, success, int((time.monotonic()-start)*1000)))
    except Exception:
        print('Could not record service event', kind)


def login_event(uid, action):
    execute('INSERT INTO login_history(user_id,action) VALUES (%s,%s)', (uid, action))


def reader(request):
    uid = request.session.get('user_id')
    return 'u'+str(uid) if uid else request.session.setdefault('visitor', uuid4().hex)


def open_article(request, aid):
    uid = request.session.get('user_id')
    key = reader(request)
    with transaction() as cur:
        cur.execute('SELECT views FROM articles WHERE id=%s FOR UPDATE', (aid,))
        article = cur.fetchone()
        if not article:
            raise HTTPException(404, '기사가 없습니다.')
        cur.execute("""SELECT id,seconds_read,completion FROM reading_events
            WHERE reader=%s AND article_id=%s AND opened>NOW(6)-INTERVAL 30 MINUTE
            ORDER BY opened DESC LIMIT 1 FOR UPDATE""", (key, aid))
        previous = cur.fetchone()
        if previous:
            return dict(views=article['views'], counted=False, event=previous)
        cur.execute('INSERT INTO reading_events(user_id,reader,article_id) VALUES (%s,%s,%s)', (uid,key,aid))
        event_id = cur.lastrowid
        cur.execute('UPDATE articles SET views=views+1 WHERE id=%s', (aid,))
        if uid:
            cur.execute("""INSERT INTO user_reads(user_id,article_id,read_at) VALUES (%s,%s,NOW(6))
                ON DUPLICATE KEY UPDATE
                    seconds_read=IF(MICROSECOND(read_at)=777777,0,seconds_read),
                    read_count=IF(MICROSECOND(read_at)=777777,1,read_count+1),read_at=NOW(6)""", (uid,aid))
        return dict(views=article['views']+1, counted=True,
                    event=dict(id=event_id, seconds_read=0, completion=0))


def record_progress(request, aid, data):
    with transaction() as cur:
        cur.execute("""SELECT id,user_id,seconds_read,TIMESTAMPDIFF(SECOND,opened,NOW(6)) age
              FROM reading_events WHERE reader=%s AND article_id=%s
              AND (%s IS NULL OR id=%s) AND opened>=NOW()-INTERVAL 2 HOUR
              ORDER BY opened DESC LIMIT 1 FOR UPDATE""", (reader(request),aid,data.event,data.event))
        row = cur.fetchone()
        if not row:
            raise HTTPException(409, '열람 기록이 만료되었습니다.')
        elapsed = min(3600, row['age']+1, data.seconds)
        depth = data.completion if elapsed >= 5 else 0
        cur.execute("""UPDATE reading_events SET seconds_read=GREATEST(seconds_read,%s),
                 completion=GREATEST(completion,%s) WHERE id=%s""", (elapsed,depth,row['id']))
        if row['user_id']:
            cur.execute("""UPDATE user_reads SET seconds_read=LEAST(90,seconds_read+%s),
                       completion=GREATEST(completion,%s) WHERE user_id=%s AND article_id=%s""",
                       (max(0,elapsed-row['seconds_read']),depth,row['user_id'],aid))
    return {'ok': True}


def score_hot(rows, now):
    def features(r):
        age = (now-r['published_at']).total_seconds()/3600
        return (r['hits'], max(0,r['recent']-r['prior']), 2**(-age/18),
                r['saves'], min(90, float(r['dwell'] or 0))/90)
    data = [(r, features(r)) for r in rows if r['published_at'] <= now]
    scales = [max([1]+[v[i] for _,v in data]) if i in (0,1,3) else 1 for i in range(5)]
    scored = [(r, sum(w*float(x)/float(scale) for x,w,scale in zip(v,(35,25,20,10,10),scales)))
              for r,v in data]
    return sorted(scored, key=lambda pair:(pair[1],pair[0]['published_at'],pair[0]['id']),reverse=True)


@lru_cache(maxsize=3)
def hot_at(minute):
    at = datetime.fromtimestamp(minute*60)
    rows = query_all("""SELECT a.id,a.published_at,COALESCE(v.hits,0) hits,
        COALESCE(v.recent,0) recent,COALESCE(v.prior,0) prior,v.dwell,COALESCE(s.saves,0) saves
        FROM articles a LEFT JOIN (
          SELECT e.article_id,COUNT(*) hits,SUM(e.opened>=%s-INTERVAL 1 HOUR) recent,
            SUM(e.opened>=%s-INTERVAL 2 HOUR AND e.opened<%s-INTERVAL 1 HOUR) prior,
            AVG(LEAST(e.seconds_read,90)) dwell
          FROM reading_events e LEFT JOIN users u ON u.id=e.user_id
          WHERE e.opened>=%s-INTERVAL 1 DAY AND e.opened<%s AND COALESCE(u.is_sample,0)=0
          GROUP BY e.article_id) v ON v.article_id=a.id
        LEFT JOIN (SELECT article_id,COUNT(*) saves FROM user_scraps JOIN users ON users.id=user_id
          WHERE is_sample=0 AND saved_at>=%s-INTERVAL 1 DAY AND saved_at<%s GROUP BY article_id) s
          ON s.article_id=a.id WHERE a.is_demo=0 AND a.published_at<=%s
          AND TRIM(a.body)<>'' AND TRIM(a.body)<>TRIM(a.title) AND NOT (a.body <=> a.description)""", (at,)*8)
    return {r['id']:(i,round(score,2),r['hits'],r['recent']>r['prior'] and r['recent']>=2)
            for i,(r,score) in enumerate(score_hot(rows,at),1)}


def popular(select, serialize):
    minute = int(time.time()//60)
    now, old = hot_at(minute), hot_at(minute-60)
    if not now:
        return []
    ids = list(now)[:5]
    rows = query_all(select + 'WHERE a.is_demo=0 AND a.id IN ('+','.join(['%s']*len(ids))+') GROUP BY a.id',tuple(ids))
    items = []
    for row in sorted(rows,key=lambda a:now[a['id']][0]):
        key = row['id']
        rank,score,hits,rising = now[key]
        items.append(dict(serialize(row),hotScore=score,hits24=hits,rising=bool(rising),
                          delta=old[key][0]-rank if key in old else None))
    return items


def cohort(scope):
    return {'real':'u.is_sample=0','demo':'u.is_sample=1','all':'1=1'}[scope]


def register_activity(app, member, admin):
    @app.put('/api/me/hidden/{aid}')
    def hide(aid:int, request:Request):
        uid = member(request)['id']
        execute("""INSERT IGNORE INTO article_feedback(user_id,article_id)
                SELECT %s,id FROM articles WHERE id=%s AND is_demo=0""",(uid,aid))
        return {'ok':True}

    @app.delete('/api/me/hidden/{aid}')
    def undo(aid:int, request:Request):
        execute('DELETE FROM article_feedback WHERE user_id=%s AND article_id=%s',(member(request)['id'],aid))
        return {'ok':True}

    @app.delete('/api/me/learning')
    def reset(request:Request):
        uid = member(request)['id']
        with transaction() as cur:
            for table in ('reading_events','article_feedback','user_categories','user_reads','recommendation_events'):
                cur.execute('DELETE FROM '+table+' WHERE user_id=%s',(uid,))
        return {'ok':True}

    @app.get('/api/me/report')
    def report(request:Request):
        uid = member(request)['id']
        totals = query_one("""SELECT COUNT(*) opens,COALESCE(SUM(seconds_read),0) seconds,
          ROUND(100*AVG(completion>=90)) finished,
          COALESCE(SUM(opened>=NOW()-INTERVAL 7 DAY),0) week_now,
          COALESCE(SUM(opened<NOW()-INTERVAL 7 DAY AND opened>=NOW()-INTERVAL 14 DAY),0) week_before
          FROM reading_events WHERE user_id=%s""",(uid,))
        tags = query_all("""SELECT n.name, SUM(r.read_count) hits FROM user_reads r
          JOIN article_tags t ON t.article_id=r.article_id JOIN news_tags n ON n.id=t.tag_id
          WHERE r.user_id=%s AND n.is_active=1 AND MICROSECOND(r.read_at)<>777777
          GROUP BY n.id,n.name ORDER BY hits DESC,n.name LIMIT 5""",(uid,))
        days = query_all("""SELECT DATE(opened) day,a.category,COUNT(*) hits FROM reading_events e
          JOIN articles a ON a.id=e.article_id WHERE user_id=%s AND opened>=CURDATE()-INTERVAL 29 DAY
          GROUP BY DATE(opened),a.category ORDER BY day DESC,hits DESC""",(uid,))
        hidden = query_all("""SELECT a.id,a.title FROM article_feedback f JOIN articles a ON a.id=f.article_id
                              WHERE user_id=%s ORDER BY f.created_at DESC""",(uid,))
        resume = query_one("""SELECT a.id,a.title,e.completion FROM reading_events e JOIN articles a ON a.id=e.article_id
          LEFT JOIN article_feedback f ON f.user_id=e.user_id AND f.article_id=e.article_id
          WHERE e.user_id=%s AND f.user_id IS NULL AND e.completion BETWEEN 1 AND 89 AND NOT EXISTS
          (SELECT 1 FROM reading_events later WHERE later.user_id=e.user_id AND later.article_id=e.article_id
          AND later.id>e.id) ORDER BY e.id DESC LIMIT 1""",(uid,))
        return dict(totals,days=days,tags=tags,hidden=hidden,resume=resume)

    @app.get('/api/admin/overview')
    def overview(request:Request, scope:Scope='real'):
        admin(request)
        group = cohort(scope)
        activity = query_one(f"""SELECT COUNT(DISTINCT IF(opened>=CURDATE(),user_id,NULL)) daily,
         COUNT(DISTINCT IF(opened>=NOW()-INTERVAL 7 DAY,user_id,NULL)) weekly,
         COUNT(DISTINCT user_id) monthly,ROUND(AVG(seconds_read),1) seconds,
         ROUND(100*AVG(completion>=90),1) finished
         FROM reading_events e JOIN users u ON u.id=e.user_id
         WHERE {group} AND opened>=NOW()-INTERVAL 30 DAY""")
        hourly = query_all(f"""SELECT HOUR(opened) hr,COUNT(*) hits FROM reading_events e JOIN users u ON u.id=e.user_id
            WHERE {group} AND opened>=NOW()-INTERVAL 30 DAY GROUP BY HOUR(opened) ORDER BY hr""")
        logins = query_all(f"""SELECT u.id,u.username,u.created_at,u.is_sample,MAX(IF(l.action='login',l.occurred,NULL)) last_login,
             SUM(IF(l.action='failed',1,0)) failed FROM users u LEFT JOIN login_history l ON l.user_id=u.id
             WHERE {group} GROUP BY u.id ORDER BY last_login DESC,u.created_at DESC LIMIT 50""")
        models = query_all(f"""SELECT model,COUNT(*) impressions,SUM(clicked) clicks,ROUND(100*AVG(clicked),1) ctr,
            ROUND(100*SUM(IF(clicked=1 AND s.saved_at BETWEEN e.shown_at AND e.shown_at+INTERVAL 1 DAY,1,0))
                  /NULLIF(SUM(clicked),0),1) conversion
            FROM recommendation_events e JOIN users u ON u.id=e.user_id
            LEFT JOIN user_scraps s ON s.user_id=e.user_id AND s.article_id=e.article_id
            WHERE {group} AND e.shown_at>=NOW()-INTERVAL 30 DAY GROUP BY model""")
        # Evaluate only pages where all four ranks were actually exposed.
        metrics = query_all(f"""SELECT model,COUNT(*) pages, ROUND(100*AVG(hits/4),1) p4,
            ROUND(100*AVG(hits/NULLIF(clicks,0)),1) r4 FROM (
              SELECT model,page_id,user_id,SUM(IF(position<=4,clicked,0)) hits,SUM(clicked) clicks
              FROM recommendation_events e JOIN users u ON u.id=e.user_id
              WHERE {group} AND shown_at>=NOW()-INTERVAL 30 DAY
              GROUP BY model,page_id,user_id HAVING COUNT(DISTINCT IF(position<=4,position,NULL))=4
              AND SUM(position<=4)=4) p GROUP BY model""")
        service = query_all("""SELECT kind, COUNT(*) attempts, SUM(success) successes,
                    ROUND(AVG(elapsed_ms)) ms,MAX(occurred) last_run FROM service_events
                    WHERE occurred>=NOW()-INTERVAL 30 DAY GROUP BY kind""")
        for model in models:
            model.update(query_one(f'''SELECT ROUND(AVG(e.seconds_read),1) dwell,
                ROUND(100*AVG(e.completion>=90),1) finished FROM reading_events e
                JOIN users u ON u.id=e.user_id WHERE {group} AND e.opened>=NOW()-INTERVAL 30 DAY
                AND EXISTS (SELECT 1 FROM recommendation_events x WHERE x.user_id=e.user_id
                 AND x.article_id=e.article_id AND x.clicked=1 AND x.model=%s
                 AND x.shown_at BETWEEN e.opened-INTERVAL 30 MINUTE AND e.opened+INTERVAL 5 SECOND)''',
                 (model['model'],)))
        quality = query_one("""SELECT COUNT(*) total,
                    SUM(TRIM(body)='' OR TRIM(body)=TRIM(title)) missing,
                    SUM(body=description AND TRIM(body)<>TRIM(title) AND TRIM(body)<>'') excerpts
                    FROM articles WHERE is_demo=0""")
        return dict(activity,quality=quality,hourly=hourly,logins=logins,models=models,metrics=metrics,service=service)
