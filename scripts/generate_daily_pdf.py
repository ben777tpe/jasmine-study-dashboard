#!/usr/bin/env python3
"""
Generate Jasmine's single-page A4 daily task PDF from print-today.html
and save it into the Google Drive 聯絡簿 folder (adds new PDF only; never touches existing contact book files).
"""
import argparse
import datetime
import functools
import http.server
import os
import shutil
import socketserver
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = Path(
    "/Users/ben/Library/CloudStorage/GoogleDrive-ben777@gmail.com/我的雲端硬碟/Ben_Vault/50-Family-School/再興中學/聯絡簿"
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


def main():
    parser = argparse.ArgumentParser(description="Generate single-page A4 daily PDF")
    parser.add_argument("--date", default=datetime.date.today().isoformat(), help="YYYY-MM-DD")
    parser.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="Output directory")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    out_pdf = out_dir / f"Jasmine_每日任務單_{args.date}.pdf"

    chrome = find_chrome()
    if not chrome:
        print("ERROR: No Chromium/Chrome binary found for headless PDF export.", file=sys.stderr)
        sys.exit(1)

    handler = functools.partial(QuietHandler, directory=str(REPO_DIR))
    with socketserver.TCPServer(("127.0.0.1", 0), handler) as httpd:
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{port}/print-today.html?date={args.date}"
        try:
            cmd = [
                chrome,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--run-all-compositor-stages-before-draw",
                "--virtual-time-budget=4000",
                "--print-to-pdf-no-header",
                f"--print-to-pdf={out_pdf}",
                url,
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            if res.returncode != 0 or not out_pdf.exists():
                print("Chrome PDF export failed:", res.stderr, file=sys.stderr)
                sys.exit(1)
        finally:
            httpd.shutdown()

    size_kb = out_pdf.stat().st_size / 1024
    print(f"OK: Generated {out_pdf} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
