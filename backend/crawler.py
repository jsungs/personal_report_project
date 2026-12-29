# 기사 수집기
# 1) 정치·사회·경제·문화 RSS에서 제목, 링크, 요약을 읽고
# 2) 뉴스가 아닌 코너(운세, 포토, 쇼핑 특가 등)는 건너뛰고
# 3) 링크에 들어가서 본문을 가져오고 (못 찾으면 다음 수집 때 재시도)
# 4) 공통 태그를 붙여서 DB에 저장 (단어 매칭 → 안 되면 로컬 LLM)
import os
import json
import re
from urllib.parse import urlsplit
from article_text import article_text
from activity import audit
import time
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

import requests
import pandas as pd
from bs4 import BeautifulSoup

from db import query_one, execute
from llm import llm_crawling
from non_news import is_non_news
from tagger import Tagger, save_tags

KST = ZoneInfo("Asia/Seoul")
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"}

# 언론사별 본문이 들어 있는 곳 (CSS 선택자). 여러 개면 앞에서부터 찾음
BODY_SELECTORS = {
    "동아일보": [".news_view"],
    "매일경제": [".news_cnt_detail_wrap"],
    "조선일보": [".article-body", "section.article-body"],
    "경향신문": ["#articleBody", ".art_body"],
    "한겨레": [".article-text", ".article-text-font-size"],
    "세계일보": ["#article_txt", ".viewBox2"],
    "프레시안": [".article_body"],
}
# 위에서 못 찾으면 공통으로 시도하는 선택자
COMMON_SELECTORS = ["[itemprop=articleBody]", "#articleBody", "#article-body", ".article-body",
                    ".article_body", "#article_body", "article"]

# 카테고리별 RSS (국민일보·뉴시스 제외)
FEEDS = [
    # 정치
    {"category": "정치", "source": "경향신문", "rss": "https://www.khan.co.kr/rss/rssdata/politic_news.xml"},
    {"category": "정치", "source": "한겨레", "rss": "https://www.hani.co.kr/rss/politics/"},
    {"category": "정치", "source": "조선일보", "rss": "https://www.chosun.com/arc/outboundfeeds/rss/category/politics/?outputType=xml"},
    {"category": "정치", "source": "동아일보", "rss": "https://rss.donga.com/politics.xml"},
    # 경제
    {"category": "경제", "source": "경향신문", "rss": "https://www.khan.co.kr/rss/rssdata/economy_news.xml"},
    {"category": "경제", "source": "한겨레", "rss": "https://www.hani.co.kr/rss/economy/"},
    {"category": "경제", "source": "조선일보", "rss": "https://www.chosun.com/arc/outboundfeeds/rss/category/economy/?outputType=xml"},
    {"category": "경제", "source": "동아일보", "rss": "https://rss.donga.com/economy.xml"},
    {"category": "경제", "source": "매일경제", "rss": "https://www.mk.co.kr/rss/30100041/"},
    {"category": "경제", "source": "매일경제", "rss": "https://www.mk.co.kr/rss/50100032/"},  # 기업/경영
    {"category": "경제", "source": "매일경제", "rss": "https://www.mk.co.kr/rss/50200011/"},  # 증권
    {"category": "경제", "source": "매일경제", "rss": "https://www.mk.co.kr/rss/50300009/"},  # 부동산
    # 사회
    {"category": "사회", "source": "경향신문", "rss": "https://www.khan.co.kr/rss/rssdata/society_news.xml"},
    {"category": "사회", "source": "한겨레", "rss": "https://www.hani.co.kr/rss/society/"},
    {"category": "사회", "source": "조선일보", "rss": "https://www.chosun.com/arc/outboundfeeds/rss/category/national/?outputType=xml"},
    {"category": "사회", "source": "동아일보", "rss": "https://rss.donga.com/national.xml"},
    # 문화
    {"category": "문화", "source": "경향신문", "rss": "https://www.khan.co.kr/rss/rssdata/culture_news.xml"},
    {"category": "문화", "source": "조선일보", "rss": "https://www.chosun.com/arc/outboundfeeds/rss/category/culture-life/?outputType=xml"},
    {"category": "문화", "source": "세계일보", "rss": "http://www.segye.com/Articles/RSSList/segye_culture.xml"},
    {"category": "문화", "source": "동아일보", "rss": "https://rss.donga.com/show.xml"},
    {"category": "문화", "source": "동아일보", "rss": "https://rss.donga.com/book.xml"},
    {"category": "문화", "source": "프레시안", "rss": "https://www.pressian.com/api/v3/site/rss/section/69"},
]

MAX_NEW_PER_FEED = None   # RSS 하나에서 새 기사를 최대 몇 개 가져올지 (None이면 전부)
WORKERS = 2 if os.getenv("MEWS_LIGHTWEIGHT") == "1" else 4               # 기사 몇 개를 동시에 처리할지 (속도용)
REQUEST_DELAY = 0.5       # 작업자마다 요청 사이 쉬는 시간(초). 언론사 서버 부담을 줄이려고
MIN_BODY_LENGTH = 100     # 이보다 짧으면 본문을 못 찾은 것으로 봄
USE_LLM_BODY = os.getenv("USE_LLM_BODY", "0") == "1"   # 본문을 못 찾으면 LLM으로 찾기 (느려서 기본은 끔)

# 수집 진행 상황 (화면에서 확인용)
status = {"missing":0,"saved":0,"duplicates":0,"errors":0,"running": False, "done": 0, "total": 0, "message": "대기 중"}
lock = threading.Lock()
last_started = None


def parse_date(text):
    """RSS의 pubDate 글자를 한국 시간 datetime으로 바꿈. 실패하면 지금 시간"""
    try:
        dt = parsedate_to_datetime(text)
        if dt.tzinfo is not None:
            dt = dt.astimezone(KST).replace(tzinfo=None)
        return dt
    except Exception:
        return datetime.now(KST).replace(tzinfo=None)


def read_rss(rss_url):
    """RSS에서 각 <item>의 제목, 링크, 요약, 날짜를 꺼냄"""
    r = requests.get(rss_url, headers=HEADERS, timeout=15)
    r.raise_for_status()
    soup = BeautifulSoup(r.content, "xml")
    rows = []
    for item in soup.find_all("item"):
        title = item.find("title")
        link = item.find("link")
        desc = item.find("description")
        pub = item.find("pubDate")
        if not title or not link:
            continue
        desc_text = ""
        if desc:  # 요약에 HTML 태그가 섞여 있는 경우가 있어서 글자만 남김
            desc_text = BeautifulSoup(desc.get_text(), "html.parser").get_text(" ", strip=True)
            desc_text = article_text(desc_text)
        rows.append({
            "title": article_text(title.get_text(strip=True)),   # &#8595; 같은 글자를 ↓로 바꿈
            "url": link.get_text(strip=True),
            "description": desc_text[:500],
            "date": parse_date(pub.get_text(strip=True)) if pub else parse_date(""),
        })
    df = pd.DataFrame(rows, columns=["title", "url", "description", "date"])
    df = df.drop_duplicates(subset=["url"]).dropna(subset=["title", "url"])
    return df.to_dict("records")


def public_story(soup, url):
    """Only the current public article, never scripts, related stories or cached payloads."""
    script = soup.select_one('script#fusion-metadata')
    if not script or not url:
        return None
    text = script.string or ''
    marker = re.search(r'\bFusion\.globalContent\s*=\s*', text)
    if not marker:
        return None
    try:
        story, _ = json.JSONDecoder().raw_decode(text, marker.end())
        if (not isinstance(story, dict) or story.get('type') != 'story'
                or (story.get('content_restrictions') or {}).get('content_code') != '0'
                or urlsplit(story['canonical_url']).path.rstrip('/') != urlsplit(url).path.rstrip('/')):
            return None
        paragraphs = []
        for item in story['content_elements']:
            if item.get('type') != 'text' or not isinstance(item.get('content'), str):
                continue
            fragment = BeautifulSoup(item['content'], 'html.parser')
            for node in fragment.select('script,style,iframe,aside'):
                node.decompose()
            part = article_text(fragment.get_text()).strip()
            if part:
                paragraphs.append(part)
        body = '\n\n'.join(paragraphs)
        return body if len(body)>=MIN_BODY_LENGTH else None
    except (ValueError, TypeError, KeyError, AttributeError):
        return None


def find_body(soup, source, url=None):
    """정해둔 곳에서 본문 찾기. 못 찾으면 None"""
    if source == '조선일보' and soup.select_one('script#fusion-metadata'):
        return public_story(soup, url)
    for selector in BODY_SELECTORS.get(source, []) + COMMON_SELECTORS:
        box = soup.select_one(selector)
        if box is None:
            continue
        for tag in box(["script", "style", "noscript", "svg", "figure", "button", "aside", "iframe", "textarea"]):
            tag.decompose()
        body = article_text(box.get_text("\n", strip=True))
        if len(body) >= MIN_BODY_LENGTH:
            return body
    return None


def get_body(item):
    """본문 가져오기. (본문, 페이지에서 찾았는지) 를 돌려줌. 본문 확인 실패 시 다음 수집에서 재시도"""
    try:
        r = requests.get(item["url"], headers=HEADERS, timeout=15)
        r.raise_for_status()
        soup = BeautifulSoup(r.content, "html.parser")
        body = find_body(soup, item["source"], item["url"])
        if body:
            return body, True
        if os.getenv("MEWS_LIGHTWEIGHT") != "1" and USE_LLM_BODY and item['source'] != '조선일보':
            for tag in soup(["script", "style", "noscript", "svg", "header", "footer", "nav"]):
                tag.decompose()
            body = llm_crawling(soup.get_text("\n", strip=True))
            if body and len(body) >= MIN_BODY_LENGTH:
                return article_text(body), True
    except Exception as e:
        print("본문 가져오기 실패:", item["url"], e)
    return "", False


def process_item(item, tagger):
    """기사 하나: 본문 가져오기 → 태그 정하기 → 저장"""
    try:
        body, from_page = get_body(item)
        # 페이지에서 본문을 찾았는데 아주 짧으면 사진·알림 기사
        if not from_page or not body.strip() or body.strip() == item["title"].strip():
            with lock:
                status["missing"] += 1
        elif is_non_news(item["title"], body):
            print("비뉴스 건너뜀:", item["title"])
        else:
            article_id = execute(
                "INSERT IGNORE INTO articles "
                "(source, title, url, description, body, body_length, category, published_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                (item["source"], item["title"], item["url"], item["description"], body, len(body),
                 item["category"], item["date"]),
            )
            if article_id:  # INSERT IGNORE로 건너뛴 중복이면 0
                with lock:
                    status["saved"] += 1
                found = tagger.find_tags(item["title"], item["description"] or body[:300])
                save_tags(article_id, found)
                print("저장:", item["category"], len(found), "개 태그 |", item["title"])
    except Exception as e:
        with lock:
            status["errors"] += 1
        print("기사 처리 실패:", item["url"], e)
    with lock:
        status["done"] += 1
        status["message"] = f"기사 분석 중: {item['title'][:30]}"
    time.sleep(REQUEST_DELAY)


def crawl_all():
    """모든 RSS에서 새 기사를 수집 (이미 저장된 기사는 건너뜀)"""
    started = time.monotonic()
    try:
        tagger = Tagger(use_llm=True)
        new_items = []
        seen = set()  # 여러 RSS에 같은 기사가 실린 경우 한 번만
        skipped = 0
        for feed in FEEDS:
            status["message"] = f"{feed['source']} {feed['category']} 기사 목록 읽는 중"
            try:
                items = read_rss(feed["rss"])
            except Exception as e:
                status["errors"] += 1
                print("RSS 읽기 실패:", feed["rss"], e)
                continue
            count = 0
            for item in items:
                if MAX_NEW_PER_FEED and count >= MAX_NEW_PER_FEED:
                    break
                if item["url"] in seen:
                    status["duplicates"] += 1
                    continue
                seen.add(item["url"])
                if is_non_news(item["title"]):  # 제목만 보고 걸러지는 코너는 본문을 받지 않음
                    skipped += 1
                    continue
                if query_one("SELECT id FROM articles WHERE url = %s", (item["url"],)):
                    status["duplicates"] += 1
                    continue  # 이미 저장된 기사
                item["source"] = feed["source"]
                item["category"] = feed["category"]
                new_items.append(item)
                count += 1

        status["total"] = len(new_items)
        status["done"] = 0
        print(f"새 기사 {len(new_items)}개, 비뉴스 코너 {skipped}개 건너뜀")

        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            for item in new_items:
                pool.submit(process_item, item, tagger)

        status["message"] = f"완료: 새 기사 {status['done']}개 확인"
    except Exception as e:
        status["errors"] += 1
        print("수집 실패:", e)
        status["message"] = "기사 수집 중 오류가 발생했습니다."
    finally:
        audit("crawl", not status["errors"], started)
        status["running"] = False


def start_crawl(min_interval=0):
    """수집을 뒤에서(스레드) 시작. 이미 돌고 있으면 새로 시작하지 않음"""
    global last_started
    with lock:
        now = time.monotonic()
        if status["running"] or (last_started is not None and now - last_started < min_interval):
            return False
        last_started = now
        status.update(missing=0, saved=0, duplicates=0, errors=0)
        status["running"] = True
        status["done"] = 0
        status["total"] = 0
        status["message"] = "수집 시작"
    threading.Thread(target=crawl_all, daemon=True).start()
    return True


def schedule_crawls():
    """Run the same non-overlapping crawl used by the admin button."""
    interval = int(os.getenv("CRAWL_INTERVAL_SECONDS", "900"))
    stop = threading.Event()

    def run():
        while not stop.wait(interval):
            start_crawl(min_interval=interval)

    if interval > 0:
        threading.Thread(target=run, daemon=True, name="rss-scheduler").start()
    return stop
