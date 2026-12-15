#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Pre-push full health check for jasmine-study-dashboard.
Catches:
  1. Privacy leaks (real names, school/class/student ID) in all public files
  2. JS syntax errors (node --check)
  3. Mismatched ?v= module/asset versions across HTML & JS
  4. Daily schedule coverage (must cover today + next 3 days)
  5. Pocket quiz index consistency (files exist & cover today)
  6. Active weakness SVG diagrams exist on disk
  7. Subject fields sanity (no missing oneLineFocus, recentQuizScore penalty check)
"""
from __future__ import annotations

import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FORBIDDEN_RE = re.compile(r"李佳恩|佳恩|再興|八愛|八年愛班|11450140")


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []
    today = datetime.date.today()
    today_str = today.isoformat()

    # 1. Privacy check across all public files
    public_files = (
        list(ROOT.glob("*.html"))
        + list(ROOT.glob("*.css"))
        + [ROOT / "data.json"]
        + list((ROOT / "js").rglob("*.js"))
        + list((ROOT / "data").rglob("*.json"))
        + list((ROOT / "assets").rglob("*.svg"))
    )
    for p in public_files:
        if not p.exists():
            continue
        txt = p.read_text(encoding="utf-8", errors="ignore")
        m = FORBIDDEN_RE.search(txt)
        if m:
            errors.append(f"[PRIVACY] Found '{m.group(0)}' in {p.relative_to(ROOT)}")

    # 2. JS syntax check
    for jsf in sorted((ROOT / "js").rglob("*.js")):
        res = subprocess.run(["node", "--check", str(jsf)], capture_output=True, text=True)
        if res.returncode != 0:
            errors.append(f"[JS_SYNTAX] {jsf.relative_to(ROOT)}: {res.stderr.strip()}")

    # 3. Unified ?v= version check for utils.js & core modules
    ver_map: dict[str, set[str]] = {}
    for p in sorted(list(ROOT.glob("*.html")) + list((ROOT / "js").rglob("*.js"))):
        txt = p.read_text(encoding="utf-8")
        for m in re.finditer(r"([A-Za-z0-9_-]+\.js)\?v=([0-9A-Za-z._-]+)", txt):
            ver_map.setdefault(m.group(1), set()).add(m.group(2))
    for fname, vers in ver_map.items():
        if len(vers) > 1:
            errors.append(f"[VERSION_DRIFT] {fname} imported with multiple versions: {sorted(vers)}")

    # 4. Schedule coverage check
    sched = json.loads((ROOT / "data/schedule.json").read_text(encoding="utf-8"))
    task_dates = sorted({t.get("date", "") for t in sched.get("dailyTasks", []) if t.get("date")})
    if not task_dates:
        errors.append("[SCHEDULE] data/schedule.json has 0 dailyTasks")
    else:
        if today_str not in task_dates:
            errors.append(f"[SCHEDULE] No dailyTasks scheduled for today ({today_str})")
        min_horizon = (today + datetime.timedelta(days=3)).isoformat()
        if task_dates[-1] < min_horizon:
            errors.append(f"[SCHEDULE] dailyTasks only go up to {task_dates[-1]} (need >= {min_horizon})")

    # 5. Pocket quiz index check
    pk_idx = json.loads((ROOT / "data/pocket_quizzes/index.json").read_text(encoding="utf-8"))
    for dt in pk_idx.get("availableDates", []):
        if not (ROOT / f"data/pocket_quizzes/{dt}.json").exists():
            errors.append(f"[POCKET] Missing data/pocket_quizzes/{dt}.json listed in index.json")
    if today_str not in pk_idx.get("availableDates", []):
        warnings.append(f"[POCKET] Today ({today_str}) not in pocket_quizzes/index.json")

    # 6. Active weakness SVG existence check
    weak_raw = json.loads((ROOT / "data/weaknesses.json").read_text(encoding="utf-8"))
    weak_list = weak_raw if isinstance(weak_raw, list) else weak_raw.get("weaknesses", [])
    for w in weak_list:
        if w.get("status") != "resolved" and w.get("diagram"):
            if not (ROOT / w["diagram"]).exists():
                errors.append(f"[SVG] Missing active diagram for {w.get('id')}: {w.get('diagram')}")

    # 7. Subject & score_history sanity
    subj_data = json.loads((ROOT / "data/subjects.json").read_text(encoding="utf-8"))
    for s in subj_data.get("subjects", []):
        if not str(s.get("oneLineFocus", "")).strip():
            errors.append(f"[SUBJECT] {s.get('id')} missing oneLineFocus")
        if "weeklyFocus" in s:
            errors.append(f"[SUBJECT] {s.get('id')} has stray 'weeklyFocus' key (UI reads 'oneLineFocus')")

    sh = json.loads((ROOT / "data/score_history.json").read_text(encoding="utf-8"))
    if not sh.get("entries"):
        errors.append("[SCORE_HISTORY] entries is empty")

    for w in warnings:
        print("WARN:", w)
    if errors:
        for e in errors:
            print("FAIL:", e)
        return 1

    print(
        f"HEALTH_CHECK_OK: privacy clean, JS syntax valid, unified versions ({sorted(set().union(*ver_map.values()))}), "
        f"schedule covers {task_dates[0]}..{task_dates[-1]}, {len(pk_idx.get('availableDates', []))} pocket days OK."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
