"""Tag interest aggregation. Runs without a database: python tests/tag_interest.py"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from recommend import tag_interest
from trends import sample_history


def event(user, tags, reads=0, seconds=0, saved=0, read_days=0, save_days=0):
    return dict(user_id=user, tags=tags, reads=reads, seconds=seconds, saved=saved,
                read_days=read_days, save_days=save_days)


members, rows = tag_interest([
    event(1, 'A|B', reads=1, seconds=45),              # 1.3 split over two tags
    event(1, 'A', reads=1, seconds=90, read_days=7),   # 2.3 halved after a week
    event(1, 'C', saved=1, save_days=21),              # 3 halved after three weeks
    event(1, None, reads=4, seconds=90),               # untagged
    *[event(2, 'B', reads=3, seconds=90, saved=1)] * 30,   # a heavy reader still counts once
    event(3, 'D', saved=1), event(3, 'D', saved=1),    # fewer than three articles
])
shares = {r['tag']: r['share'] for r in rows}
assert members == 2 and [r['tag'] for r in rows] == ['B', 'A', 'C'], rows
assert shares == {'A': round(1.8 / 3.95 * 50, 2), 'B': round(.65 / 3.95 * 50 + 50, 2), 'C': round(1.5 / 3.95 * 50, 2)}
a = rows[1]
assert (a['members'], a['reads'], a['seconds'], a['saves']) == (1, 2, 135, 0)
assert rows[0]['members'] == 2 and abs(sum(shares.values()) - 100) < .05
assert tag_interest([]) == (0, [])
history, selected = sample_history(30)
members, sample = tag_interest(history)
assert (members, sample) == tag_interest(sample_history(30)[0]) and sum(selected.values()) > 0
assert members > 30 and abs(sum(r['share'] for r in sample) - 100) < .1
assert len(sample_history(7)[0]) < len(history) < len(sample_history(0)[0])
print('PASS tag interest weights, decay, tag split and per-member shares')
