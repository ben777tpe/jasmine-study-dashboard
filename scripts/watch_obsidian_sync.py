#!/usr/bin/env python3
"""
Lightweight local watcher for Obsidian `佳恩_三段學習主控台.md`.
Whenever the user or another Agent saves changes to Obsidian, this daemon
debounces 3 seconds and automatically runs `sync_from_obsidian.py --push`
so clicking '同步' on the live web dashboard reflects the changes within seconds.
"""
import datetime
import glob
import os
import subprocess
import sys
import time
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parent.parent
SYNC_SCRIPT = REPO_DIR / "scripts" / "sync_from_obsidian.py"
MASTER_GLOB = (
    "~/Library/CloudStorage/GoogleDrive-*/我的雲端硬碟/Ben_Vault/"
    "50-Family-School/再興中學/佳恩_三段學習主控台.md"
)
POLL_SECONDS = 5
DEBOUNCE_SECONDS = 3


def log(msg: str) -> None:
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def find_master() -> Path | None:
    matches = glob.glob(str(Path(MASTER_GLOB).expanduser()))
    return Path(matches[0]).resolve() if matches else None


def main() -> None:
    master = find_master()
    if not master:
        log(f"ERROR: Could not find Obsidian master file matching {MASTER_GLOB}")
        sys.exit(1)

    last_mtime = master.stat().st_mtime
    log(f"Watching Obsidian master file: {master} (mtime={last_mtime})")

    while True:
        time.sleep(POLL_SECONDS)
        try:
            if not master.exists():
                continue
            cur_mtime = master.stat().st_mtime
            if cur_mtime != last_mtime:
                log("Detected Obsidian save! Waiting 3s debounce...")
                time.sleep(DEBOUNCE_SECONDS)
                last_mtime = master.stat().st_mtime
                res = subprocess.run(
                    [sys.executable, str(SYNC_SCRIPT), "--repo-dir", str(REPO_DIR), "--push"],
                    capture_output=True,
                    text=True,
                )
                if res.returncode == 0:
                    log(f"Sync OK: {res.stdout.strip().splitlines()[-1] if res.stdout.strip() else 'done'}")
                else:
                    log(f"Sync FAILED (rc={res.returncode}): {res.stderr.strip() or res.stdout.strip()}")
        except Exception as exc:
            log(f"Watcher error: {exc}")


if __name__ == "__main__":
    main()
