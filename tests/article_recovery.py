"""Run in the backend image without live services."""
import json
import unittest
from unittest.mock import patch, Mock
from bs4 import BeautifulSoup
from crawler import find_body,process_item
import llm

URL = "https://www.chosun.com/news/item/"
TEXT = "이번 주 지역 행사 계획과 주민들의 다양한 의견을 정리한 기사입니다. " * 6


def story(code="0", path="/news/item/"):
    payload = dict(type='story',canonical_url=path,content_restrictions=dict(content_code=code),
                   content_elements=[dict(type='image',content='ignore'),
                                     dict(type='text',content='<p>'+TEXT+'</p>'),
                                     dict(type='text',content='마지막 문장입니다.')])
    js = 'Fusion.globalContent = '+json.dumps(payload)+';Fusion.contentCache={};'
    return BeautifulSoup('<script id="fusion-metadata">'+js+'</script>',"html.parser")


class Recovery(unittest.TestCase):
    def test_public_body(self):
        self.assertEqual(find_body(story(),'조선일보',URL),TEXT.strip()+'\n\n마지막 문장입니다.')
        self.assertIsNone(find_body(story(code="premium"),'조선일보',URL))
        self.assertIsNone(find_body(story(path="/other/"),'조선일보',URL))
        html=BeautifulSoup('<article>'+TEXT+'</article>',"html.parser")
        self.assertEqual(find_body(html,'동아일보',URL),TEXT.strip())

    @patch("crawler.time.sleep")
    @patch("crawler.execute")
    @patch("crawler.get_body",return_value=('',False))
    def test_skip_failed(self,fetch,execute,sleep):
        process_item({'title':'제목','url':URL},Mock())
        execute.assert_not_called()

    @patch.object(llm, 'summary_client')
    def test_mixed_translation(self, client):
        def answer(content):
            return Mock(choices=[Mock(finish_reason="stop", message=Mock(content=content))])
        api = client.with_options.return_value.chat.completions.create
        api.side_effect = [answer("today는 좋은 하루입니다."), answer("오늘은 좋은 하루입니다.")]
        self.assertEqual(llm.translate_to_korean("Good day"), "오늘은 좋은 하루입니다.")
        self.assertIn("today는", api.call_args.kwargs["messages"][-1]["content"])

    @patch.dict('os.environ',TRANSLATION_FALLBACK_MODEL='spare')
    @patch.object(llm,'TRANSLATION_MODEL','primary')
    @patch.object(llm,'summary_client')
    def test_translation(self,client):
        reply=Mock()
        reply.choices=[Mock(finish_reason='stop')]
        reply.choices[0].message.content='기분 좋은 하루입니다.'
        api=client.with_options.return_value.chat.completions.create
        api.side_effect=[llm.APIError('missing',Mock(),body=None),reply]
        self.assertEqual(llm.translate_to_korean('Nice day'),'기분 좋은 하루입니다.')
        self.assertEqual([x.kwargs['model'] for x in api.call_args_list],['primary','spare'])


if __name__=='__main__':
    unittest.main()
