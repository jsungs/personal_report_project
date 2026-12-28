"""TF-IDF content model and a recency-weighted member profile. No external inference."""
from collections import Counter, defaultdict
from functools import lru_cache
from math import log, sqrt
import re

MODEL = 'TF-IDF + KNN v2 (k=5)'
NEIGHBORS = 5


def weights_for(selected):
    return dict(dwell=25, completion=20, saves=20, explicit=15, neighbors=10, category=10)


def distinct(rows):
    # High overlap of content words in headlines. Exact titles always match.
    titles, index, accepted = set(), defaultdict(list), []
    for row in rows:
        title = re.sub(r'\[[^]]*\]', '', row['title']).strip().lower()
        words = set(re.findall(r'[가-힣a-z0-9]{2,}', title))
        if title in titles or (len(words) >= 4 and any(
            len(words & other) >= .75 * len(words | other)
            for w in words for other in index[w])):
            row['duplicate'] = True
            continue
        titles.add(title)
        for w in words:
            index[w].append(words)
        accepted.append(row)
    return accepted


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
            if h['reads'] else 0) + h.get('completion',0) / 100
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


def rank(rows, selected, history, choices, now, hidden=()):
    """Annotate the newest-first feed without changing its order."""
    weights = weights_for(selected)
    docs = tuple((r['id'], r['title'], r['summary'] or '', tuple(r['tags'])) for r in rows)
    vectors, prototypes = fit(docs)
    categories, recent = Counter(), Counter()
    profiles = {key: Counter() for key in ('dwell','completion','saves')}
    tag_signals = {key: Counter() for key in profiles}
    negative = Counter()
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
            tags = by_id[aid]['tags']
        else:
            tags = h['tags'].split('|') if h['tags'] else []
        if weight > 0:
            samples.append((aid, vectors.get(aid, {}), h['category'], set(tags), min(1, weight / 2)))
        recent[h['category']] += weight * 2 ** (-min(h['read_days'] if h['reads'] else 999,
                                                           h['save_days'] if h['saved'] else 999)/2)
        signals = dict(dwell=min(1,h['seconds']/90)*2**(-h['read_days']/7),
                       completion=h.get('completion',0)/100*2**(-h['read_days']/7),
                       saves=h['saved']*2**(-h['save_days']/21))
        for key, value in signals.items():
            if value:
                add(profiles[key], vectors.get(aid,{}), value)
                for tag in tags:
                    tag_signals[key][tag] += value
    for aid in hidden:
        negative.update(by_id.get(aid,{}).get('tags',[]))
    for choice in choices:
        categories[choice['category']] += min(3, choice['strength']) * .75
    category_scale = max(2, max(categories.values(), default=0))
    recent_scale = max(1, max(recent.values(),default=0))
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
        category = .65*recent[row['category']]/recent_scale + .35*categories[row['category']]/category_scale
        features = dict(explicit=explicit,category=category,
                        neighbors=neighbor_score(aid, vector, row['category'], set(tags), samples, postings))
        for key,profile in profiles.items():
            evidence = max((tag_signals[key][t] for t in tags), default=0)
            features[key] = min(1, .6*similarity(vector,profile) + .4*evidence)
        parts = {k: weights[k]*v for k,v in features.items()}
        penalty = min(0.85, sum(negative[t] for t in tags)*.25)
        personal = sum(parts.values())*(1-penalty)
        hours = max(0,(now-row['published']).total_seconds()/3600)
        score = (personal + 2**(-hours/24)) * (.18 if aid in seen else 1)
        reasons = dict(explicit='관심 태그 · ' + ', '.join(matches) if matches else '관심 태그와 유사한 내용',
                       neighbors='선호 기사와 유사한 내용·분야·태그', dwell='오래 읽은 기사와 유사',
                       completion='깊이 읽은 주제', saves='북마크한 주제',category='관심 분야 · '+row['category'])
        reason = reasons[max(parts,key=parts.get)] if personal >= 1 else '최신 기사'
        row['hidden'] = aid in hidden
        row.update(score=round(score, 4), reason=reason, read=aid in seen,
                   personal=bool(matches or personal >= 2), model=MODEL,
                   interest=round(personal, 2), neighborScore=round(parts['neighbors'], 2),
                   categoryInterest=round(categories[row['category']], 3))
        del row['published']
    distinct(sorted((r for r in rows if not r['hidden']),key=lambda a:(a['read'],-a['interest'])))


def recommended_items(rows, limit=9):
    """Keep related articles first, then fill a sparse first page with recent news."""
    ranked = sorted((r for r in rows if not r.get('hidden') and not r.get('duplicate')), key=lambda a: -a['score'])
    relevant = [a for a in ranked if a['personal']]
    if len(relevant) < 9:
        relevant.extend([a for a in ranked if not a['personal']][:9-len(relevant)])
    relevant.sort(key=lambda a: a['read'])
    return relevant[:limit]
