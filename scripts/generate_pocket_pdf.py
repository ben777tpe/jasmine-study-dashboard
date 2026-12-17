#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generate Jasmine's 1-subject-per-A4 Classroom Pocket Quiz PDFs from print-pocket.html
and save both the combined daily PDF and per-period PDFs into Obsidian Google Drive `課堂隨身單/YYYY-MM-DD/`.
"""
from __future__ import annotations

import argparse
import datetime
import functools
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUT_ROOT = Path(
    "/Users/ben/Library/CloudStorage/GoogleDrive-ben777@gmail.com/我的雲端硬碟/Ben_Vault/50-Family-School/再興中學/課堂隨身單"
)

CHROME_CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]


def find_chrome() -> str | None:
    for path in CHROME_CANDIDATES:
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    for name in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def export_pdf(chrome: str, url: str, out_pdf: Path):
    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--run-all-compositor-stages-before-draw",
        "--virtual-time-budget=4500",
        "--no-pdf-header-footer",
        f"--print-to-pdf={out_pdf}",
        url,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    if res.returncode != 0 or not out_pdf.exists():
        raise RuntimeError(f"Chrome PDF export failed for {url}: {res.stderr}")


def main():
    parser = argparse.ArgumentParser(description="Generate A4 Classroom Pocket Quiz PDFs")
    parser.add_argument("--date", default="2026-12-08", help="YYYY-MM-DD")
    parser.add_argument("--out-root", default=str(DEFAULT_OUT_ROOT), help="Root output directory")
    args = parser.parse_args()

    bundle_path = REPO_DIR / "data" / "pocket_quizzes" / f"{args.date}.json"
    if not bundle_path.exists():
        print(f"ERROR: Bundle not found: {bundle_path}", file=sys.stderr)
        sys.exit(1)

    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    sheets = bundle.get("sheets", [])
    wk = bundle.get("weekday", "")

    out_dir = Path(args.out_root) / args.date
    out_dir.mkdir(parents=True, exist_ok=True)

    chrome = find_chrome()
    if not chrome:
        print("ERROR: No Chromium/Chrome binary found for headless PDF export.", file=sys.stderr)
        sys.exit(1)

    handler = functools.partial(QuietHandler, directory=str(REPO_DIR))
    with socketserver.TCPServer(("127.0.0.1", 0), handler) as httpd:
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            # 1. Combined daily multi-page PDF (1 page per subject, one-click print all)
            combined_pdf = out_dir / f"Jasmine_課堂隨身單_{args.date}_週{wk}_全{len(sheets)}科合輯.pdf"
            export_pdf(
                chrome,
                f"http://127.0.0.1:{port}/print-pocket.html?date={args.date}&id=ALL",
                combined_pdf,
            )
            print(f"OK: {combined_pdf} ({combined_pdf.stat().st_size / 1024:.1f} KB)")

            # 2. Individual 1-page PDFs per subject/period
            for idx, sh in enumerate(sheets, start=1):
                sid = sh["id"]
                subj = sh["subject"]
                period_short = sh["period"].split("（")[0].replace("/", "-").replace("／", "_").replace(" ", "")
                single_pdf = out_dir / f"{idx:02d}_{args.date}_{period_short}_{subj}_{sid}.pdf"
                export_pdf(
                    chrome,
                    f"http://127.0.0.1:{port}/print-pocket.html?date={args.date}&id={sid}",
                    single_pdf,
                )
                print(f"OK: {single_pdf} ({single_pdf.stat().st_size / 1024:.1f} KB)")
        finally:
            httpd.shutdown()


if __name__ == "__main__":
    main()
