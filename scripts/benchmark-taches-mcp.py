"""Banc local des tâches documentaires et du Radar. Aucune URL ni question libre en entrée."""

import argparse
from contextlib import contextmanager
import hashlib
from http.client import HTTPConnection
import json
from math import ceil
import os
from pathlib import Path
import re
import runpy
import statistics
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
SUITE = Path("testdata/taches-mcp-v1.json")
RADAR = Path("testdata/taches-radar-v2.json")
ASSISTANT = runpy.run_path(str(ROOT / "scripts/test-assistant-codex.py"))
LOCAL_PORT = runpy.run_path(str(ROOT / "scripts/test-client-codex.py"))["local_port"]
PROTOCOL = ASSISTANT["PROTOCOL"]
PHASES = ("premier", "chaud")


@contextmanager
def listener(binary, source, env):
    """Le listener de recette démarre sur une boucle locale et un socket éphémères."""
    start = time.perf_counter_ns()
    proc = subprocess.Popen(
        [binary, "-test.v", "-test.run=^TestAgentBenchmarkListener$", "-test.timeout=90s"],
        cwd=source, env=env, stdout=subprocess.PIPE, text=True,
    )
    try:
        for line in proc.stdout:
            if "MCP_READY " not in line:
                continue
            endpoint, site, service = line.split("MCP_READY ")[1].split()
            port = LOCAL_PORT(endpoint)
            if not port or site != service or site != env["POLRADAR_TEST_COMMIT"]:
                raise ValueError("Édition ou cible de recette incorrecte")
            yield port, time.perf_counter_ns() - start
            return
        raise RuntimeError("Échec du lancement du listener local")
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
        proc.stdout.close()


def rpc_bytes(port, method, params):
    # La sonde publique masque les réponses en erreur. Conserver ici leur code,
    # les octets du corps et la durée, sans autoriser de proxy ni redirection.
    request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
                         ensure_ascii=False, separators=(",", ":")).encode()
    client = HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        start = time.perf_counter_ns()
        client.request("POST", "/api/mcp", request, {
            "Content-Type": "application/json", "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": PROTOCOL["LEGACY"],
        })
        response = client.getresponse()
        raw = response.read(1 << 20)
        duration = time.perf_counter_ns() - start
        if response.status != 200 or len(raw) >= 1 << 20:
            raise RuntimeError(f"Réponse HTTP hors contrat ({response.status})")
        return raw, duration, len(request)
    finally:
        client.close()


def discovery(port):
    raw, latency, request = rpc_bytes(port, "tools/list", {})
    data = json.loads(raw)["result"]
    tools = data["tools"]
    names = {t["name"] for t in tools}
    if data.get("nextCursor") or len(names) != len(tools):
        raise ValueError("Inventaire incomplet ou ambigu")
    canonical = json.dumps(sorted(tools, key=lambda x: x["name"]),
                           ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return {"outils": sorted(names), "sha256": hashlib.sha256(canonical.encode()).hexdigest(),
            "octets": len(raw), "requete": request, "ns": latency}


def protocol_result(raw, latency, request_size):
    result = json.loads(raw)["result"]
    envelope = result.get("structuredContent")
    size = 0
    if envelope is not None:
        text = raw.decode()
        marker = '"structuredContent":'
        first = text.index(marker) + len(marker)
        value, end = json.JSONDecoder().raw_decode(text, first)
        if value != envelope:
            raise ValueError("Contenu structuré incomplet")
        size = len(text[first:end].encode())
    lines = [item["text"] for item in result["content"] if item.get("type") == "text"]
    failure = result.get("_meta", {}).get("polradar.fr/erreur", {})
    error = (PROTOCOL["tool_failure_code"](result) or "erreur_non_qualifiee") if result.get("isError") else ""
    return {"enveloppe": envelope, "erreur": error, "action": failure.get("action"),
            "revision": failure.get("revisionDuSite"), "ns": latency,
            "octets": {"texte": sum(len(s.encode()) for s in lines), "structure": size,
                       "corps": len(raw), "requete": request_size}}


def check(op, response, revision, synthetic, protocol):
    errors = []
    observed = {}
    code = response["erreur"]
    if code != op["erreur"]:
        errors.append("erreur inattendue ou refus attendu manquant")
    if code:
        if protocol:
            retry = code == "revision_changee"
            if response["action"] != ("reprendre_recherche" if retry else "corriger_arguments"):
                errors.append("action de reprise")
            if retry and response["revision"] != revision:
                errors.append("révision de reprise")
            if response["enveloppe"] is not None:
                errors.append("données jointes à un refus")
        return errors, observed
    envelope = response["enveloppe"]
    if not envelope or envelope["versionContrat"] != 1 or envelope["revisionDuService"] != revision:
        return ["contrat ou révision du service"], observed
    if envelope["revisionDuSite"] != ("a" * 40 if synthetic else revision):
        errors.append("révision du site")
    if envelope["sansResultat"] != op["vide"]:
        errors.append("état vide")
    for path, want in op["attendus"].items():
        values = list(ASSISTANT["at_path"](envelope["donnees"], path.lstrip("/").split("/")))
        if len(values) != 1 or not ASSISTANT["matches"](values[0], want):
            errors.append(path)
        if values:
            observed[path] = values[0]
    return errors, observed


def score(q, engine, revision, port):
    calls, failures = [], set()
    for phase in PHASES:
        previous = None
        for n, op in enumerate(q["appels"]):
            direct = engine[q["id"], n, phase]
            args = dict(op["arguments"])
            if q["synthetique"]:
                reply = protocol_result(direct["protocole"].encode(), direct["nsProtocole"], None)
            else:
                if args.get("repere") == "$repere":
                    args.update(repere=previous["donnees"]["resume"]["repere"])
                    if not args["repere"] or previous["donnees"]["suivant"] is not None:
                        raise ValueError("Repère de journal manquant ou prématuré")
                if args.get("offset") == "$suivant":
                    args.update(offset=previous["donnees"]["suivant"], expectedRevision=previous["revisionDuSite"])
                    if args["offset"] is None or args["expectedRevision"] != revision:
                        raise ValueError("Reprise impossible dans la même édition")
                reply = protocol_result(*rpc_bytes(port, "tools/call", {"name": op["outil"], "arguments": args}))
            previous = reply["enveloppe"]
            motor, values = check(op, direct, revision, q["synthetique"], False)
            wire, observed = check(op, reply, revision, q["synthetique"], True)
            if direct.get("enveloppe") != previous or direct["erreur"] != reply["erreur"]:
                wire.append("écart moteur/protocole")
            failures.update(motor + wire)
            calls.append({"phase": phase, "outil": op["outil"], "rang": n, "arguments": args,
                          "moteur": {"ns": direct["ns"], "ecarts": motor, "erreur": direct["erreur"]},
                          "protocole": {"ns": reply["ns"], "ecarts": wire, "erreur": reply["erreur"],
                                        "action": reply["action"], "octets": reply["octets"]},
                          "observe": observed, **({"observeMoteur": values} if values != observed else {})})
    return {"id": q["id"], "difficulte": q["difficulte"], "question": q["question"],
            "methode": q["methode"], "synthetique": q["synthetique"],
            "attendus": [{"valeurs": a["attendus"], "vide": a["vide"], "erreur": a["erreur"]} for a in q["appels"]],
            "appelsParPassage": len(q["appels"]), "appels": calls, "reussi": not failures,
            "raison": sorted(failures) or ["attendus, pièces et contrat concordants"]}


def stats(samples):
    return {"n": len(samples), "p50": statistics.median(samples),
            "p95": sorted(samples)[ceil(len(samples) * 0.95) - 1]}


def summarize(rows, tools):
    real = [r for r in rows if not r["synthetique"]]
    report = {"taches": len(rows), "reussies": sum(q["reussi"] for q in rows),
              "echecsCritiques": [q["id"] for q in rows if not q["reussi"]],
              "appelsSimples": stats([r["appelsParPassage"] for r in real if r["difficulte"] == "simple"]),
              "appelsToutes": stats([r["appelsParPassage"] for r in rows]),
              "agent": "non-execute", "tokens": None}
    for layer in ("moteur", "protocole"):
        report[layer] = sum(all(not c[layer]["ecarts"] for c in r["appels"]) for r in rows)
    for phase in PHASES:
        calls = [c for r in real for c in r["appels"] if c["phase"] == phase]
        total = {k: sum(c["protocole"]["octets"][k] for c in calls)
                 for k in ("texte", "structure", "corps", "requete")}
        report[phase] = {"msParAppel": {layer: stats([c[layer]["ns"] / 1e6 for c in calls])
                                          for layer in ("moteur", "protocole")},
                         "msParTache": stats([sum(c["protocole"]["ns"] for c in r["appels"]
                                                    if c["phase"] == phase) / 1e6 for r in real]),
                         "octets": total,
                         "reponsesAvecInventaire": tools["octets"] + total["corps"]}
    report["demarrageMs"] = stats([r["demarrageNs"] / 1e6 for r in real])
    return report


def read_suite(source, version):
    bank = (source / SUITE).read_bytes()
    suite = json.loads(bank)
    questions = suite["questions"]
    if suite["version"] != 1 or len(questions) != 41:
        raise ValueError("Grille documentaire v1 incomplète")
    if version == 2:
        radar = (source / RADAR).read_bytes()
        extension = json.loads(radar)
        if (extension["version"] != 2 or extension["arret"] != suite["arret"]
                or extension["referenceSHA256"] != hashlib.sha256(bank).hexdigest()
                or len(extension["questions"]) != 59):
            raise ValueError("Extension Radar ou grille de référence incompatible")
        bank += radar
        questions.extend(extension["questions"])
    if (len({q["id"] for q in questions}) != len(questions)
            or len({q["question"] for q in questions}) != len(questions)
            or any(not q["appels"] or not q["question"] or not q["methode"]
                   or any(not (a["attendus"] or a["erreur"]) for a in q["appels"]) for q in questions)):
        raise ValueError("Annotations manquantes ou dupliquées")
    return suite, bank


def blind_questions(suite):
    # No argument, tool list, expected result or hinting task name in the prompt.
    # Protocol error cases concern explicit tool contracts, outside natural queries.
    return [{"ref": hashlib.sha256(q["question"].encode()).hexdigest()[:16], "question": q["question"]}
            for q in suite["questions"] if not q["synthetique"] and not any(op["erreur"] for op in q["appels"])]


def run(args, temp):
    source, site = args.mcp.resolve(), args.site.resolve()
    revision = json.loads((site / "build.json").read_bytes())["sourceCommit"]
    if not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("Révision incorrecte")
    # Do not stamp a different service tree with the site's revision.
    tracked = subprocess.check_output(
        ["git", "ls-tree", revision + ":mcp"], cwd=ROOT, text=True,
    )
    expected = {line.split("\t")[1]: line.split("\t")[0].split()[2] for line in tracked.splitlines()
                if " blob " in line and not line.endswith("_test.go")}
    files = sorted(p for p in source.iterdir() if p.is_file() and not p.name.endswith("_test.go")
                   and (p.name in expected or p.suffix == ".go"))
    hashes = subprocess.check_output(["git", "hash-object", *files], cwd=ROOT, text=True)
    if dict(zip((p.name for p in files), hashes.splitlines())) != expected:
        raise ValueError("Utiliser les sources du service de la révision testée")
    suite, bank = read_suite(source, args.version)
    questions = suite["questions"]
    if suite["arret"] != json.loads((site / "api/radar/explorer.json").read_bytes())["asOf"]:
        raise ValueError("Date d’arrêt incompatible avec ce jeu")
    env = dict(os.environ, POLRADAR_TEST_SITE=str(site), POLRADAR_TEST_COMMIT=revision, TMPDIR=str(temp))
    binary = temp / "mcp-test"
    subprocess.run(["go", "test", "-tags", "agentbenchmark", "-c", "-ldflags",
                    "-X github.com/bluetouff/polradar/mcp.serviceCommit=" + revision,
                    "-o", binary, "."], cwd=source, check=True, timeout=180)
    test = "TestAgentTaskEngine" if args.version == 1 else "TestAgentTaskEngineV2"
    run = subprocess.run([binary, "-test.v", "-test.run=^" + test + "$"],
                         cwd=source, env=env, text=True, stdout=subprocess.PIPE, timeout=120)
    if run.returncode:
        raise RuntimeError("\n".join(line for line in run.stdout.splitlines()
                                     if not line.startswith("TASK "))[-1000:])
    engine = {}
    for line in run.stdout.splitlines():
        if line.startswith("TASK "):
            data = json.loads(line[5:])
            engine[data["id"], data["rang"], data["phase"]] = data
    transport = args.transport.resolve() if args.transport else binary
    rows = []
    inventories = []
    last = next(q for q in reversed(questions) if not q["synthetique"])
    for q in questions:
        if q["synthetique"]:
            rows.append(score(q, engine, revision, None))
            continue
        with listener(transport, source, env) as (port, startup):
            if not inventories:
                inventories.append(discovery(port))
            row = score(q, engine, revision, port)
            row["demarrageNs"] = startup
            rows.append(row)
            if q is last:
                inventories.append(discovery(port))
    if inventories[0]["sha256"] != inventories[1]["sha256"]:
        raise ValueError("Inventaire différent lors de la redécouverte")
    if not {a["outil"] for q in questions for a in q["appels"]}.issubset(inventories[0]["outils"]):
        raise ValueError("Outil demandé absent de l’inventaire")
    return {"revision": revision, "version": args.version, "oracleSHA256": hashlib.sha256(bank).hexdigest(),
            "decouverte": inventories, "bilan": summarize(rows, inventories[0]), "taches": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", nargs="?", type=Path)
    parser.add_argument("--version", type=int, choices=(1, 2), default=2)
    parser.add_argument("--questions-seules", action="store_true",
                        help="Questions publiques sans arguments ni corrigé pour la sélection autonome")
    parser.add_argument("--mcp", type=Path, default=ROOT / "mcp")
    parser.add_argument("--transport", type=Path, help="Binaire de recette de la même révision")
    options = parser.parse_args()
    if options.questions_seules:
        suite, _ = read_suite(options.mcp, options.version)
        print(json.dumps(blind_questions(suite), indent=2, ensure_ascii=False))
        sys.exit(0)
    if options.site is None:
        parser.error("Indiquer le site extrait de la révision testée")
    with tempfile.TemporaryDirectory(dir="/tmp") as work:
        result = run(options, Path(work))
    print(json.dumps(result, indent=2, ensure_ascii=False))
    sys.exit(int(bool(result["bilan"]["echecsCritiques"])))
