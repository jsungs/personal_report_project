import unittest

from backend.article_text import article_text


class ArticleTextTest(unittest.TestCase):
    def test_missing_ampersands(self):
        self.assertEqual(article_text("다시 보는 사건hellip;놀이"), "다시 보는 사건…놀이")
        self.assertEqual(article_text("quot;소년들quot;"), '"소년들"')
        self.assertEqual(article_text("생명middot;평화middot;환경"), "생명·평화·환경")
        self.assertEqual(article_text("lt;공업고 소년들 1gt;"), "<공업고 소년들 1>")

    def test_entities_and_plain_text(self):
        self.assertEqual(article_text("&amp;#8595; &#x2192; &nbsp; &amp;hellip;"), "↓ →   …")
        for value in ("R&D", "result; stamp; &notable;", "<전격시사>", "3 < 5", "A&B"):
            self.assertEqual(article_text(value), value)

    def test_share_widget(self):
        text = '본문\n공유하기\n<iframe src="https://example.org/shareiframe?idx=1"></iframe>'
        self.assertEqual(article_text(text).strip(), "본문")
