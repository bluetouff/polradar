"""Read the published general-government balance for the requested edition."""

from datetime import date
from decimal import Decimal
import re
from urllib.parse import urlsplit

from assistant_accounts_question import public_balance_request
from assistant_document_calls import read_document


_COLLECTION = "simulation-budgetaire"
_REFERENCE_ACCOUNTS = "comptes-publics-reference"


def _balance_from_publication(data, year, release_period):
    if not isinstance(data, dict) or data.get("collection") != _COLLECTION:
        return None
    item = data.get("publication")
    if (not isinstance(item, dict) or item.get("id") != _REFERENCE_ACCOUNTS
            or item.get("year") != year or item.get("unit") != "% du PIB"):
        return None

    published = date.fromisoformat(item["date"]).isoformat()
    publication_key = published[:7] if len(release_period) == 7 else published
    if publication_key != release_period:
        return None

    balance = item["values"].get("balance")
    source = item["source"].get("url")
    if type(balance) not in (int, float) or not isinstance(source, str):
        return None
    if len(source) > 2048 or re.search(r"[\x00-\x20\x7f\\]", source):
        return None
    url = urlsplit(source)
    if url.scheme != "https" or not url.hostname or url.username is not None or url.port is not None:
        return None
    value = Decimal(str(balance))
    if not value.is_finite():
        return None
    # The published ratio already uses GDP as denominator and 100 as scale.
    # A signed balance in GDP points uses the same magnitude and precision.
    return {"statut": "documente", "faits": [{
        "valeur": f"{format(value, 'f').replace('.', ',')} points de PIB", "citations": [source],
    }]}


def exact_reference_balance(question, endpoint, site_revision, rpc):
    """Use the published accounts only when both requested dates match."""
    request = public_balance_request(question)
    if request is None:
        return None
    call = read_document(
        "polradar_donnees", {"collection": _COLLECTION, "id": _REFERENCE_ACCOUNTS},
        endpoint, site_revision, rpc,
    )
    if call is None or call["envelope"].get("sansResultat") is not False:
        return None
    try:
        answer = _balance_from_publication(call["envelope"].get("donnees"), *request)
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    return (answer, [call]) if answer is not None else None
