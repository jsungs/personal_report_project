"""TF-IDF content model and a recency-weighted member profile. No external inference."""
from collections import Counter, defaultdict
from functools import lru_cache
from math import log, sqrt
import re

MODEL = 'TF-IDF + KNN (k=5)'
NEIGHBORS = 5


def weights_for(selected):
    if selected:
        return {'explicit': 44, 'content': 13, 'neighbors': 12, 'topics': 11, 'category': 8, 'fresh': 12}
    return {'explicit': 0, 'content': 20, 'neighbors': 16, 'topics': 14, 'category': 10, 'fresh': 8}


def terms(text):
    for word in re.findall(r'[가-힣]{2,}|[a-z][a-z0-9]{1,}', text.lower()):
        yield word
        if '가' <= word[0] <= '힣' and len(word) > 2:
            for i in range(len(word) - 1):
                yield word[i:i+2]


def normalize(vector):
    length = sqrt(sum(v*v for v in vector.values())) or 1
    return {key: value / length for key, value in vector.items()}


def add(target, vector, weight):
    for term, value in vector.items():
        target[term] += weight * value


def similarity(vector, profile):
    return sum(value * profile.get(term, 0) for term, value in vector.items())


@lru_cache(maxsize=2)
def fit(documents):
    """Cache only public features. Edits to text or tags invalidate the corpus key."""
    counts, df = {}, Counter()
    for aid, title, summary, tags in documents:
        tf = Counter(terms(title))
        tf.update(tf.copy())
        tf.update(terms(summary[:400]))
        counts[aid] = tf
        df.update(tf.keys())
    vectors, prototypes = {}, defaultdict(Counter)
    for aid, _, _, tags in documents:
        vector = normalize({
            term: (1 + log(freq)) * (1 + log((1 + len(documents)) / (1 + df[term])))
            for term, freq in counts[aid].items()
        })
        vectors[aid] = vector
        for tag in tags:
            add(prototypes[tag], vector, 1 / len(tags))
    return vectors, {tag: normalize(v) for tag, v in prototypes.items()}


def neighbor_score(aid, vector, category, tags, samples, postings):
    """Weighted nearest-neighbor regression on past interactions, excluding self."""
    if not samples:
        return 0
    nearest = []
    similarities = defaultdict(float)
    for term, value in vector.items():
        for other, feature in postings.get(term, ()):
            similarities[other] += value * feature
    for other, _, section, labels, strength in samples:
        if other == aid:
            continue
        overlap = len(tags & labels) / max(1, len(tags | labels))
        distance_score = (.55 * similarities[other] + .30 * overlap
                          + .15 * (section == category))
        if distance_score > 0:
            nearest.append((distance_score, strength))
    best = sorted(nearest, reverse=True)[:NEIGHBORS]
    total = sum(sim for sim, _ in best)
    return sum(sim * sim * strength for sim, strength in best) / (total or 1)


def behavior_weight(h):
    """One member's interest in one article, with recency decay."""
    # Short opens carry little evidence. Saturate dwell time and repeat visits.
    read = (0.3 + min(h['seconds'], 90) / 45 + min(h['reads'] - 1, 3) * .25
            if h['reads'] else 0)
    return read * 2 ** (-h['read_days'] / 7) + 3 * h['saved'] * 2 ** (-h['save_days'] / 21)


MIN_READS = 3   # members with fewer tagged articles are left out of the ranking


def tag_interest(history):
    """Average each member's own tag shares, so heavy readers count as one person.
    An article's weight is split over its tags. Returns (members counted, ranked rows)."""
    events = defaultdict(list)
    for h in history:
        weight = behavior_weight(h)
        if weight > 0 and h['tags']:
            events[h['user_id']].append((h, h['tags'].split('|'), weight))
    events = {uid: rows for uid, rows in events.items() if len(rows) >= MIN_READS}
    stats = {}
    for uid, rows in events.items():
        total = sum(weight for _, _, weight in rows)
        for h, tags, weight in rows:
            for tag in tags:
                row = stats.setdefault(tag, dict(tag=tag, share=0, members=set(), reads=0, seconds=0, saves=0))
                row['share'] += weight / len(tags) / total / len(events) * 100
                row['members'].add(uid)
                row['reads'] += h['reads']
                row['seconds'] += h['seconds']
                row['saves'] += h['saved']
    ranked = sorted(stats.values(), key=lambda row: (-row['share'], row['tag']))
    return len(events), [dict(row, share=round(row['share'], 2), members=len(row['members'])) for row in ranked]


def rank(rows, selected, history, choices, now):
    """Annotate the newest-first feed without changing its order."""
    weights = weights_for(selected)
    docs = tuple((r['id'], r['title'], r['summary'] or '', tuple(r['tags'])) for r in rows)
    vectors, prototypes = fit(docs)
    content, topics, categories = Counter(), Counter(), Counter()
    by_id = {r['id']: r for r in rows}
    seen = set()
    samples = []
    for h in history:
        aid = h['article_id']
        if h['reads']:
            seen.add(aid)
        weight = behavior_weight(h)
        categories[h['category']] += weight
        if aid in by_id:
            add(content, vectors[aid], weight)
            tags = by_id[aid]['tags']
        else:
            tags = h['tags'].split('|') if h['tags'] else []
        if weight > 0:
            samples.append((aid, vectors.get(aid, {}), h['category'], set(tags), min(1, weight / 2)))
        for tag in tags:
            topics[tag] += weight / len(tags)
    for choice in choices:
        categories[choice['category']] += min(3, choice['strength']) * .75
    profile = normalize(content)
    category_scale = max(2, max(categories.values(), default=0))
    topic_scale = max(1, max(topics.values(), default=0))
    confidence = min(1, sum(categories.values()) / 3)
    samples = sorted(samples, key=lambda s: -s[-1])[:40]
    postings = defaultdict(list)
    for other, features, *_ in samples:
        for term, value in features.items():
            postings[term].append((other, value))
    for row in rows:
        aid, tags = row['id'], row['tags']
        vector = vectors[aid]
        matches = [tag for tag in selected if tag in tags]
        direct = min(1, .75 + .125 * (len(matches)-1)) if matches else 0
        # Infer similarity without assigning an unverified label to the article.
        inferred = max((similarity(vector, prototypes[tag]) for tag in selected
                        if tag in prototypes), default=0) if not tags else 0
        explicit = direct or min(.65, max(0, inferred - .06) * 3)
        similar = min(1, similarity(vector, profile) * 3) * confidence
        topic = max((topics[t] for t in tags), default=0) / topic_scale
        category = categories[row['category']] / category_scale
        hours = max(0, (now - row['published']).total_seconds() / 3600)
        features = dict(explicit=explicit, content=similar, topics=topic,
                        neighbors=neighbor_score(aid, vector, row['category'], set(tags), samples, postings),
                        category=category, fresh=2 ** (-hours / 24))
        parts = {k: weights[k] * v for k, v in features.items()}
        personal = sum(parts.values()) - parts['fresh']
        score = sum(parts.values()) * (.18 if aid in seen else 1)
        reasons = dict(explicit='관심 태그 · ' + ', '.join(matches) if matches else '관심 태그와 유사한 내용',
                       neighbors='선호 기사와 유사한 내용·분야·태그', content='읽거나 저장한 기사와 유사', topics='자주 읽거나 저장한 주제',
                       category='관심 분야 · ' + row['category'])
        reason = reasons[max(reasons, key=parts.get)] if personal >= 1 else '최신 기사'
        row.update(score=round(score, 4), reason=reason, read=aid in seen,
                   personal=bool(matches or personal >= 2), model=MODEL,
                   interest=round(personal, 2), neighborScore=round(parts['neighbors'], 2),
                   categoryInterest=round(categories[row['category']], 3))
        del row['published']


def recommended_items(rows, limit=9):
    """Keep related articles first, then fill a sparse first page with recent news."""
    ranked = sorted(rows, key=lambda a: -a['score'])
    relevant = [a for a in ranked if a['personal']]
    if len(relevant) < 9:
        relevant.extend([a for a in ranked if not a['personal']][:9-len(relevant)])
    relevant.sort(key=lambda a: a['read'])
    return relevant[:limit]
