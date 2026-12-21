"""Run independent checks on the same runner, stopping both on failure."""
import argparse
import os
import signal
import subprocess
import time


def run_checks(groups):
    pending = [list(group) for group in groups]
    active = {}
    try:
        while any(pending) or active:
            for index, commands in enumerate(pending):
                if index not in active and commands:
                    label, *argv = commands.pop(0)
                    print(f"Début du contrôle {label}", flush=True)
                    process = subprocess.Popen(argv, start_new_session=True)
                    active[index] = (process, label, time.monotonic())
            for index, (process, label, start) in list(active.items()):
                code = process.poll()
                if code is None:
                    continue
                elapsed = time.monotonic() - start
                print(f"Contrôle {label} terminé en {elapsed:.1f} s (code {code})", flush=True)
                if code:
                    raise SystemExit(f"Échec du contrôle {label}")
                del active[index]
            if active:
                time.sleep(0.1)
    finally:
        # npm and the contract runner both start child processes.
        for sig in (signal.SIGTERM, signal.SIGKILL):
            for process, _, _ in active.values():
                try:
                    os.killpg(process.pid, sig)
                except ProcessLookupError:
                    pass
            if active and sig == signal.SIGTERM:
                time.sleep(0.5)
        for process, _, _ in active.values():
            process.wait()


def stop(signum, _frame):
    # The runner can cancel a superseded push while both suites are active.
    raise SystemExit(128 + signum)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=("build", "archive"))
    parser.add_argument("--no-race", action="store_true")
    args = parser.parse_args()
    if args.stage == "build":
        run_checks([
            [("format", "npm", "run", "format:check")],
            [("validation et compilation", "npm", "run", "validate")],
        ])
        return
    archive = "artifacts/site-segments.json"
    if not os.path.isfile(archive):
        archive = "artifacts/site.tar.gz"
    options = ["--no-race"] if args.no_race else []
    run_checks([
        [("navigateur", "npm", "run", "test:e2e", "--", "--workers=2")],
        [
            ("MCP", "python3", "scripts/test-mcp-release.py", *options, archive),
            ("compatibilité", "python3", "scripts/test-mcp-compatibility.py", archive),
        ],
    ])


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop)
    main()
