"""Contrôle les versions, outils et collections servis par les interfaces publiques."""
import argparse
import hashlib
import json
import os
import re
import socket
import ssl
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

SITE = "https://polradar.fr"
GITHUB = "https://api.github.com/repos/bluetouff/polradar"
SHA = re.compile(r"[a-f0-9]{40}")
LIMIT = 3 * 1024 * 1024
SURFACE_LIMITS_MIB = {"api/corpus.json": 64, "api/recherche.json": 24}
SURFACES = (
    "index.html", "statistiques/index.html", "recherche/index.html", "comparer/index.html",
    "sondages/index.html", "api/corpus.json", "api/recherche.json", "api/exports-v1.json",
    "api/qualite-documentaire.json", "data/enquetes.json", "data/choix-suivi.json",
    "rss.xml", "breves/rss.xml", "sitemap.xml",
)
LEGACY = "2025-11-25"
CURRENT = "2026-07-28"
TOOLS = {
    "polradar_candidates": {},
    "polradar_changements": {"kind": "programme"},
    "polradar_comparer": {"question": "fiscalite-csg-salaires", "candidates": ["attal", "glucksmann"]},
    "polradar_corpus": {},
    "polradar_donnees": {"collection": "sondages"},
    "polradar_measure": {"id": "herlin-semaine-40-heures"},
    "polradar_methodologie": {},
    "polradar_question": {"id": "fiscalite-csg-salaires"},
    "polradar_search": {"query": "suppression de la CSG", "limit": 3},
    "polradar_territoires": {"code": "75056"},
    "polradar_votes": {},
}
COLLECTIONS = (
    "agenda", "arcom", "breves", "budgets", "droit", "economie", "financements",
    "graphiques", "marches", "parlement", "parlement-europeen", "senat",
    "sondages", "sources", "verifications",
)


class DirectHTTPS(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = build_opener(DirectHTTPS())


class ProbeFailure(ValueError):
    def __init__(self, cause, status=None, retry_after=None):
        super().__init__(cause)
        self.cause = cause
        self.status = status
        self.retry_after = retry_after


def now():
    return datetime.now(timezone.utc)


def network_failure(error):
    reason = error.reason if isinstance(error, URLError) else error
    if isinstance(reason, TimeoutError):
        return 'expiration'
    if isinstance(reason, socket.gaierror):
        return 'dns'
    if isinstance(reason, ssl.SSLError):
        return 'tls'
    return 'reseau'


def fetch(address, envelope=None, extra=None, expected=200, *, timeout=15, limit=LIMIT):
    headers = {"User-Agent": "Polradar-etat-public/1"}
    data = None
    if envelope is not None:
        headers.update({"Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
        data = json.dumps(envelope).encode()
    headers.update(extra or {})
    try:
        with opener.open(Request(address, data=data, headers=headers), timeout=timeout) as response:
            if response.status != expected or response.geturl() != address:
                raise ProbeFailure('http', response.status)
            raw = response.read(limit + 1)
            if len(raw) > limit:
                raise ProbeFailure('taille')
            return json.loads(raw) if expected == 200 else None
    except HTTPError as exc:
        with exc:
            value = exc.headers.get('Retry-After', '').strip() if exc.headers else ''
        retry_after = int(value) if re.fullmatch(r'[0-9]{1,6}', value) else None
        raise ProbeFailure('http', exc.code, retry_after) from None
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise ProbeFailure('json-invalide') from None
    except (OSError, HTTPException) as exc:
        raise ProbeFailure(network_failure(exc)) from None


def report(step, **values):
    print(json.dumps({'etape': step, 'observeLe': now().isoformat(timespec='seconds'),
                      **values}, ensure_ascii=False), file=sys.stderr, flush=True)


def read_marker():
    # Curl's total timeout also bounds a peer that trickles response bytes.
    try:
        probe = subprocess.run([
            'curl', '--disable', '--silent', '--fail', '--proto', '=https',
            '--max-time', '6', '--max-filesize', '8192',
            '--header', 'Cache-Control: no-cache', '--write-out', '\n%{http_code}',
            SITE + '/build.json',
        ], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=7, check=False,
            env={key: value for key, value in os.environ.items()
                 if key != 'POLRADAR_GITHUB_READ_TOKEN'})
    except subprocess.TimeoutExpired:
        raise ProbeFailure('expiration') from None
    except OSError:
        raise ProbeFailure('controle-indisponible') from None
    raw, _, status = probe.stdout.rpartition(b'\n')
    status = int(status) if re.fullmatch(rb'[1-5]\d\d', status) else None
    if probe.returncode:
        causes = {5: 'dns', 6: 'dns', 22: 'http', 28: 'expiration', 63: 'taille'}
        for code in (35, 51, 53, 54, 58, 59, 60, 66, 77, 80, 82, 83, 90, 91):
            causes[code] = 'tls'
        raise ProbeFailure(causes.get(probe.returncode, 'reseau'), status)
    if status != 200:
        raise ProbeFailure('http', status)
    try:
        marker = json.loads(raw)
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise ProbeFailure('json-invalide') from None
    seen = marker.get('sourceCommit') if isinstance(marker, dict) else None
    if not isinstance(seen, str) or not SHA.fullmatch(seen):
        raise ProbeFailure('manifeste-invalide')
    return marker


def wait_for_marker(revision, *, attempts=21, pause=30):
    end = now() + timedelta(seconds=attempts * 7 + (attempts - 1) * pause)
    for attempt in range(1, attempts + 1):
        values = {'revisionAttendue': revision, 'essai': attempt,
                  'essaisMaximum': attempts, 'echeance': end.isoformat(timespec='seconds')}
        try:
            seen = read_marker()['sourceCommit']
            values['revisionServie'] = seen
            cause = 'verifie' if seen == revision else 'revision-differente'
        except ProbeFailure as error:
            cause = error.cause
            if error.status is not None:
                values['statutHTTP'] = error.status
        report('activation-publique', resultat=cause, **values)
        if cause == 'verifie':
            return True
        if attempt < attempts:
            time.sleep(pause)
    return False


def fetch_github(path):
    headers = {'Accept': 'application/vnd.github+json'}
    if token := os.environ.get('POLRADAR_GITHUB_READ_TOKEN'):
        headers['Authorization'] = 'Bearer ' + token
    try:
        return fetch(GITHUB + path, extra=headers)
    except ProbeFailure as error:
        detail = f'Réponse HTTP {error.status}' if error.status is not None else error.cause
        raise ValueError(f'API GitHub {path.partition("?")[0]} : {detail}') from None


def tool_failure_code(result):
    meta = result.get("_meta")
    failure = meta.get("polradar.fr/erreur") if isinstance(meta, dict) else None
    code = failure.get("code") if isinstance(failure, dict) else None
    return code if code in (
        "revision_changee", "curseur_invalide", "parametre_invalide",
        "service_indisponible", "taille_excessive", "appel_interrompu",
    ) else None


class McpToolFailure(ValueError):
    def __init__(self, result):
        super().__init__("Erreur signalée par l’outil")
        self.code = tool_failure_code(result)


def rpc(method, params, version=LEGACY, notify=False, *, endpoint=SITE + "/api/mcp"):
    headers = {"MCP-Protocol-Version": version}
    if version == CURRENT:
        headers["Mcp-Method"] = method
        if method == "tools/call":
            headers["Mcp-Name"] = params["name"]
        params = {**params, "_meta": {
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientCapabilities": {},
        }}
    envelope = {"jsonrpc": "2.0", "method": method, "params": params}
    if not notify:
        envelope["id"] = 1
    reply = fetch(endpoint, envelope, headers, 202 if notify else 200)
    if notify:
        return None
    if reply.get("error"):
        error = reply['error']
        code = error.get('code') if isinstance(error, dict) else None
        suffix = ' ' + str(code) if type(code) is int and -(2 ** 31) <= code < 2 ** 31 else ''
        raise ValueError('Erreur JSON-RPC' + suffix)
    result = reply.get("result")
    if not isinstance(result, dict):
        raise ValueError("Résultat MCP absent")
    if result.get("isError"):
        raise McpToolFailure(result)
    return result


def service_probes(version):
    if not re.fullmatch(r"\d{1,6}\.\d{1,6}\.\d{1,6}", version):
        raise ValueError("Version de service inattendue")
    revision = tuple(map(int, version.split(".")))
    tools = dict(TOOLS)
    if revision >= (1, 6, 0):
        tools["polradar_answer"] = {"question": "Que propose Gabriel Attal sur la suppression de la CSG sur les salaires ?"}
    if revision >= (1, 7, 0):
        tools["polradar_scenario"] = {"scenario": "electricite", "puissanceKva": 6, "consommationKwh": 2200, "transmissionPourcent": 50}
    if revision >= (1, 9, 0):
        tools.update({
            "radar_find_scenarios": {"avec": ["attal"], "sans": ["philippe"], "limit": 1},
            "radar_qualification": {"candidat": "philippe", "limit": 1},
            "radar_candidate_sensitivity": {"candidat": "philippe", "type": "retrait", "limit": 1},
            "radar_compare": {"paire": "paire-89b8f095286ad54e9a566945"},
            "radar_replay": {"date": "2026-12-08", "limit": 1},
            "radar_watch": {"mode": "candidat", "candidat": "philippe", "depuis": "2026-12-01", "limit": 1},
        })
    if revision >= (1, 10, 0):
        tools["radar_watch"] = {"mode": "signaux", "depuis": "2026-12-01", "limit": 1}
        tools["radar_qualification"]["base"] = "terrain"
    if revision >= (1, 11, 0):
        tools["radar_watch"] = {"mode": "parcours", "vue": "reports", "limit": 1}
    if revision >= (1, 12, 0):
        tools["radar_watch"] = {"mode": "analyses", "vue": "lecture", "limit": 1}
    if revision >= (1, 13, 0):
        tools["radar_watch"] = {"mode": "comprendre", "vue": "comparaisons", "format": "dossier", "limit": 1}
    if revision >= (1, 17, 0):
        tools.update({
            "polradar_changes": {"limit": 1},
            "polradar_verify": {"ref": "philippe-retraites"},
            "polradar_briefing": {"limit": 1},
        })
    return tools


def advertised_tools(version, expected):
    tools = rpc("tools/list", {}, version)["tools"]
    if (sorted(t["name"] for t in tools) != sorted(expected)
            or not all(t.get("annotations", {}).get("readOnlyHint") is True
                       and t["annotations"].get("destructiveHint") is False for t in tools)):
        raise ValueError("Catalogue actif ou annotations de lecture seule différents du contrat")
    return [{"nom": t["name"], "lectureSeule": True} for t in tools]


def verify_call(name, arguments, corpus, version=LEGACY):
    result = rpc("tools/call", {"name": name, "arguments": arguments}, version)
    value = result.get("structuredContent")
    if (not isinstance(value, dict) or value.get("sansResultat") is not False
            or any(value.get(key) != corpus[key] for key in
                   ("versionContrat", "revisionDuSite", "revisionDuService"))):
        raise ValueError("Données absentes ou provenance incohérente")
    return value["donnees"]


def verify_answer_parity(corpus, arguments):
    args = {**arguments, "expectedRevision": corpus["revisionDuSite"]}
    rest = fetch(SITE + "/api/v1/reponse", args)
    if (rest.get("sansResultat") is not False
            or any(rest.get(key) != corpus[key] for key in
                   ("versionContrat", "revisionDuSite", "revisionDuService"))
            or rest.get("donnees") != verify_call("polradar_answer", args, corpus)):
        raise ValueError("La réponse documentaire REST et MCP diffère")


def check_radar_citations(data, claim, edition):
    def cited(result):
        pieces = result["aCiter"]
        if not pieces or any(not p["source"].startswith("https://")
                             or not re.fullmatch(r"https://[^#]+#page=[1-9]\d*", p["questionnaire"])
                             for p in pieces):
            raise ValueError("Page de résultat ou questionnaire absent")
        ids = {p["id"] for p in pieces}
        if len(ids) != len(pieces):
            raise ValueError("Pièce citée plusieurs fois")
        return ids

    refs = cited(data)
    if any(not set(item["preuves"]) <= refs for item in data["resultats"]):
        raise ValueError("Comparaison incomplète")
    flip = data["resume"]["basculeMinimale"]
    if flip is not None:
        if (flip["permutation"] is not True or flip["a"]["deuxieme"] != flip["b"]["troisieme"]
                or flip["a"]["troisieme"] != flip["b"]["deuxieme"]
                or flip["differences"] != len(flip["retires"]) + len(flip["ajoutes"])
                or flip["url"] != SITE + "/radar/#bascule=" + flip["id"] + "&edition=" + edition
                or not {flip["a"]["id"], flip["b"]["id"]} <= refs):
            raise ValueError("Bascule non reproductible")
    witnesses = claim["contradiction"]
    refs = cited(claim)
    for key, count in (("oui", "oui"), ("non", "non"), ("indetermine", "indetermines")):
        if (claim["resume"][count] > 0) != (witnesses[key] in refs):
            raise ValueError("Témoin absent ou non attribué")
    for key, total in (("parEnquete", claim["resume"]["enquetes"]), ("parListe", witnesses["listesDistinctes"])):
        group = witnesses[key]
        if group["total"] != total or sum(group[k] for k in ("toujours", "jamais", "variable", "indetermine")) != total:
            raise ValueError("Décompte de stabilité incohérent")


def check_radar_summary(register, claim, corpus):
    def summary(view, detail, **filters):
        data = verify_call("radar_watch", {"mode": "synthese", "vue": view,
                           "expectedRevision": corpus["revisionDuSite"], **filters}, corpus)
        if (data["resume"]["complet"] is not True or data["suivant"] is not None
                or data["offset"] != 0 or data["resultats"] != [] or not data["limites"]
                or any(data[k] != detail[k] for k in ("arret", "methode", "total"))):
            raise ValueError("Synthèse incomplète ou différente du détail")
        return data

    tally = summary("registre", register)
    counts = tally["resume"]["effectifs"]
    expected = register["resume"]["effectifs"]
    if (counts != {k: expected.get(k, 0) for k in ("etablie", "partielle", "impossible")}
            or sum(counts.values()) != register["total"]
            or tally["resume"]["donnees"] != SITE + "/api/radar/comprendre.json"):
        raise ValueError("Décompte différent du registre complet")
    compact = summary("affirmation", claim, candidat="lepen", adversaire="melenchon", frequence="constat", jours=90)
    def bound(key):
        source = claim["resume"]["ecarts"][key]
        return None if source is None else {k: source[k] for k in ("id", "points")}

    if (any(compact[k] != claim[k] for k in ("aCiter", "contradiction"))
            or any(compact["resume"][k] != claim["resume"][k]
                   for k in ("verdict", "oui", "non", "indetermines", "enquetes"))
            or any(compact["resume"]["ecarts"][key] != bound(key)
                   for key in ("minimum", "maximum"))):
        raise ValueError("Verdict, bornes ou citations différents du détail")


def extended_probe(corpus, expected, *, citations=False, summaries=False):
    results = {}
    for name, args in expected.items():
        try:
            watch = name in ("polradar_changes", "polradar_verify", "polradar_briefing")
            data = verify_call(name, {**args, "expectedRevision": corpus["revisionDuSite"]} if watch else args, corpus)
            if watch and (data["etat"] != "ok" or not data["resultats"]
                          or not data["resultats"][0]["pieces"]
                          or (name == "polradar_verify" and data["resultats"][0]["ref"] != args["ref"])):
                raise ValueError("Réponse de veille sans pièces ou référence incohérente")
            if name == "radar_watch" and args.get("mode") == "comprendre":
                if (data["methode"] != "lecture-premier-tour-v1" or not data["resultats"]
                        or not data["resume"]["preuves"]):
                    raise ValueError("Comparaison sans pièces")
                check = verify_call(name, {"mode": "affirmation", "candidat": "lepen",
                                          "adversaire": "melenchon", "frequence": "constat",
                                          "jours": 90, "format": "court", "limit": 1,
                                          "expectedRevision": corpus["revisionDuSite"]}, corpus)
                summary = check["resume"]
                if (check["methode"] != "affirmation-v1"
                        or summary["oui"] + summary["non"] + summary["indetermines"] != check["total"]
                        or summary["ecarts"]["connus"] != summary["oui"] + summary["non"]):
                    raise ValueError("Décompte d’affirmation incohérent")
                if citations:
                    check_radar_citations(data, check, corpus["revisionDuSite"])
                if summaries:
                    check_radar_summary(data, check, corpus)
            results[name] = {"etat": "ok"}
        except (ValueError, KeyError, TypeError) as exc:
            results[name] = {"etat": "erreur", "detail": str(exc)}
    collections = {}
    names = COLLECTIONS
    comparison = corpus["donnees"]["contratsCollections"].get("comparaisons-sondages", {})
    if comparison.get("compatible") is True:
        names = (*names, "comparaisons-sondages")
    for name in names:
        try:
            rows = verify_call("polradar_donnees", {"collection": name}, corpus)
            if rows["collection"] != name or not rows["publications"] or rows["total"] < 1:
                raise ValueError("Liste vide ou collection différente")
            collections[name] = {"etat": "ok", "total": rows["total"]}
        except (ValueError, KeyError, TypeError) as exc:
            collections[name] = {"etat": "erreur", "detail": str(exc)}
    return {"outils": results, "collections": collections}


def verify_surfaces(marker, counts):
    expected = marker.get("sha256")
    if expected is not None and (not isinstance(expected, dict) or set(expected) != set(SURFACES)):
        raise ValueError("Inventaire des surfaces différent du manifeste")
    results = {}
    observed_polls = None
    declared_polls = None
    for path in SURFACES:
        url = SITE + "/" + path.removesuffix("index.html")
        with opener.open(Request(url, headers={"Cache-Control": "no-cache"}), timeout=15) as response:
            if response.status != 200 or response.geturl() != url:
                raise ValueError(f"Surface publique indisponible : {path}")
            limit = SURFACE_LIMITS_MIB.get(path, 10) * 1024 * 1024
            raw = response.read(limit + 1)
            if len(raw) > limit:
                raise ValueError(f"Surface trop volumineuse : {path}")
            digest = hashlib.sha256(raw).hexdigest()
            if expected is not None and digest != expected[path]:
                raise ValueError(f"Empreinte de publication différente : {path}")
            results[path] = {
                "octets": len(raw), "sha256": digest,
                "etag": response.headers.get("ETag"),
                "modifie": response.headers.get("Last-Modified"),
                "cache": response.headers.get("Cache-Control"),
            }
        if path == "statistiques/index.html":
            total = re.search(rb'data-proposal-total="(\d+)"', raw)
            if not total or int(total[1]) != counts["campagne"] + counts["parti"]:
                raise ValueError("Nombre de propositions différent entre statistiques et REST")
        if path == "index.html":
            assets = sorted(set(re.findall(rb'"/(_astro/[A-Za-z0-9_.-]+\.(?:css|js))"', raw)))
            if not assets or b'http-equiv="content-security-policy"' not in raw:
                raise ValueError("Ressources ou CSP de l’accueil manquantes")
            for asset in assets:
                with opener.open(Request(SITE + "/" + asset.decode("ascii"), method="HEAD"), timeout=10) as resource:
                    if resource.status != 200:
                        raise ValueError("Ressource compilée indisponible")
            results[path]["ressourcesControlees"] = len(assets)
        if path == "api/corpus.json":
            dataset = json.loads(raw)
            scopes = {"campagne": "campagne", "parti": "parti",
                      "orientation": "orientations", "archive": "archives"}
            for scope, key in scopes.items():
                if sum(item["scope"] == scope for item in dataset["measures"]) != counts[key]:
                    raise ValueError(f"Nombre de fiches différent entre corpus et REST : {scope}")
            if len(dataset["sources"]) != counts["sources"]:
                raise ValueError("Nombre de sources différent entre corpus et REST")
        if path == "data/enquetes.json":
            polls = json.loads(raw)["polls"]
            observed_polls = {
                "observations": len(polls),
                "documentedSurveys": len({row["surveyId"] for row in polls if row.get("surveyId")}),
                "firstRound": sum(row["round"] == "premier" for row in polls),
                "secondRound": sum(row["round"] == "second" for row in polls),
            }
        if path == "api/qualite-documentaire.json":
            health = json.loads(raw)
            if health["sourceCommit"] != marker["sourceCommit"]:
                raise ValueError("La qualité documentaire référence une autre édition")
            declared_polls = health["polls"]
    if observed_polls is None or declared_polls is None or any(
        declared_polls.get(key) != value for key, value in observed_polls.items()
    ):
        raise ValueError("Les compteurs de sondages diffèrent du jeu de données servi")
    return results


def check_private_stats():
    try:
        with opener.open(Request(SITE + "/stats/", method="HEAD"), timeout=10):
            raise ValueError("Authentification attendue sur les statistiques privées")
    except HTTPError as exc:
        if exc.code != 401 or not exc.headers.get("WWW-Authenticate"):
            raise ValueError("Authentification des statistiques privées non confirmée") from None
    return 401


def main(full=False, revision=None):
    branch = fetch_github("/branches/main")["commit"]["sha"]
    marker = read_marker()
    first = marker["sourceCommit"]
    if revision and (first != revision or branch != revision):
        raise ValueError("La révision attendue n’est plus la révision active de main et du site")
    status = fetch(SITE + "/api/v1/corpus")
    init = rpc("initialize", {"protocolVersion": LEGACY, "capabilities": {},
                              "clientInfo": {"name": "polradar-etat-public", "version": "1"}})
    if init["protocolVersion"] != LEGACY:
        raise ValueError("Négociation MCP inattendue")
    server = init["serverInfo"]
    expected = service_probes(server["version"])
    rpc("notifications/initialized", {}, notify=True)
    tools = advertised_tools(LEGACY, expected)
    if verify_call("polradar_corpus", {}, status) != status["donnees"]:
        raise ValueError("Le corpus MCP et le corpus REST diffèrent")
    announced = rpc("server/discover", {}, CURRENT)
    if CURRENT not in announced["supportedVersions"] or advertised_tools(CURRENT, expected) != tools:
        raise ValueError("Découverte MCP actuelle incohérente")
    verify_call("polradar_corpus", {}, status, CURRENT)
    registry_name = "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.bluetouff%2Fpolradar/versions/"
    listing = fetch(registry_name + server["version"])["server"]
    if (listing["name"] != "io.github.bluetouff/polradar"
            or listing["version"] != server["version"]
            or listing["remotes"] != [{"type": "streamable-http", "url": SITE + "/api/mcp"}]):
        raise ValueError("Fiche du registre différente du service public")
    exports = fetch(SITE + "/api/exports-v1.json")
    version = tuple(map(int, server["version"].split(".")))
    probes = extended_probe(status, expected, citations=version >= (1, 14, 0),
                            summaries=version >= (1, 15, 0)) if full else None
    answer_parity = None
    if full and "polradar_answer" in expected:
        verify_answer_parity(status, expected["polradar_answer"])
        answer_parity = True
    surfaces = verify_surfaces(marker, status["donnees"])
    private_stats_status = check_private_stats()
    end = fetch(SITE + "/build.json", extra={"Cache-Control": "no-cache"})["sourceCommit"]
    service = status["revisionDuService"]
    if not all(isinstance(value, str) and SHA.fullmatch(value) for value in [branch, first, end, service]):
        raise ValueError("Révision non vérifiable")
    if first != end or first != status["revisionDuSite"] or first != exports["sourceCommit"]:
        raise ValueError("L’édition a changé pendant le contrôle, recommencer")
    c = status["donnees"]
    counts = {k: c[k] for k in ("campagne", "parti", "orientations", "archives", "sources")}
    counts["propositions"] = c["campagne"] + c["parti"]
    counts["fichesTotal"] = sum(c[k] for k in ("campagne", "parti", "orientations", "archives"))
    runs = fetch_github("/actions/runs?branch=main&per_page=12")["workflow_runs"]
    return {"observeLe": datetime.now(timezone.utc).isoformat(timespec="seconds"), "depot":branch,
            "site":first, "service":service, "versionService":server["version"], "comptages":counts,
            "exports":[j["id"] for j in exports["jeux"]],
            "outils": tools, "protocoles": [LEGACY, CURRENT], "registreMCP": registry_name + server["version"],
            "testsMCP": probes, "pariteReponseRestMCP": answer_parity,
            "surfaces": surfaces, "empreintesValidees": "sha256" in marker,
            "statistiquesPriveesSansIdentifiants": private_stats_status,
            "contrats":c["contratsCollections"],"workflowsRecents":[{"nom":r["name"],"revision":r["head_sha"],
            "conclusion":r["conclusion"],"url":r["html_url"]} for r in runs],
            "sources":[SITE+"/build.json",SITE+"/api/v1/corpus",SITE+"/api/exports-v1.json",SITE+"/api/mcp",GITHUB+"/branches/main"],
            "perimetre":"Les mesures comptent les fiches et les outils effectivement servis au moment du relevé."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mcp-complet", action="store_true", help="Interroge chaque outil et les collections de données de la version servie")
    parser.add_argument("--revision", help="Révision de main attendue en production.")
    parser.add_argument('--attendre-edition', action='store_true',
                        help='Attendre la révision demandée, avec un diagnostic par essai.')
    args = parser.parse_args()
    if args.revision and not SHA.fullmatch(args.revision):
        parser.error("La révision doit être un SHA Git complet.")
    if args.attendre_edition and not args.revision:
        parser.error('--attendre-edition exige une révision attendue.')
    if args.attendre_edition and not wait_for_marker(args.revision):
        raise SystemExit(1)
    try:
        result = main(args.mcp_complet, args.revision)
    except ProbeFailure as exc:
        report('verification-publique', resultat=exc.cause, statutHTTP=exc.status,
               revisionAttendue=args.revision)
        raise SystemExit(1) from None
    except (KeyError, TypeError, ValueError, OSError) as exc:
        report('verification-publique', resultat='contrat-ou-surface',
               revisionAttendue=args.revision,
               detail=str(exc) if type(exc) is ValueError else type(exc).__name__)
        raise SystemExit(1) from None
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if result["testsMCP"] and any(
        entry["etat"] != "ok"
        for group in result["testsMCP"].values() for entry in group.values()
    ):
        raise SystemExit(1)
