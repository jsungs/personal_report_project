"""Run only with a disposable, isolated MariaDB instance named mews_test."""
import os
import secrets
assert os.environ['DB_NAME']=='mews_test' and os.environ['DB_HOST']=='127.0.0.1'
from datetime import datetime,timedelta
from fastapi.testclient import TestClient
from main import app
from db import execute,query_one
from activity import prepare_activity,hot_at,score_hot

now=datetime.now()
def story(aid,age,recent=0,prior=0):
    return dict(id=aid,published_at=now-timedelta(hours=age),hits=recent+prior,recent=recent,
                prior=prior,saves=0,dwell=0)
assert [r['id'] for r,_ in score_hot([story(1,200),story(2,1),story(3,-1)],now)]==[2,1]
assert score_hot([story(1,1,0,4),story(2,1,4,0)],now)[0][0]['id']==2
# Simulate the pre-upgrade schema on a disposable database.
execute('ALTER TABLE users MODIFY is_sample TINYINT NULL DEFAULT NULL')
execute("INSERT INTO users(username,password) VALUES('sample_user_01',%s)", (secrets.token_hex(16),))
with TestClient(app) as c:
    prepare_activity()
    def call(method,path,body=None):
        r=c.request(method,'/api/'+path,json=body)
        assert r.is_success,(path,r.status_code,r.text[:120])
        return r.json()
    assert query_one("SELECT is_sample FROM users WHERE username='sample_user_01'")['is_sample']==1
    credentials=dict(username='report_test',password=secrets.token_hex(16))
    call('POST','signup',credentials)
    call('POST','login',credentials)
    assert c.get('/api/admin/overview').status_code==403
    execute("UPDATE users SET is_admin=1 WHERE username='report_test'")
    for i in range(14):
        execute("""INSERT INTO articles(source,title,url,body,body_length,published_at)
              VALUES('test',%s,%s,'archive sample',14,NOW()-INTERVAL 1 HOUR)""",('report '+str(i),'test/'+str(i)))
    hot_at.cache_clear()
    assert len(call('GET','news/hot'))==5
    assert len(call('GET','news/search?q=archive&page=2')['items'])==5
    a=call('GET','news/1')
    b=call('GET','news/1')
    assert a['counted'] and not b['counted'] and a['event']==b['event']
    assert a['views']==b['views']
    execute("UPDATE reading_events SET opened=NOW()-INTERVAL 60 SECOND")
    for _ in range(2):
        call('POST','me/reading/1',dict(event=a['event']['id'],seconds=40,completion=95))
    rep=call('GET','me/report')
    assert rep['finished']==100 and rep['seconds']==40
    assert sum(call('GET','me/reading-distribution?days=7').values())==1
    call('PUT','me/hidden/2')
    assert not any(r['id']==2 for r in call('GET','news/recommended'))
    assert len(call('GET','news/personalized'))==14
    call('DELETE','me/hidden/2')
    call('POST','me/impressions',dict(page='a'*32,items=[dict(id=i,position=i,clicked=i==1) for i in range(1,6)]))
    for scope in ('real','demo','all'):
        call('GET','admin/tag-interest?scope='+scope)
        data=call('GET','admin/overview?scope='+scope)
        assert data['daily']==(0 if scope=='demo' else 1)
    assert data['metrics'][0]['p4']==25
    assert data['models'][0]['ctr']==20
    execute("UPDATE users SET is_sample=1 WHERE username='report_test'")
    assert call('GET','admin/overview')['monthly']==0
    assert call('GET','admin/overview?scope=demo')['monthly']==1
    execute("UPDATE users SET is_sample=0 WHERE username='report_test'")
    execute("UPDATE reading_events SET opened=NOW()-INTERVAL 31 MINUTE")
    assert call('GET','news/1')['counted']
    assert call('GET','me/report')['opens']==2
    assert len(call('GET','news/search?q=report&sort=match')['items'])==9
    assert call('GET','news/search?q=report&sort=views')['items'][0]['id']==1
    assert call('GET','news/2')['minutes']>=1
    execute("UPDATE articles SET body=title WHERE id=1")
    execute("UPDATE articles SET description=body WHERE id=2")
    hot_at.cache_clear()
    assert not {a['id'] for a in call('GET','news/hot')} & {1,2}
    assert not {a['id'] for a in call('GET','news')} & {1,2}
    assert call('GET','news/1')['bodyState']=='missing'
    assert call('GET','news/2')['bodyState']=='excerpt'
    assert call('GET','admin/overview')['quality']==dict(missing=1,excerpts=1,total=14)
    call('DELETE','me/learning')
    assert call('GET','me/report')['opens']==0
    print('PASS isolated analytics, ranking, archive, repeat visits, feedback, reset')
