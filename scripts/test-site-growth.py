"""Mesurer la croissance simultanée des surfaces d'une édition construite."""

import argparse
from contextlib import nullcontext
from collections import defaultdict
import hashlib
from itertools import cycle, islice
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from release_capacity import DEPLOY

SEARCH = "api/recherche.json"
CORPUS = DEPLOY["CORPUS"]
GRAPH = "api/relations-documentaires.json"
MEASURE_ROUTE = re.compile(r"/mesures/([a-z0-9-]+)/")
TARGETS = (10_000, 20_000, 50_000)
PACKAGE = Path(__file__).resolve().with_name("package-release.py")


def read(root, name):
    return json.loads((root / name).read_bytes())


def write(root, name, value):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as output:
        json.dump(value, output, ensure_ascii=False, separators=(",", ":"))
    return path.stat().st_size


def measure_relations(graph, owners):
    groups = defaultdict(list)
    for relation in graph["relations"]:
        owner = next((owners[node["id"]] for node in (relation["origin"], relation["target"])
                      if node["type"] == "version" and node["id"] in owners), None)
        if owner is not None:
            groups[owner].append(relation)
    return groups


def clone_relation(relation, ids, prefix, original_route, route):
    return {
        **relation,
        "id": prefix + relation["id"],
        **{field: ids[revision] for field in ("versionCitee", "versionCourante")
           if (revision := relation.get(field)) in ids},
        **{field: {**node, "id": ids[node["id"]], "url": node["url"].replace(original_route, route)}
           for field in ("origin", "target") if (node := relation[field])["id"] in ids},
    }


def tar_entry(size):
    return 512 + (size + 511) // 512 * 512


def fixture(source, scratch, target, marker, search, corpus, graph, seeds, versions, relations, baseline):
    new_index = list(search)
    new_measures = list(corpus["measures"])
    new_versions = list(corpus["versions"])
    new_relations = list(graph["relations"])
    pages_bytes = 0
    tar_pages_bytes = 0
    seed_pages = {}
    for sequence, (row, measure) in enumerate(islice(cycle(seeds), max(0, target - len(search))), 1):
        original = measure["id"]
        prefix = f"recette-{sequence}-"
        identifier = prefix + original
        route = f"/mesures/{identifier}/"
        path = scratch / route.strip("/") / "index.html"
        path.parent.mkdir(parents=True)
        if original not in seed_pages:
            seed_pages[original] = (source / row["url"].strip("/") / "index.html").read_bytes()
        html = seed_pages[original].replace(row["url"].encode(), route.encode())
        size = path.write_bytes(html)
        pages_bytes += size
        tar_pages_bytes += tar_entry(size)
        new_index.append({**row, "id": "mesure-" + identifier, "url": route})
        new_measures.append({**measure, "id": identifier})
        ids = {version["id"]: prefix + version["id"] for version in versions[original]}
        new_versions.extend({**version, "id": ids[version["id"]], "measureId": identifier}
                            for version in versions[original])
        new_relations.extend(clone_relation(relation, ids, prefix, row["url"], route)
                             for relation in relations[original])

    sizes = {
        SEARCH: write(scratch, SEARCH, new_index),
        CORPUS: write(scratch, CORPUS, {**corpus, "measures": new_measures, "versions": new_versions}),
        GRAPH: write(scratch, GRAPH, {**graph, "relations": new_relations}),
    }
    total_files = baseline["files"] + len(new_index) - len(search)
    raw_tar = baseline["tar"] + tar_pages_bytes + sum(
        tar_entry(size) - tar_entry((source / name).stat().st_size) for name, size in sizes.items()
    )
    limits = {
        SEARCH: DEPLOY["file_limit"](SEARCH, segmented=True),
        CORPUS: DEPLOY["MAX_CORPUS"],
        GRAPH: DEPLOY["file_limit"](GRAPH, segmented=True),
        "tarSegmenteEstime": DEPLOY["SEGMENTED_MAX_EXPANDED"],
        "fichiers": DEPLOY["SEGMENTED_MAX_FILES"],
    }
    measured = {**sizes, "tarSegmenteEstime": raw_tar, "fichiers": total_files}
    return {
        "sourceCommit": marker["sourceCommit"],
        "objectifEntrees": target,
        "entrees": len(new_index),
        "fiches": len(new_measures),
        "versions": len(new_versions),
        "relations": len(new_relations),
        "pagesAjoutees": len(new_index) - len(search),
        "octetsPagesAjoutees": pages_bytes,
        "mesures": measured,
        "marges": {name: {"reste": limit - measured[name],
                          "unite": "fichiers" if name == "fichiers" else "octets",
                          "utilisePct": round(100 * measured[name] / limit, 2)}
                    for name, limit in limits.items()},
        "depassements": {name: {"observes": measured[name], "plafond": limit}
                         for name, limit in limits.items() if measured[name] > limit},
    }


def verify_segments(source, work, marker, measured_files, mcp_counts, compile_index=False):
    dist = work / "dist"
    for path in source.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(source).as_posix()
        if relative in ("build.json", DEPLOY["CORPUS_PARTS_MANIFEST"]) or relative.startswith(DEPLOY["CORPUS_PARTS_PREFIX"]):
            continue
        destination = dist / relative
        if destination.exists():
            continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(path, destination)
        except OSError:
            shutil.copyfile(path, destination)

    def digest(path):
        with path.open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest()

    hashes = {name: digest(dist / name) for name in measured_files}
    public_hashes = {**marker["sha256"], **{name: hashes[name] for name in hashes.keys() & marker["sha256"].keys()}}
    write(dist, "build.json", {**marker, "sha256": public_hashes})
    env = dict(os.environ, GITHUB_SHA=marker["sourceCommit"], GSC_VERIFICATION_FILE="")
    env.pop("GITHUB_STEP_SUMMARY", None)
    env.pop("POLRADAR_CAPACITY_BASELINE", None)
    if compile_index:
        subprocess.run(["go", "run", ".", "precompile-index", str(dist)],
                       cwd=PACKAGE.parent.parent / "mcp", env=env, stdout=sys.stderr, check=True)
    subprocess.run([sys.executable, str(PACKAGE), "--format", "segmented"],
                   cwd=work, env=env, stdout=sys.stderr, check=True)
    manifest = work / "artifacts/site-segments.json"
    installed = work / "installed"
    installed.mkdir()
    DEPLOY["extract_release"](manifest, installed, marker["sourceCommit"])
    if any(digest(installed / name) != value for name, value in hashes.items()):
        raise ValueError("Les surfaces simulées ont changé à l'extraction.")
    if mcp_counts is not None:
        env.update(POLRADAR_GROWTH_SITE=str(installed), POLRADAR_GROWTH_FACTOR="1",
                   POLRADAR_GROWTH_MEASURES=str(mcp_counts["fiches"]),
                   POLRADAR_GROWTH_VERSIONS=str(mcp_counts["versions"]),
                   POLRADAR_GROWTH_RELATIONS=str(mcp_counts["relations"]), GOMEMLIMIT="136MiB")
        subprocess.run(["go", "test", "-count=1", "-v", "-run", "^TestLocalCorpusGrowth$", "."],
                       cwd=PACKAGE.parent.parent / "mcp", env=env, stdout=sys.stderr, check=True)
    return read(work, "artifacts/site-capacity.json")["limits"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path)
    parser.add_argument("--verify-size", type=int, choices=TARGETS,
                        help="Vérifier aussi l'empaquetage et l'extraction de ce volume")
    parser.add_argument("--mcp", action="store_true", help="Charger aussi le volume extrait avec Go")
    parser.add_argument("--conserver", type=Path,
                        help="Conserver ce volume simulé dans un nouveau dossier de recette privé, avec son index précompilé")
    parser.add_argument("--edition-simulee", help="Révision distincte de 40 caractères pour la recette de rotation")
    parser.add_argument("--require-capacity", action="store_true",
                        help="Retourner un échec si un plafond est dépassé")
    args = parser.parse_args()
    if args.mcp and not args.verify_size:
        parser.error("--mcp nécessite --verify-size.")
    if (args.conserver or args.edition_simulee) and not args.verify_size:
        parser.error("--conserver et --edition-simulee nécessitent --verify-size.")
    if args.edition_simulee and not DEPLOY["SHA"].fullmatch(args.edition_simulee):
        parser.error("--edition-simulee attend une révision complète.")
    source = args.dist.resolve()
    marker = read(source, "build.json")
    search, corpus, graph = (read(source, name) for name in (SEARCH, CORPUS, GRAPH))
    if graph["sourceCommit"] != marker["sourceCommit"]:
        raise ValueError("Le graphe et le site ne viennent pas de la même édition.")
    by_id = {row["id"]: row for row in corpus["measures"]}
    seeds = [(row, by_id[path[1]]) for row in search if row["type"] == "mesure"
             and (path := MEASURE_ROUTE.fullmatch(row["url"])) and path[1] in by_id]
    if not seeds or len(seeds) != len(by_id) or sum(row["type"] == "mesure" for row in search) != len(seeds):
        raise ValueError("Le corpus et l'index de recherche ne partagent pas le même inventaire de fiches.")
    versions = defaultdict(list)
    for row in corpus["versions"]:
        versions[row["measureId"]].append(row)
    relations = measure_relations(graph, {row["id"]: row["measureId"] for row in corpus["versions"]})
    sizes = [path.stat().st_size for path in source.rglob("*") if path.is_file()]
    baseline = {"files": len(sizes), "tar": sum(map(tar_entry, sizes)) + 1024}
    exceeded = False
    for target in TARGETS:
        keep = args.conserver and target == args.verify_size
        directory = args.conserver.resolve() if keep else None
        if directory is not None:
            directory.mkdir(mode=0o700)
        scratch = nullcontext(directory) if keep else tempfile.TemporaryDirectory(prefix="polradar-croissance-site-")
        with scratch as run:
            work = Path(run)
            revision = args.edition_simulee if target == args.verify_size else None
            tested_marker = {**marker, "sourceCommit": revision} if revision else marker
            tested_graph = {**graph, "sourceCommit": revision} if revision else graph
            result = fixture(source, work / "dist", target, tested_marker, search, corpus, tested_graph, seeds,
                             versions, relations, baseline)
            if target == args.verify_size:
                if result["depassements"]:
                    raise ValueError(f"Palier {target} incompatible avec les budgets : {result['depassements']}")
                result["publicationSegmenteeVerifiee"] = verify_segments(
                    source, work, tested_marker, (SEARCH, CORPUS, GRAPH), result if args.mcp else None,
                    compile_index=keep)
                if args.mcp:
                    result["mcpVerifie"] = True
            print(json.dumps(result, ensure_ascii=False), flush=True)
            exceeded |= bool(result["depassements"])
    return int(args.require_capacity and exceeded)


if __name__ == "__main__":
    raise SystemExit(main())
