"""Repair missing public text in place. Defaults to a small dry run."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from urllib.parse import urlsplit

from crawler import BeautifulSoup, HEADERS, WORKERS, REQUEST_DELAY, requests, find_body
from db import query_all, transaction
from non_news import is_non_news

HOSTS = {'조선일보':'www.chosun.com','매일경제':'www.mk.co.kr',
         '동아일보':'www.donga.com','세계일보':'www.segye.com','경향신문':'www.khan.co.kr'}
MISSING = "is_demo=0 AND (body=title OR TRIM(body)='')"
EXCERPT = "is_demo=0 AND body=description AND body<>title AND TRIM(body)<>''"
stop = Event()


def repair(row, apply, condition=MISSING):
    address = urlsplit(row['url'])
    if address.scheme != 'https' or address.netloc != HOSTS.get(row['source']):
        return 'unsupported'
    if stop.wait(REQUEST_DELAY):
        return 'postponed'
    try:
        response = requests.get(row['url'],headers=HEADERS,timeout=10,allow_redirects=False)
        if response.status_code == 429:
            stop.set()
        if response.status_code != 200:
            return str(response.status_code)
        html = BeautifulSoup(response.content,'html.parser')
        body = find_body(html,row['source'],row['url'])
    except requests.RequestException:
        return 'network'
    if not body or body.strip()==row['title'].strip() or is_non_news(row['title'],body):
        return 'unavailable'
    if condition==EXCERPT and len(body)<=row['body_length']:
        return 'unchanged'
    if not apply:
        return 'available'
    with transaction() as cursor:
        cursor.execute('UPDATE articles SET body=%s,body_length=%s,summary=NULL '
                       'WHERE id=%s AND url=%s AND '+condition,
                       (body,len(body),row['id'],row['url']))
        return 'restored' if cursor.rowcount else 'unchanged'


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--limit',type=int,default=10)
    parser.add_argument('--excerpts',action='store_true')
    opts=parser.parse_args()
    condition=EXCERPT if opts.excerpts else MISSING
    rows=query_all('SELECT id,url,title,source,body_length FROM articles WHERE '+condition+
        ' ORDER BY published_at DESC,id DESC LIMIT %s',(opts.limit,))
    counts=Counter()
    with ThreadPoolExecutor(max_workers=2 if opts.excerpts else WORKERS) as pool:
        for i,result in enumerate(pool.map(lambda r:repair(r,opts.apply,condition),rows),1):
            counts[result]+=1
            if i%200==0:
                print(i,dict(counts),flush=True)
    print('Total',len(rows),dict(counts))
