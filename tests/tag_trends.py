"""Tag trend calculation. Runs without a database: python tests/tag_trends.py"""
from datetime import date, timedelta
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from trends import sample_rows, tag_trends, window_start

end = date(2026, 12, 23)
rows, number = [], 0


def add(ago, count, *tags):
    global number
    for _ in range(count):
        number += 1
        rows.extend(dict(id=number, day=end - timedelta(days=ago), tag=t) for t in (tags or (None,)))


add(0, 30, 'A', 'B')
add(0, 10)              # untagged articles count toward the total only
add(8, 10, 'A')
add(8, 30, 'C')
add(20, 5, 'C')         # too few articles for a share
result = tag_trends(rows, end)
series = {s['tag']: s for s in result['series']}
assert len(result['dates']) == 30 and result['dates'][-1] == '2026-12-23'
assert result['totals'][-1] == 40
assert series['A']['values'][-1] == 75.0 and series['A']['articles'] == 40
assert series['C']['values'][-1] == 0.0
assert series['C']['values'][-9] == 75.0
assert series['C']['values'][-21] is None and series['A']['values'][-4] is None
assert [(r['tag'], r['share'], r['previous'], r['change']) for r in result['rising']] == \
    [('B', 75.0, 0.0, 75.0), ('A', 75.0, 25.0, 50.0)]
assert window_start(end) == date(2026, 11, 22)

# Shares pool article counts over three days instead of averaging daily percentages.
pooled = tag_trends([dict(id=i, day=end if i < 90 else end - timedelta(days=1), tag='A' if i < 9 or i >= 90 else None)
                     for i in range(100)], end)
assert pooled['series'][0]['values'][-1] == 19.0
assert pooled['rising'] == [] and not pooled['comparable']

for sample in ([], [dict(id=1, day=end, tag=None)]):
    empty = tag_trends(sample, end)
    assert empty['series'] == [] and empty['rising'] == [] and len(empty['dates']) == 30
sample = tag_trends(sample_rows(end), end)
assert sample == tag_trends(sample_rows(end), end) and len(sample['series']) == 5
assert {r['tag'] for r in sample['rising'][:2]} == {'AI·IT·플랫폼', '반도체·전자'} and all(v is not None for s in sample['series'] for v in s['values'])
print('PASS tag trend shares, smoothing, gaps and rising tags')
