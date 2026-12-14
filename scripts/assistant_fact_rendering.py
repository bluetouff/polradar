"""Render short answers using only facts and references observed by the client."""

import re
import unicodedata
from urllib.parse import urlsplit


_TOKENS = re.compile(r"\d+(?:[.,]\d+)?|[^\W\d_]+|[^\s]", re.UNICODE)
_SENTENCES = re.compile(r"(?<=[.!?;])\s+")
_QUALIFIER_OPENERS = {
    "après", "avant", "dans", "depuis", "dès", "durant", "en", "hors",
    "jusqu", "lors", "lorsque", "pendant", "pour", "sauf", "seulement",
    "si", "sous", "sur", "uniquement",
}
_NEGATION = {"aucun", "aucune", "interdit", "jamais", "ne", "non", "pas"}
_COORDINATION = {"et", "ou", "mais", "ni"}


def _fold(value):
    return " ".join(unicodedata.normalize("NFC", value).casefold().split())


def _is_https(value):
    if not isinstance(value, str) or re.search(r"[\x00-\x20\x7f\\]", value):
        return False
    try:
        address = urlsplit(value)
        return (
            address.scheme == "https"
            and bool(address.hostname)
            and address.username is None
            and address.port is None
        )
    except ValueError:
        return False


def citation_context(document):
    """Use turn-local references for source URLs in a structured MCP answer."""
    aliases = {}

    def collect(node):
        if isinstance(node, dict):
            source = node.get("urlSource")
            if _is_https(source) and not node.get("etatPreuve"):
                aliases.setdefault(source, f"cite-{len(aliases) + 1}")
            for value in node.values():
                collect(value)
        elif isinstance(node, list):
            for value in node:
                collect(value)

    def replace(node):
        if isinstance(node, dict):
            return {key: replace(value) for key, value in node.items()}
        if isinstance(node, list):
            return [replace(value) for value in node]
        return aliases.get(node, node) if isinstance(node, str) else node

    collect(document)
    context = replace(document) if aliases else document
    return context, {ref: url for url, ref in aliases.items()}


def _same_document(citation, source):
    # An unanchored citation can identify the selected source. A different
    # fragment on the same document can be evidence for a different fact.
    return citation == source or citation == source.split("#", 1)[0]


def _is_attested_qualifier(qualifier, condition, parenthesized):
    qualifier = _TOKENS.findall(qualifier.rstrip(" .!?;"))
    if len(qualifier) < 2:
        return False
    opening = qualifier[0] in _QUALIFIER_OPENERS or qualifier[:2] == ["à", "compter"]
    for sentence in _SENTENCES.split(_fold(condition)):
        words = _TOKENS.findall(sentence.rstrip(" .!?;"))
        if parenthesized and qualifier == words:
            return True
        if opening and words[-len(qualifier):] == qualifier:
            context = words[:-len(qualifier)]
            if not _NEGATION.intersection(context) and (not context or context[-1] not in _COORDINATION):
                return True
    return False


def _value_with_qualifier(value, proof_value, condition):
    if not isinstance(condition, str) or not condition:
        return False
    folded = _fold(value).rstrip(".")
    extra = folded.removeprefix(_fold(proof_value))
    if extra == folded or not extra.startswith((" ", "(", ",", "–", "—")):
        return False
    extra = extra.lstrip(" ,–—")
    parenthesized = extra.startswith("(") and extra.endswith(")")
    qualifier = extra[1:-1] if parenthesized else extra
    return _is_attested_qualifier(qualifier, condition, parenthesized)


def _answers(calls):
    for call in calls:
        if call.get("error") or call.get("tool") != "polradar_answer":
            continue
        envelope = call.get("envelope")
        if isinstance(envelope, dict) and isinstance(envelope.get("donnees"), dict):
            yield envelope["donnees"]


def _facts(answers):
    for answer in answers:
        for item in answer.get("resultats") or []:
            reading_links = {
                link for key in ("url", "urlVersion") if _is_https(link := item.get(key))
                and urlsplit(link).hostname == "polradar.fr"
            }
            for proof in item.get("chiffres") or []:
                value, source = proof.get("valeurCitable"), proof.get("urlSource")
                if isinstance(value, str) and value.strip() and _is_https(source) and not proof.get("etatPreuve"):
                    yield value, source, proof.get("condition"), reading_links


def _absences(answers):
    for answer in answers:
        for part in [answer, *(answer.get("volets") or [])]:
            absence = part.get("absence")
            if not isinstance(absence, dict):
                continue
            value, source = absence.get("valeur"), absence.get("urlSource")
            if isinstance(value, str) and value.strip() and _is_https(source):
                coverage = part.get("couverture") or {}
                yield value, source, coverage.get("url")


def _render_fact(fact, proofs):
    value, citations = fact["valeur"], fact["citations"]
    candidates = set()
    for proof_value, source, condition, reading_links in proofs:
        original = [_same_document(citation, source) for citation in citations]
        if not any(original) or not all(
            matching or citation in reading_links for matching, citation in zip(original, citations, strict=True)
        ):
            continue
        if _fold(value) == _fold(proof_value):
            if all(original) and (source in citations or not re.fullmatch(r"page=[1-9][0-9]{0,3}", urlsplit(source).fragment)):
                return fact
            candidates.add((proof_value, source))
        elif _value_with_qualifier(value, proof_value, condition):
            candidates.add((proof_value, source))
    if len(candidates) == 1:
        short, source = next(iter(candidates))
        return {"valeur": short, "citations": [source]}
    return fact


def _render_absence(fact, proofs):
    value, citations = fact["valeur"], fact["citations"]
    sources = {
        source for proof_value, source, coverage in proofs
        if _fold(value) == _fold(proof_value)
        and citations
        and all(_same_document(citation, source) or citation == coverage for citation in citations)
    }
    if len(sources) == 1:
        return {"valeur": value, "citations": [next(iter(sources))]}
    return fact


def _requested_duel_score(question, answers, facts):
    """Keep only an explicitly requested score when both sides were returned."""
    if len(answers) != 1 or len(facts) != 2 or answers[0].get("intention") != "sondage" or answers[0].get("etat") != "documente":
        return facts
    rows = answers[0].get("resultats") or []
    if len(rows) != 1 or not rows[0].get("titre", "").startswith("Second tour"):
        return facts
    part = _fold(question).rstrip(" ?.")
    match = re.search(r"\b(?:à combien est|combien obtient|quel est le score de) ([\w ’'-]+?) (?:contre|face à) ([\w ’'-]+)$", part)
    if not match or re.search(r"\b(?:les deux|respectivement|scores|écart|duel entre|et (?:à combien|combien|quel|quelle|quels|quelles))\b", part):
        return facts
    def names(label):
        full = _fold(label)
        return {full, full.partition(" ")[2]} - {""}

    scores = [p for p in rows[0].get("chiffres") or []
              if p.get("unite") == "%" and not p.get("etatPreuve") and _is_https(p.get("urlSource"))]
    if len(scores) != 2:
        return facts
    selected = [s for s in scores if match[1] in names(s.get("libelle", ""))]
    opponent = [s for s in scores if match[2] in names(s.get("libelle", ""))]
    if len(selected) != 1 or len(opponent) != 1 or selected == opponent:
        return facts
    # Both submitted values and their sources must be present in the same row.
    aligned = []
    for score in (selected[0], opponent[0]):
        exact = [f for f in facts if f["valeur"] == score.get("valeurCitable") and f["citations"] == [score["urlSource"]]]
        if len(exact) != 1:
            return facts
        aligned.append(exact[0])
    return aligned[:1] if aligned[0] != aligned[1] else facts


def render_answer(answer, calls, *, question=""):
    """Keep the selected facts and render their uniquely attested value or source."""
    answers = list(_answers(calls))
    status = answer["statut"]
    render, proofs = (
        (_render_absence, list(_absences(answers))) if status == "indisponible"
        else (_render_fact, list(_facts(answers)))
    )
    facts = []
    for fact in answer["faits"]:
        rendered = render(fact, proofs)
        facts.append({"valeur": rendered["valeur"], "citations": list(rendered["citations"])})
    if status == "documente" and question:
        facts = _requested_duel_score(question, answers, facts)
    return {"statut": status, "faits": facts}
