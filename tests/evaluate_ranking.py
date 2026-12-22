"""Offline topic retrieval proxy. Reads the public feed only, never private activity."""
from collections import Counter
from datetime import datetime
from math import log2
from pathlib import Path
from statistics import mean
import json
import sys
from urllib.request import urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from recommend import rank


def evaluate(feed, with_tags):
    # Newest 30% are candidates. Hide their labels and reserve them only for evaluation.
    split = int(len(feed) * .3)
    candidates, past = feed[:split], feed[split:]
    topics = Counter(t for a in past for t in a['tags'])
    truth = {a['id']: a['tags'] for a in candidates}
    now = datetime.fromisoformat(feed[0]['publishedAt'])
    results = []
    for tag in sorted(topics):
        positives = sum(tag in tags for tags in truth.values())
        if topics[tag] < 5 or positives < 3:
            continue
        seeds = [a for a in past if tag in a['tags']][:3]
        history = [dict(article_id=a['id'], category=a['category'], reads=1, seconds=45,
                        read_days=1, saved=i == 0, save_days=1) for i, a in enumerate(seeds)]
        rows = [dict(a, published=datetime.fromisoformat(a['publishedAt']),
                     tags=[] if a['id'] in truth else a['tags']) for a in feed]
        rank(rows, [tag] if with_tags else [], history, [], now)
        ranked = sorted(rows[:split], key=lambda a: -a['score'])
        def metrics(order):
            hits = [int(tag in truth[a['id']]) for a in order[:5]]
            ideal = sum(1 / log2(i+2) for i in range(min(positives, 5)))
            dcg = sum(hit / log2(i+2) for i, hit in enumerate(hits))
            return sum(hits)/5, dcg/ideal
        results.append((*metrics(candidates), *metrics(ranked)))
    if not results:
        raise ValueError('Not enough labelled articles for this evaluation')
    print(f'with_tags={with_tags}, articles={len(feed)}, candidates={split}, topics={len(results)}')
    print('P@5 and nDCG@5 (latest, model):', [round(mean(col), 4) for col in zip(*results)])


if __name__ == '__main__':
    with urlopen('http://localhost:8081/api/news', timeout=10) as response:
        articles = json.load(response)
    evaluate(articles, True)
    evaluate(articles, False)
