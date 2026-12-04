"""Recognise explicit ballot references in user questions and client calls."""

import re
import unicodedata
from typing import NamedTuple


_NUMBER = r"[1-9][0-9]{0,5}"
_MARKER = r"(?:n(?:[°ºo]|\.)|num[ée]ro)"
_NUMBERED = re.compile(
    rf"\b(?:scrutin\s+(?:{_MARKER}\s*)?|vote\s+{_MARKER}\s*)(?P<number>{_NUMBER})(?![\w-])",
    re.IGNORECASE,
)
_CONTINUATION = re.compile(rf"\s*(?:[,/&–—-]|\b(?:et|ou|à)\b)\s*(?:{_MARKER}\s*)?[0-9]", re.IGNORECASE)
_IDENTIFIERS = (
    ("assemblee", re.compile(rf"\bVTANR5L(?P<edition>15|16|17)V(?P<number>{_NUMBER})(?![\w-])", re.IGNORECASE)),
    ("senat", re.compile(rf"\bsenat-(?P<edition>[0-9]{{4}})-(?P<number>{_NUMBER})(?![\w-])", re.IGNORECASE)),
    ("parlement-europeen", re.compile(r"\bMTG-PL-(?P<edition>[0-9]{4}-[0-9]{2}-[0-9]{2})-DEC-(?P<number>[1-9][0-9]{0,7})(?![\w-])", re.IGNORECASE)),
)
_INSTITUTIONS = (
    ("assemblee", re.compile(r"\bassembl[ée]e(?:\s+nationale)?\b", re.IGNORECASE)),
    ("senat", re.compile(r"\bs[ée]nat\b", re.IGNORECASE)),
    ("parlement-europeen", re.compile(r"\bparlement\s+europ[ée]en\b", re.IGNORECASE)),
)
_LEGISLATURE = re.compile(r"\b([1-9][0-9]?)\s*(?:e|ème)?\s+l[ée]gislature\b", re.IGNORECASE)


class _Ballot(NamedTuple):
    number: str
    institution: str
    edition: str = ""


def _official_id(record_id):
    for institution, pattern in _IDENTIFIERS:
        if match := pattern.fullmatch(record_id):
            return _Ballot(match["number"], institution, match["edition"])
    return None


def _one_ballot(text):
    text = unicodedata.normalize("NFC", text).replace("ᵉ", "e")
    official = {
        _Ballot(match["number"], institution, match["edition"])
        for institution, pattern in _IDENTIFIERS for match in pattern.finditer(text)
    }
    numbered = list(_NUMBERED.finditer(text))
    if len(official) > 1 or any(_CONTINUATION.match(text, match.end()) for match in numbered):
        return None
    numbers = {match["number"] for match in numbered} | {ref.number for ref in official}
    if len(numbers) != 1:
        return None
    institutions = {name for name, pattern in _INSTITUTIONS if pattern.search(text)}
    institutions.update(ref.institution for ref in official)
    if len(institutions) > 1:
        return None
    institution = next(iter(institutions), "assemblee")
    editions = {ref.edition for ref in official}
    if institution == "assemblee":
        editions.update(_LEGISLATURE.findall(text))
    if len(editions) > 1:
        return None
    return _Ballot(numbers.pop(), institution, next(iter(editions), ""))


def has_explicit_ballot(question):
    """Whether the question contains a single explicit ballot reference."""
    return _one_ballot(question) is not None


def matches_ballot(question, record_id):
    """Whether an official ballot identifier matches the question's reference."""
    asked = _one_ballot(question)
    result = _official_id(record_id) if isinstance(record_id, str) else None
    return bool(asked and result and asked.number == result.number
                and asked.institution == result.institution
                and (not asked.edition or asked.edition == result.edition))
