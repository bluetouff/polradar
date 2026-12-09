"""Resolve a single numbered parliamentary fact using its published citation."""

import re
from urllib.parse import urlsplit

from assistant_document_calls import read_document
from assistant_question_refs import has_explicit_ballot, matches_ballot


def _is_atomic_request(question):
    return (
        has_explicit_ballot(question)
        and question.count("?") <= 1
        and not re.search(r";|\b(?:et|ou|puis|pourquoi|comment|compare[rz]?)\b", question, re.IGNORECASE)
    )


def _single_documented_fact(data, question):
    if (not isinstance(data, dict) or data.get("etat") != "documente"
            or data.get("intention") != "scrutin" or data.get("volets")
            or data.get("couverture", {}).get("total") != 1):
        return None
    results = data.get("resultats")
    if not isinstance(results, list) or len(results) != 1:
        return None
    result = results[0]
    if (not isinstance(result, dict) or result.get("statut") != "scrutin"
            or not matches_ballot(question, result.get("id", ""))):
        return None
    facts = result.get("chiffres")
    if not isinstance(facts, list) or len(facts) != 1 or not isinstance(facts[0], dict):
        return None
    fact = facts[0]
    value, source = fact.get("valeurCitable"), fact.get("urlSource")
    if (fact.get("etatPreuve") or fact.get("base")
            or not isinstance(value, str) or not re.fullmatch(r"[0-9][0-9\u202f ]{0,14}", value)
            or not isinstance(source, str) or not source or len(source) > 2048):
        return None
    url = urlsplit(source)
    if url.scheme != "https" or not url.hostname or url.username is not None or url.port is not None:
        return None
    source_id = fact.get("sourceId")
    if not source_id or not any(
        item.get("id") == source_id and item.get("url") == source
        for item in result.get("sources", []) if isinstance(item, dict)
    ):
        return None
    answer = {"statut": "documente", "faits": [{"valeur": value, "citations": [source]}]}
    condition = fact.get("condition")
    if data.get("motif") == "sujet_scrutin_incompatible":
        title = result.get("titre")
        if (source_id != result["id"] or not isinstance(title, str) or not title.strip()
                or not isinstance(condition, str) or not condition.strip()):
            return None
        answer["explication"] = f"L’intitulé officiel est « {title} ». {condition}"
    elif condition:
        return None
    return answer


def exact_ballot_answer(question, endpoint, site_revision, rpc):
    """Return a structured answer and its real tool call when fully resolved."""
    if not _is_atomic_request(question):
        return None
    call = read_document("polradar_answer", {"question": question}, endpoint, site_revision, rpc)
    if call is None:
        return None
    try:
        answer = _single_documented_fact(call["envelope"].get("donnees"), question)
    except (ValueError, TypeError, AttributeError):
        return None
    return (answer, [call]) if answer is not None else None
