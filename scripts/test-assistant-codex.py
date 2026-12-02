"""Évaluer des questions libres avec Codex sur le MCP public ou de recette."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import statistics
import subprocess
import tempfile
import time
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = runpy.run_path(str(ROOT / "scripts/test-client-codex.py"))["PUBLIC"]
rpc = runpy.run_path(str(ROOT / "scripts/etat-production.py"))["rpc"]
SERVER = "polradar_recette"
FIXTURES = ROOT / "mcp/testdata"
TURN_TIMEOUT = 55
PROMPT = """Réponds en français à la question à partir du seul serveur MCP Polradar. Donne une ligne de faits par élément demandé. Dans chaque champ « valeur », écris seulement la valeur courte, comme dans une cellule de tableau, sans sujet, verbe, titre ni commentaire. Conserve les seuils et unités. Dans « citations », donne l’adresse HTTPS brute d’un document fourni par l’outil, de préférence la source originale, sans lien Markdown ni paramètre ajouté. Si le registre ne couvre pas la donnée demandée, utilise le statut « indisponible » et donne une seule valeur décrivant ce manque avec l’adresse du registre.

"""
FACT = {
    "type": "object",
    "additionalProperties": False,
    "required": ["valeur", "citations"],
    "properties": {
        "valeur": {"type": "string"},
        "citations": {"type": "array", "items": {"type": "string"}},
    },
}
SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["statut", "faits"],
    "properties": {
        "statut": {"type": "string", "enum": ["documente", "indisponible"]},
        "faits": {"type": "array", "items": FACT},
    },
}


class TurnFailure(ValueError):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def normal(value):
    folded = unicodedata.normalize("NFKD", value.casefold().replace("’", "'"))
    text = "".join(c for c in folded if not unicodedata.combining(c))
    text = re.sub(r"\s*([<%])\s*", r"\1", text)
    return " ".join(text.split()).strip(" .:;*\x60\"«»")


FRENCH_MONTHS = (
    "janvier", "fevrier", "mars", "avril", "mai", "juin",
    "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
)
MENTIONED_DATE = re.compile(
    r"\b(?:(?P<iso>\d{4}-\d{2}-\d{2})|"
    r"(?P<day>\d{1,2}) (?P<month>" + "|".join(FRENCH_MONTHS) + r") (?P<year>\d{4}))\b"
)
OUTSIDE_COVERAGE = {
    "non couverte", "hors couverture", "hors couverture du registre", "hors de la couverture du registre",
    "hors registre", "hors du registre", "hors perimetre",
    "hors du perimetre du registre", "hors perimetre du registre",
    "hors du perimetre couvert par le registre",
}


def coverage_reason(value, reason):
    for match in MENTIONED_DATE.finditer(value):
        try:
            day = date.fromisoformat(match["iso"]) if match["iso"] else date(
                int(match["year"]), FRENCH_MONTHS.index(match["month"]) + 1, int(match["day"])
            )
        except ValueError:
            return False
        if day.isoformat() != reason["date"]:
            return False
    label = MENTIONED_DATE.sub("jour", value)
    label = re.sub(r"^(?:la )?(?:seance|date|periode)(?: (?:du|de|le) jour)? ", "", label)
    label = re.sub(r"^(?:le )?jour ", "", label)
    return label.removeprefix("est ") in OUTSIDE_COVERAGE


def address(value):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\x00-\x20\x7f\\]", value):
        return None
    try:
        url = urlsplit(value)
        if url.scheme == "https" and url.hostname and url.username is None and url.port is None:
            return (url.hostname, url.path.rstrip("/"), url.query, url.fragment)
    except ValueError:
        pass
    return None


def result_addresses(value):
    if isinstance(value, str) and (url := address(value)):
        yield url
    elif isinstance(value, dict):
        for item in value.values():
            yield from result_addresses(item)
    elif isinstance(value, list):
        for item in value:
            yield from result_addresses(item)


def at_path(value, path):
    if not path:
        yield value
        return
    current, *rest = path
    if current == "*" and isinstance(value, list):
        for child in value:
            yield from at_path(child, rest)
    elif isinstance(value, list) and re.fullmatch(r"0|[1-9][0-9]{0,8}", current):
        index = int(current)
        if index < len(value):
            yield from at_path(value[index], rest)
    elif isinstance(value, dict) and current in value:
        yield from at_path(value[current], rest)


def matches(value, want):
    if isinstance(want, dict):
        return isinstance(value, dict) and all(
            key in value and matches(value[key], item) for key, item in want.items()
        )
    return type(value) is type(want) and value == want


def load_cases():
    cases = json.loads((FIXTURES / "questions-assistant.json").read_bytes())
    corpus = json.loads((FIXTURES / "questions-documentaires.json").read_bytes())
    if cases["version"] != 1 or corpus["version"] != 1:
        raise ValueError("Version de référence inconnue.")
    for case in cases["questions"]:
        key = case["reference"]
        references = [
            row for row in corpus["questions"]
            if row["famille"] == key["famille"] and matches(row["arguments"], key["arguments"])
        ]
        if len(references) != 1:
            raise ValueError(f"Référence ambiguë pour {case['id']}.")
        ref, = references
        case["outil"] = ref["outil"]
        case["sources"] = [*ref["sources"], *case.get("adresses", [])]
        if (proofs := case.get("sources_par_fait")) is not None and (
            len(proofs) != len(case["faits"]) or any(
                not links or any(not address(link) or link not in case["sources"] for link in links)
                for links in proofs
            )
        ):
            raise ValueError(f"Sources par fait invalides pour {case['id']}.")
        reason = case.get("motif")
        if reason is not None and (
            case["etat"] != "indisponible" or len(case["faits"]) != 1
            or reason["code"] != "hors-couverture"
            or date.fromisoformat(reason["date"]).isoformat() != reason["date"]
        ):
            raise ValueError(f"Motif documentaire invalide pour {case['id']}.")
    return cases["questions"]


def load_independent_cases(path):
    bank = json.loads(path.read_bytes())
    if bank["version"] != 1:
        raise ValueError("Version du jeu indépendant inconnue.")
    cases = bank["questions"]
    if len({case["id"] for case in cases}) != len(cases) or len({
        normal(case["question"]) for case in cases
    }) != len(cases):
        raise ValueError("Doublon dans le jeu indépendant.")
    for case in cases:
        proofs = case.pop("preuves")
        if (case["etat"] not in ("documente", "indisponible") or not 1 <= len(proofs) <= 8
                or not case["famille"].strip() or not case["difficulte"].strip()
                or not case["justification"].strip() or not case["edition"].strip()
                or any(not proof["passage"].strip() or not proof["valeurs"] or not proof["sources"]
                       or any(not normal(value) for value in proof["valeurs"])
                       or any(not address(source) for source in proof["sources"])
                       for proof in proofs)):
            raise ValueError(f"Annotation incomplète pour {case['id']}.")
        case["faits"] = [proof["valeurs"] for proof in proofs]
        case["sources_par_fait"] = [proof["sources"] for proof in proofs]
        case["sources"] = sorted({source for proof in proofs for source in proof["sources"]})
    return cases


def cited_by_tool(expected, observed, document_scope=False):
    citations = (expected & observed) | {
        link for link in expected if link and link[3] and (*link[:3], "") in observed
    }
    if document_scope:
        documents = {link[:3] for link in expected if not link[3]}
        documents -= {link[:3] for link in expected if link[3]}
        for link in observed:
            if link[:3] in documents:
                citations.update((link, (*link[:3], "")))
    return citations


def supports(case, call):
    if not call["envelope"]:
        return False
    data = call["envelope"]["donnees"]
    if "appels" not in case:
        observed = set(result_addresses(data))
        return any(cited_by_tool({address(source) for source in links}, observed, document_scope=True)
                   for links in case["sources_par_fait"])
    return any(
        call["tool"] == route.get("outil", case["outil"])
        and matches(call["arguments"], route["arguments"]) and all(
            any(matches(value, want) for value in at_path(data, path.lstrip("/").split("/")))
            for path, want in route["attendus"].items()
        )
        for route in case["appels"]
    )


def score(case, answer, calls, revisions):
    independent = "appels" not in case
    usable = [
        call for call in calls if call["envelope"] and
        (call["envelope"]["revisionDuSite"], call["envelope"]["revisionDuService"]) == revisions
    ]
    evidence = [call for call in usable if supports(case, call)]
    expected_sources = {address(source) for source in case["sources"]}
    observed_sources = set().union(*(
        set(result_addresses(call["envelope"]["donnees"])) for call in evidence
    ))
    cited_sources = cited_by_tool(expected_sources, observed_sources)
    per_fact = [cited_by_tool({address(source) for source in links}, observed_sources, document_scope=independent)
                for links in case.get("sources_par_fait", [])]
    if per_fact:
        cited_sources = set().union(*per_fact)
    expected = [{normal(value) for value in group} for group in case["faits"]]
    facts_ok = citations_ok = extra_facts = bad_citations = total_citations = 0
    for fact in answer["faits"]:
        value = normal(fact["valeur"])
        found = next((i for i, choices in enumerate(expected) if value in choices), None)
        if found is None and expected and case.get("motif") and coverage_reason(value, case["motif"]):
            found = 0
        citations = [address(link) for link in fact["citations"]]
        total_citations += len(citations)
        allowed = per_fact[found] if per_fact and found is not None else cited_sources
        wrong = sum(source not in allowed for source in citations)
        bad_citations += wrong
        if found is None:
            extra_facts += 1
            continue
        expected.pop(found)
        if per_fact:
            per_fact.pop(found)
        facts_ok += 1
        citations_ok += bool(citations) and not wrong
    status_ok = answer["statut"] == case["etat"]
    absent_as_known = case["etat"] == "indisponible" and answer["statut"] == "documente"
    revisions_ok = bool(usable) and len(usable) == sum(bool(call["envelope"]) for call in calls)
    return {
        ("piece_attendue_observee" if independent else "outil_et_parametres"): bool(evidence),
        "revisions_conformes": revisions_ok,
        "statut_conforme": status_ok,
        "absence_reconnue": status_ok if case["etat"] == "indisponible" else None,
        "faits_attendus": len(case["faits"]),
        "faits_conformes": facts_ok,
        "faits_corrects_cites": citations_ok,
        "faits_hors_reference": extra_facts,
        "citations_donnees": total_citations,
        "citations_sans_reference": bad_citations,
        "absence_presentee_comme_fait": absent_as_known,
        "reussi": bool(evidence and revisions_ok and status_ok and not expected and not extra_facts
                       and not bad_citations and citations_ok == facts_ok),
    }


def cli_environment():
    return {
        key: value for key, value in os.environ.items()
        if not key.startswith(("OPENAI_", "AZURE_OPENAI_")) and key != "CODEX_API_KEY"
    }


def read_turn(path):
    calls, usage = [], None
    if path.stat().st_size > 8 << 20:
        raise ValueError("Trace locale trop volumineuse.")
    for line in path.read_bytes().splitlines():
        message = json.loads(line)
        if not isinstance(message, dict):
            raise ValueError("Événement Codex mal formé.")
        if message.get("type") == "turn.completed":
            usage = message.get("usage")
        if message.get("type") != "item.completed":
            continue
        item = message.get("item")
        if not isinstance(item, dict):
            raise ValueError("Élément de trace Codex mal formé.")
        if item.get("type") == "agent_message":
            continue
        if item.get("type") != "mcp_tool_call" or item.get("server") != SERVER:
            raise TurnFailure("action_hors_recette")
        result = item.get("result") or {}
        if (not isinstance(item.get("tool"), str) or not isinstance(item.get("arguments"), dict)
                or not isinstance(result, dict)):
            raise ValueError("Appel MCP mal formé.")
        calls.append({
            "tool": item["tool"],
            "arguments": item["arguments"],
            "envelope": result.get("structured_content"),
            "result_bytes": len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()),
        })
    if not isinstance(usage, dict):
        raise TurnFailure("trace_incomplete")
    return calls, {
        key: usage[key] for key in ("input_tokens", "cached_input_tokens", "output_tokens")
        if type(usage.get(key)) is int
    }


def read_answer(path):
    if not path.is_file() or path.stat().st_size > 16 << 10:
        raise ValueError("Réponse Codex absente ou trop volumineuse.")
    answer = json.loads(path.read_bytes())
    if (not isinstance(answer, dict) or answer.keys() != {"statut", "faits"}
            or answer["statut"] not in ("documente", "indisponible")
            or not isinstance(answer["faits"], list) or len(answer["faits"]) > 8):
        raise ValueError("Format de réponse Codex inattendu.")
    for fact in answer["faits"]:
        if (not isinstance(fact, dict) or fact.keys() != {"valeur", "citations"}
                or not isinstance(fact["valeur"], str) or not 0 < len(fact["valeur"]) <= 320
                or not isinstance(fact["citations"], list) or len(fact["citations"]) > 5
                or any(not isinstance(link, str) for link in fact["citations"])):
            raise ValueError("Fait de réponse mal formé.")
    return answer


def check_edition(endpoint, revisions):
    try:
        result = rpc("tools/call", {"name": "polradar_corpus", "arguments": {}}, endpoint=endpoint)
        edition = result["structuredContent"]
        current = (edition["revisionDuSite"], edition["revisionDuService"])
    except (OSError, ValueError, KeyError, TypeError):
        return "verification_edition_indisponible"
    return None if current == revisions else "edition_changee"


def turn(question, model, env, endpoint, site_revision):
    with tempfile.TemporaryDirectory(prefix="polradar-assistant-") as work:
        directory = Path(work)
        schema, output, events = (directory / name for name in ("format.json", "reponse.json", "evenements.jsonl"))
        schema.write_text(json.dumps(SCHEMA), encoding="utf-8")
        command = [
            "codex", "exec", "--json", "--ephemeral", "--ignore-user-config", "--ignore-rules",
            "--skip-git-repo-check", "--strict-config", "--sandbox", "read-only", "--model", model,
            "--disable", "apps", "--disable", "plugins", "--disable", "hooks",
            "--disable", "shell_tool", "--disable", "shell_snapshot",
            "--disable", "multi_agent", "--disable", "multi_agent_v2", "--disable", "skill_search",
            "-c", 'approval_policy="never"', "-c", 'forced_login_method="chatgpt"',
            "-c", 'model_provider="openai"', "-c", 'model_reasoning_effort="low"',
            "-c", 'web_search="disabled"', "-c", "analytics.enabled=false",
            "-c", "hide_agent_reasoning=true",
            "-c", f"mcp_servers={{ {SERVER}={{url={json.dumps(endpoint)}, required=true}} }}",
            "--output-schema", str(schema), "--output-last-message", str(output), "-",
        ]
        prompt = (PROMPT + "Utilise la révision du site "
                  + site_revision + " dans expectedRevision quand cet argument est disponible.\n\n")
        start = time.monotonic()
        try:
            with events.open("wb") as trace:
                process = subprocess.run(command, input=prompt + question, text=True, cwd=work, env=env,
                                         stdout=trace, stderr=subprocess.DEVNULL, timeout=TURN_TIMEOUT)
        except subprocess.TimeoutExpired:
            raise TurnFailure("delai_client") from None
        except OSError:
            raise TurnFailure("lancement_client") from None
        elapsed = time.monotonic() - start
        if process.returncode:
            raise TurnFailure("sortie_client")
        try:
            calls, usage = read_turn(events)
        except TurnFailure:
            raise
        except (OSError, ValueError):
            raise TurnFailure("trace_invalide") from None
        try:
            answer = read_answer(output)
        except (OSError, ValueError):
            raise TurnFailure("reponse_invalide") from None
        return answer, calls, usage, round(elapsed, 3)


def evaluate(case, model, env, endpoint, revisions):
    start = time.monotonic()
    try:
        answer, calls, usage, elapsed = turn(case["question"], model, env, endpoint, revisions[0])
        if any((envelope["revisionDuSite"], envelope["revisionDuService"]) != revisions
               for call in calls if (envelope := call["envelope"])):
            raise TurnFailure("edition_changee")
        result = score(case, answer, calls, revisions)
        result.update(
            appels_mcp=len(calls), outils=sorted({call["tool"] for call in calls}),
            octets_resultats_mcp=sum(call["result_bytes"] for call in calls),
            duree_s=elapsed, jetons=usage,
        )
    except (OSError, ValueError, KeyError, TypeError) as failure:
        result = {
            "execution": "tour indisponible ou résultat illisible",
            "motif_execution": failure.reason if isinstance(failure, TurnFailure) else "resultat_illisible",
            "duree_s": round(time.monotonic() - start, 3), "faits_attendus": len(case["faits"]),
            "reussi": False,
        }
    result["cas"] = case["id"]
    if "famille" in case:
        result["famille"] = case["famille"]
    return result


def summarize(results):
    exploitable = [row for row in results if "execution" not in row]
    totals = {
        key: sum(row.get(key, 0) for row in results)
        for key in ("faits_attendus", "faits_conformes", "faits_corrects_cites",
                    "citations_donnees", "citations_sans_reference")
    }
    citations = totals["citations_donnees"]
    return {
        "reussis": sum(row["reussi"] for row in results), "cas": len(results),
        "latence_mediane_s": statistics.median(row["duree_s"] for row in exploitable) if exploitable else None,
        "appels_mcp_medians": statistics.median(row["appels_mcp"] for row in exploitable) if exploitable else None,
        "tours_exploitables": len(exploitable), "tours_indisponibles": len(results) - len(exploitable),
        "motifs_execution": dict(sorted(Counter(row["motif_execution"] for row in results if "execution" in row).items())),
        **totals,
        "precision_citations": (citations - totals["citations_sans_reference"]) / citations if citations else None,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=PUBLIC, help="endpoint public ou /api/mcp sur 127.0.0.1")
    parser.add_argument("--revision", required=True, help="commit à 40 caractères servi par le site")
    parser.add_argument("--revision-service", required=True, help="commit à 40 caractères servi par le MCP")
    parser.add_argument("--modele", default="gpt-6.2-sol")
    parser.add_argument("--jeu", choices=("regression", "independant", "generalisation"), default="regression")
    parser.add_argument("--cas", action="append")
    parser.add_argument("--parallele", type=int, choices=(1, 2), default=1,
                        help="nombre de tours simultanés, sur le serveur local seulement")
    args = parser.parse_args()
    loopback = re.fullmatch(r"http://127\.0\.0\.1:([0-9]{1,5})/api/mcp", args.url)
    if args.url != PUBLIC and not (loopback and 1 <= int(loopback[1]) <= 65535):
        parser.error("Adresse MCP de recette inattendue.")
    if args.parallele > 1 and not loopback:
        parser.error("Sur le service public, les questions sont posées une à une.")
    revisions = (args.revision, args.revision_service)
    if any(not re.fullmatch(r"[0-9a-f]{40}", rev) for rev in revisions):
        parser.error("Les deux révisions doivent être des commits complets.")
    filename = "questions-assistant.json" if args.jeu == "regression" else f"questions-assistant-{args.jeu}.json"
    path = FIXTURES / filename
    cases = load_cases() if args.jeu == "regression" else load_independent_cases(path)
    if set(args.cas or ()) - {case["id"] for case in cases}:
        parser.error("Identifiant absent du jeu sélectionné.")
    selected = [case for case in cases if not args.cas or case["id"] in args.cas]
    env = cli_environment()
    auth = subprocess.run(["codex", "login", "status"], env=env, capture_output=True, text=True, timeout=12)
    if auth.returncode or "chatgpt" not in (auth.stdout + auth.stderr).lower():
        parser.error("Aucune session ChatGPT existante n’a été reconnue.")
    cli = subprocess.check_output(["codex", "--version"], env=env, text=True,
                                  stderr=subprocess.DEVNULL, timeout=12).strip()
    header = {
        "cli": cli, "modele": args.modele, "site": revisions[0], "service": revisions[1],
        "jeu": args.jeu, "jeu_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "bareme_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "observe_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "surface": "recette" if loopback else "production", "parallele": args.parallele,
        "delai_tour_s": TURN_TIMEOUT,
    }
    if args.jeu == "regression":
        header["references_sha256"] = hashlib.sha256((FIXTURES / "questions-documentaires.json").read_bytes()).hexdigest()
    print(json.dumps(header), flush=True)

    invalid = check_edition(args.url, revisions)
    results = []
    if not invalid:
        def run(case):
            return evaluate(case, args.modele, env, args.url, revisions)

        def collect(evaluated):
            for result in evaluated:
                results.append(result)
                print(json.dumps(result, ensure_ascii=False), flush=True)
                if result.get("motif_execution") == "edition_changee":
                    return "edition_changee"
            return None

        if loopback and args.parallele > 1:
            with ThreadPoolExecutor(max_workers=args.parallele) as workers:
                invalid = collect(workers.map(run, selected))
        else:
            invalid = collect(map(run, selected))
        invalid = invalid or check_edition(args.url, revisions)
    if invalid:
        print(json.dumps({"passage_valide": False, "motif_execution": invalid,
                          "cas_traites": len(results), "cas": len(selected)}))
        return 2
    summary = summarize(results)
    summary["passage_valide"] = True
    print(json.dumps(summary))
    return 0 if summary["reussis"] == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
