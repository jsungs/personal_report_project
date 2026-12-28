from datetime import datetime
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from recommend import rank, weights_for, recommended_items


class RecommendationTests(unittest.TestCase):
    def scored(self, seconds=0, completion=0, saved=0, hidden=()):
        now = datetime(2026,12,28)
        rows = [dict(id=i, title=title, summary='', published=now, category='경제', tags=[tag])
                for i,(title,tag) in enumerate([
                    ('반도체 산업 지원 방안 논의','반도체'),
                    ('반도체 수출 증가와 투자 확대','반도체'),
                    ('반도체 수출 증가와 투자 확대 속보','반도체'),
                    ('농산물 유통 가격 전망','농업')],1)]
        history = [dict(article_id=1, category='경제', tags='반도체', reads=1, seconds=seconds,
                        completion=completion, saved=saved, read_days=0,save_days=0)]
        rank(rows,['반도체'],history,[],now,hidden)
        return rows

    def test_signals(self):
        self.assertEqual(sum(weights_for([]).values()),100)
        base=self.scored()[1]['interest']
        for rows in (self.scored(seconds=90),self.scored(completion=100),self.scored(saved=1)):
            self.assertGreater(rows[1]['interest'],base)
            self.assertLessEqual(rows[1]['interest'],100)

    def test_duplicate_and_hidden(self):
        rows=self.scored(seconds=60)
        shown={a['id'] for a in recommended_items(rows)}
        self.assertEqual(len(shown & {2,3}),1)
        rejected=self.scored(seconds=60,hidden={2})
        self.assertNotIn(2,{a['id'] for a in recommended_items(rejected)})
        self.assertLess(rejected[2]['interest'],rows[2]['interest'])
