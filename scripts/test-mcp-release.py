"""Run the MCP contract against the checked site archive for this Git revision."""
import argparse
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SMOKE = "^TestPublished(SDK|Protocols|Lexical|ProofRelations|DatedArchiveUsesCoverageIndex)$"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("--smoke", action="store_true",
                        help="Contrôler le lecteur et le protocole sur un paquet déjà validé par Site")
    parser.add_argument("--no-race", action="store_true",
                        help="Exécuter le même contrat sans détecteur de courses pour une édition de contenu")
    args = parser.parse_args()
    deploy = runpy.run_path(str(ROOT / "deploy" / "pull-release.py"))
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix="polradar-contrat-") as directory:
        deploy["extract_release"](args.archive, Path(directory), sha)
        segmented = args.archive.name == deploy['SEGMENTS_MANIFEST']
        partitioned = (Path(directory) / deploy['CORPUS_PARTS_MANIFEST']).is_file()
        corpus_limit = deploy['MAX_CORPUS'] if partitioned else deploy['MAX_FILE']
        limits = {deploy['CORPUS']: corpus_limit, 'api/territoires.json': 5 << 20}
        for path in deploy['READER_BUDGETS']:
            limits[path] = deploy['file_limit'](path, segmented=segmented, partitioned=partitioned)
        for path, limit in limits.items():
            name = Path(path).stem
            used = (Path(directory) / path).stat().st_size
            print(f'{name}: {used} / {limit} octets ({used/limit:.1%})', flush=True)
            if used >= limit*0.8: print(f'::warning::{name} occupe au moins 80 % de son plafond')
            if used > limit: raise ValueError('Limite de lecture MCP dépassée : '+name)
        env = dict(os.environ, POLRADAR_TEST_SITE=directory, POLRADAR_TEST_COMMIT=sha)
        race = [] if args.no_race else ["-race"]
        subprocess.run(["go", "test", *race, "-timeout=26m", "-count=1", "-v", "-run",
                        SMOKE if args.smoke else "^TestPublished", "."],
                       cwd=ROOT / "mcp", env=env, check=True)


if __name__ == "__main__":
    main()
