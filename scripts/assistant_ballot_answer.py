"""Resolve a single numbered parliamentary fact using its published citation."""

import json
import re
from urllib.parse import urlsplit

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
    # Keep qualifications in the ordinary documentary path.
    if (fact.get("etatPreuve") or fact.get("condition") or fact.get("base")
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
    return {"statut": "documente", "faits": [{"valeur": value, "citations": [source]}]}


def exact_ballot_answer(question, endpoint, site_revision, rpc):
    """Return a structured answer and its real tool call when fully resolved."""
    if not _is_atomic_request(question):
        return None
    tool = "polradar_answer"
    arguments = {"question": question, "expectedRevision": site_revision}
    try:
        result = rpc("tools/call", {"name": tool, "arguments": arguments}, endpoint=endpoint)
        envelope = result["structuredContent"]
        if envelope.get("revisionDuSite") != site_revision or result.get("isError"):
            return None
        answer = _single_documented_fact(envelope.get("donnees"), question)
        if answer is None:
            return None
        call = {
            "tool": tool, "arguments": arguments, "envelope": envelope, "error": False,
            "result_bytes": len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()),
        }
        return answer, [call]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
