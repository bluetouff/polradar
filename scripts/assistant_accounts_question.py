"""Recognise a single public-balance lookup for an explicitly dated publication."""

from datetime import date
import re
import unicodedata


_YEAR = r"(?:19|20)[0-9]{2}"
_MONTHS = (
    "janvier", "fevrier", "mars", "avril", "mai", "juin",
    "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
)
_DATE = (
    rf"(?:(?P<day>[0-9]{{1,2}})(?:er)? )?(?P<month>{'|'.join(_MONTHS)}) (?P<edition>{_YEAR})"
    rf"|(?P<iso_year>{_YEAR})-(?P<iso_month>[0-9]{{2}})(?:-(?P<iso_day>[0-9]{{2}}))?"
)
_UNIT = re.compile(r"\bpoints? (?:de pib|de produit interieur brut)\b")
_BALANCE = re.compile(
    r"\bsolde(?: signe)? (?:public|des administrations publiques|des comptes publics)"
    r"(?: (?:francais(?:es)?|en france))?(?: annuel)?"
    rf" (?:(?:en|pour|de) |(?:de |pour |au titre de )?l[' ](?:exercice|annee) )?(?P<year>{_YEAR})(?![\w-])"
)
_PUBLICATION = re.compile(
    r"\b(?:comptes(?: publics| nationaux| de reference)? (?:parus|publies|diffuses)"
    r"(?: (?:en|le|du))?|publication(?: des comptes(?: publics| nationaux| de reference)?)?"
    r"(?: (?:en|le|du))?) (?:"
    + _DATE
    + r")(?![\w-])"
)
# Any subject, second measure or condition left outside the recognised spans
# belongs to the regular client. The remaining words can only frame the query.
_FRAME_WORDS = set(
    "a affiche article aux combien comptes dans d de des dites donne donnez du en est "
    "figure figurait figurant france indique indiquee indiquez insee il l la le les moi "
    "montant paru parus pour publie publiee publies qu quel quelle s selon eleve tel "
    "telle tire titre un une valeur vaut".split()
)


def _publication_date(match):
    if match["edition"]:
        year = int(match["edition"])
        month = _MONTHS.index(match["month"]) + 1
        day = match["day"]
    else:
        year = int(match["iso_year"])
        month = int(match["iso_month"])
        day = match["iso_day"]
    try:
        checked = date(year, month, 1 if day is None else int(day))
    except ValueError:
        return None
    return checked.isoformat()[:7] if day is None else checked.isoformat()


def public_balance_request(question: str) -> tuple[int, str] | None:
    """Return (accounting year, publication month or day) for this lookup."""
    folded = unicodedata.normalize("NFKD", question.casefold().replace("’", "'"))
    text = " ".join("".join(c for c in folded if not unicodedata.combining(c)).split())
    if text.count("?") > 1 or ";" in text:
        return None
    balance, publication, unit = (
        list(pattern.finditer(text)) for pattern in (_BALANCE, _PUBLICATION, _UNIT)
    )
    if any(len(matches) != 1 for matches in (balance, publication, unit)):
        return None
    framing = _UNIT.sub(" ", _PUBLICATION.sub(" ", _BALANCE.sub(" ", text)))
    framing = re.sub(r"\bd[' ]apres\b", " ", framing)
    if set(re.findall(r"\w+", framing)) - _FRAME_WORDS:
        return None
    edition = _publication_date(publication[0])
    year = int(balance[0]["year"])
    if edition is None or int(edition[:4]) < year:
        return None
    return year, edition
