"""관리자 화면의 태그 트렌드. 발행일별로 태그가 붙은 기사의 비율을 pandas로 계산한다."""
from datetime import timedelta
from random import Random

import pandas as pd

DAYS = 30           # 선 그래프에 보낼 날짜 수
TOP = 5             # 선 그래프에 그릴 태그 수
SMOOTH = 3          # 며칠을 묶어 비율을 낼지 (하루 기사 수가 들쭉날쭉해서)
WEEK = 7            # 급상승을 비교할 기간
MIN_ARTICLES = 20   # 전체 기사가 이보다 적은 구간은 비율을 내지 않음
MIN_TAGGED = 10     # 급상승 태그로 인정할 최근 기사 수


def tag_trends(rows, end):
    """rows: 기사와 태그 한 쌍이 한 줄 (id, day, tag). 태그 없는 기사는 tag가 None.
    기사 하나에 태그가 여러 개일 수 있어 태그 비율의 합은 100%를 넘을 수 있다."""
    dates = pd.date_range(end=pd.Timestamp(end), periods=DAYS + SMOOTH - 1)
    df = pd.DataFrame(rows, columns=['id', 'day', 'tag'])
    df['day'] = pd.to_datetime(df['day'])

    # 날짜별 전체 기사 수, 날짜 × 태그 기사 수
    total = df.drop_duplicates('id').groupby('day').size().reindex(dates, fill_value=0)
    counts = (df.dropna(subset=['tag'])
              .pivot_table(index='day', columns='tag', values='id', aggfunc='nunique', fill_value=0)
              .reindex(dates, fill_value=0))

    # 비율의 평균이 아니라 기사 수를 먼저 합쳐서, 기사가 적은 날에 휘둘리지 않게 함
    pooled = total.rolling(SMOOTH).sum()
    share = (counts.rolling(SMOOTH).sum().div(pooled.where(pooled >= MIN_ARTICLES), axis=0) * 100).iloc[SMOOTH - 1:]
    shown = counts.iloc[SMOOTH - 1:]
    top = sorted(shown.columns, key=lambda tag: (-shown[tag].sum(), tag))[:TOP]

    def week(offset):
        stop = len(dates) - offset
        return counts.iloc[stop - WEEK:stop].sum(), int(total.iloc[stop - WEEK:stop].sum())

    (now, now_total), (before, before_total) = week(0), week(WEEK)
    rising = []
    if min(now_total, before_total) >= MIN_ARTICLES:
        for tag in counts.columns:
            current, previous = now[tag] / now_total * 100, before[tag] / before_total * 100
            if now[tag] >= MIN_TAGGED and current > previous:
                rising.append(dict(tag=tag, articles=int(now[tag]), share=round(float(current), 1),
                                   previous=round(float(previous), 1), change=round(float(current - previous), 1)))
    rising = sorted((r for r in rising if r['change'] > 0), key=lambda r: (-r['change'], r['tag']))[:TOP]

    return {
        'dates': [d.strftime('%Y-%m-%d') for d in share.index],
        'totals': [int(n) for n in total.iloc[SMOOTH - 1:]],
        'series': [dict(tag=tag, articles=int(shown[tag].sum()),
                        values=[None if pd.isna(v) else round(float(v), 1) for v in share[tag]]) for tag in top],
        'rising': rising,
        'comparable': min(now_total, before_total) >= MIN_ARTICLES,
    }


def window_start(end):
    return end - timedelta(days=DAYS + SMOOTH - 2)


# 예시 데이터: 태그별 (평소 비율, 마지막 날 비율). 실제 기사가 아니며 DB에 저장하지 않는다
SAMPLE_TAGS = {
    'AI·IT·플랫폼': (.12, .27), '반도체·전자': (.10, .19), '부동산·주거': (.22, .13), '거시경제': (.17, .16),
    '국회·정당': (.20, .15), '교육·입시': (.06, .12), '금융·은행·보험': (.09, .11), '외교·국제관계': (.11, .08),
}


def sample_rows(end):
    """그래프 시연용 가짜 기사. 시드를 고정해 새로고침해도 같은 모양이 나온다"""
    random, rows, number = Random(20261224), [], 0
    length = DAYS + SMOOTH - 1
    for i in range(length):
        day = window_start(end) + timedelta(days=i)
        moved = max(0, i - (length - 10)) / 9   # 마지막 열흘 동안 비율이 바뀜
        for _ in range(random.randint(90, 160)):
            number += 1
            tags = [tag for tag, (first, last) in SAMPLE_TAGS.items()
                    if random.random() < first + (last - first) * moved]
            rows.extend(dict(id=number, day=day, tag=tag) for tag in tags or [None])
    return rows


# 예시 회원이 태그를 고를 가능성. 큰 값일수록 관심이 많은 태그
SAMPLE_INTEREST = {
    'AI·IT·플랫폼': 30, '반도체·전자': 24, '부동산·주거': 19, '증시·투자': 16, '교육·입시': 12, '거시경제': 10,
    '게임·디지털 콘텐츠': 8, '국회·정당': 7, '날씨': 5, '외교·국제관계': 4, '금융·은행·보험': 3, '사법·재판': 2,
}


def sample_history(days, members=40):
    """관심도 그래프 시연용 가짜 회원 기록. recommend.tag_interest에 넣는 모양과 같다. DB에 저장하지 않는다"""
    random, names = Random(20261224), list(SAMPLE_INTEREST)
    weights, history, selected = list(SAMPLE_INTEREST.values()), [], {}
    for user in range(1, members + 1):
        for tag in set(random.choices(names, weights, k=3)):
            selected[tag] = selected.get(tag, 0) + 1
        for _ in range(random.randint(5, 25)):
            age = random.uniform(0, 60)
            event = dict(user_id=user, tags=random.choices(names, weights)[0], reads=random.randint(1, 3),
                         seconds=random.randint(5, 90), saved=int(random.random() < .15), read_days=age, save_days=age)
            if not days or age <= days:
                history.append(event)
    return history, selected
