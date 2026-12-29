"""Bounded CPU-only ranking for small servers."""
from collections import Counter
from math import log
import os
import re
from recommend import terms, normalize, similarity

ENABLED = os.getenv("MEWS_LIGHTWEIGHT") == "1"


def vectors(texts):
    counts = [Counter(terms(s)) for s in texts]
    df = Counter(k for row in counts for k in row)
    return [normalize({k: (1 + log(v)) * (1 + log((len(texts)+1)/(df[k]+1)))
                       for k, v in row.items()}) for row in counts]


def extract(title, rows):
    """TF-IDF cosine graph, damped PageRank and redundancy-aware selection."""
    rows = rows[:64]
    head, *docs = vectors([title or "", *rows])
    n = len(docs)
    graph = [[similarity(a, b) if i != j else 0 for j,b in enumerate(docs)]
             for i,a in enumerate(docs)]
    totals = [sum(row) for row in graph]
    ranks = [1/n] * n
    for _ in range(15):
        base = (.15 + .85 * sum(v for v,t in zip(ranks, totals) if not t)) / n
        ranks = [base + .85 * sum(w * v / t for w,v,t in zip(row,ranks,totals) if t)
                 for row in graph]
    peak = max(ranks)
    weights = [.30 * ranks[i]/peak + .25 * similarity(head,docs[i])
               + .20 * sum(sorted(docs[i].values(),reverse=True)[:5])/5**.5
               + .10/(1+i) + .10 * bool(re.search(r"[0-9]", s))
               + .05 * (25 <= len(s) <= 180 and s.endswith(("다.", "요.", ".")))
               for i,s in enumerate(rows)]
    selected = []
    for _ in range(3):
        choices = [(v - .45 * max((graph[i][j] for j in selected), default=0), -i)
                   for i,v in enumerate(weights) if i not in selected
                   and all(graph[i][j] < .88 for j in selected)]
        if not choices:
            break
        selected.append(-max(choices)[1])
    return [rows[i] for i in sorted(selected)]


def infer_tags(title, intro, tags):
    query, *labels = vectors([(title or "")+" "+(intro or ""),
                               *[t["name"]+" "+(t["description"] or "") for t in tags]])
    results = sorted(((similarity(query, doc), tag["id"]) for tag,doc in zip(tags,labels)),
                     reverse=True)
    return [(key,"tfidf",score) for score,key in results[:2] if score >= .28]
