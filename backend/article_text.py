"""RSS와 HTML에서 읽은 기사 텍스트를 일반 문자열로 통일한다."""
import html
import re
import unicodedata


# 일부 RSS에서 XML 파싱 후 &만 빠진 코드가 한글이나 숫자 바로 뒤에 남는다.
# 짧은 이름은 영단어 안에서 매칭하지 않는다 (예: result;).
ENTITY = re.compile(
    r"&(?:#[0-9]{1,8}|#[xX][0-9a-fA-F]{1,8}|[a-zA-Z][a-zA-Z0-9]{1,31});"
)
BARE_ENTITY = re.compile(
    r"(?<![a-zA-Z&])(?:hellip|middot|quot|apos|lt|gt|amp|nbsp|lsquo|rsquo|ldquo|rdquo|"
    r"ndash|mdash|bull|times|copy|reg|trade|larr|rarr|uarr|darr|#(?:[0-9]{2,7}|[xX][0-9a-fA-F]{2,6}));"
)
SHARE_WIDGET = re.compile(
    r'(?:공유하기\s*)?<iframe\b[^>]*\bsrc=["\'][^"\']*/shareiframe\?[^>]*>\s*</iframe>',
    re.IGNORECASE,
)


def decode_entity(match):
    token = match.group().lstrip("&")
    if not token.startswith("#") and token not in html.entities.html5:
        return match.group()
    return html.unescape("&" + token)


def article_text(value):
    text = value or ""
    for _ in range(3):
        if ";" not in text:
            break
        decoded = ENTITY.sub(decode_entity, text)
        if decoded == text:
            break
        text = decoded
    if ";" in text:
        text = BARE_ENTITY.sub(decode_entity, text)
    if "<iframe" in text.lower():
        text = SHARE_WIDGET.sub("", text)
    text = text.replace("\xa0", " ").replace("\u200b", "").replace("\ufeff", "").replace("\u2060", "")
    return unicodedata.normalize("NFC", text)
