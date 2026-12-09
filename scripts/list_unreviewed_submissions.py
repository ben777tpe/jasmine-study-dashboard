#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
1. 自動將 GitHub `submissions/` 收到的所有作業／考卷／習作照片與批改紀錄，
   永久歸檔備份至 Google Drive (`Ben_Vault/50-Family-School/再興中學/上傳作業與考卷歸檔/<日期>/<科目_名稱>/`)。
2. 輸出尚未由地端 AGY 老師完成深度批改 (`teacherReviewed != True`) 的清單，供 AGY 逐題分析。
"""

from __future__ import annotations

import glob
import json
import re
import shutil
import subprocess
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parents[1]
SIBLING_SUBMISSIONS_REPO = REPO_DIR.parent / "jasmine-submissions"
SUBMISSIONS_REPOS = [REPO_DIR, SIBLING_SUBMISSIONS_REPO]
DEFAULT_DRIVE_GLOB = (
    "~/Library/CloudStorage/GoogleDrive-*/我的雲端硬碟/Ben_Vault/"
    "50-Family-School/再興中學"
)


def resolve_drive_school_dir() -> Path | None:
    matches = glob.glob(str(Path(DEFAULT_DRIVE_GLOB).expanduser()))
    if matches:
        return Path(matches[0]).resolve()
    return None


def safe_folder_name(text: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "_", str(text or "").strip())
    cleaned = re.sub(r"\s+", "_", cleaned)
    return cleaned[:50] or "未命名作業"


def extract_pocket_id(manifest: dict) -> str:
    explicit = str(manifest.get("pocketId") or "").strip().upper()
    if explicit:
        return explicit
    blob = f"{manifest.get('target', '')} {manifest.get('note', '')}"
    m = re.search(r"\b(PK-\d{4}-[A-Z]+)\b", blob, flags=re.IGNORECASE)
    return m.group(1).upper() if m else ""


def load_pocket_answer_key(pocket_id: str) -> tuple[str, str, dict | None]:
    """Return (date_str, json_path_str, answer_key_dict) for a PK-* pocket quiz if present."""
    if not pocket_id:
        return "", "", None
    pocket_dir = REPO_DIR / "data" / "pocket_quizzes"
    index_fp = pocket_dir / "index.json"
    candidate_dates: list[str] = []
    if index_fp.exists():
        try:
            idx = json.loads(index_fp.read_text(encoding="utf-8"))
            for sh in idx.get("sheets", []):
                if str(sh.get("id", "")).upper() == pocket_id and sh.get("date"):
                    candidate_dates.append(str(sh["date"]))
        except Exception:
            pass

    json_files = [pocket_dir / f"{d}.json" for d in candidate_dates if (pocket_dir / f"{d}.json").exists()]
    if not json_files and pocket_dir.exists():
        json_files = [p for p in sorted(pocket_dir.glob("20*.json"), reverse=True)]

    for fp in json_files:
        try:
            bundle = json.loads(fp.read_text(encoding="utf-8"))
        except Exception:
            continue
        for sh in bundle.get("sheets", []):
            if str(sh.get("id", "")).upper() == pocket_id:
                key_summary = {
                    "id": sh.get("id"),
                    "date": sh.get("date", bundle.get("date", "")),
                    "subject": sh.get("subject", ""),
                    "title": sh.get("title", ""),
                    "questions": [
                        {
                            "no": q.get("no"),
                            "answer": q.get("answer"),
                            "mustCircle": q.get("mustCircle", ""),
                            "explanation": q.get("explanation", ""),
                        }
                        for q in sh.get("questions", [])
                    ],
                    "microWrite": sh.get("microWrite") or {},
                }
                return str(key_summary["date"]), str(fp.resolve()), key_summary
    return "", "", None


def archive_to_google_drive(manifest: dict, mp: Path, repo_root: Path, drive_school_dir: Path | None) -> str | None:
    if drive_school_dir is None or not drive_school_dir.exists():
        return None

    date_str = manifest.get("date") or "unknown-date"
    subj_name = manifest.get("subjectName") or manifest.get("subjectId") or "科目"
    target_short = safe_folder_name(manifest.get("target") or manifest.get("id"))
    sub_id_tail = str(manifest.get("id") or "")[-10:]

    dest_dir = drive_school_dir / "上傳作業與考卷歸檔" / date_str / f"{subj_name}_{target_short}_{sub_id_tail}"
    dest_dir.mkdir(parents=True, exist_ok=True)

    # Copy all uploaded photos / PDFs
    for idx, rel in enumerate(manifest.get("files", []), start=1):
        src_fp = (repo_root / rel).resolve()
        if src_fp.exists():
            ext = src_fp.suffix or ".jpg"
            dest_fp = dest_dir / f"{subj_name}_{date_str}_p{idx}{ext}"
            if not dest_fp.exists() or dest_fp.stat().st_size != src_fp.stat().st_size:
                shutil.copy2(src_fp, dest_fp)

    # Always write/update human-readable summary + raw json in Drive folder
    shutil.copy2(mp, dest_dir / "submission_record.json")
    md_lines = [
        f"# {subj_name}｜{manifest.get('target', '')}",
        f"- **上傳日期**：{date_str}（`{manifest.get('uploadedAt', '')}`）",
        f"- **類別**：{manifest.get('type', '')}",
        f"- **批改狀態**：{manifest.get('status', 'uploaded')}（teacherReviewed={manifest.get('teacherReviewed', False)}）",
    ]
    if manifest.get("scoreText"):
        md_lines.append(f"- **得分**：{manifest['scoreText']}")
    if manifest.get("wrongQuestions"):
        md_lines.append(f"- **錯題題號**：{', '.join(manifest['wrongQuestions'])}")
    md_lines.extend([
        f"- **學生備註**：{manifest.get('note') or '無'}",
        f"- **老師評語**：{manifest.get('feedback') or '待批改'}",
    ])
    if manifest.get("conceptCorrection"):
        md_lines.extend(["", "## 老師觀念訂正 ＆ 接下來加強重點", manifest["conceptCorrection"]])
    (dest_dir / "批改紀錄.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    return str(dest_dir)


def main() -> None:
    for rdir in SUBMISSIONS_REPOS:
        if rdir.exists():
            subprocess.run(
                ["git", "pull", "--rebase", "origin", "main"],
                cwd=rdir,
                capture_output=True,
                text=True,
            )

    drive_school_dir = resolve_drive_school_dir()
    pending_items = []
    archived_count = 0
    seen_ids: set[str] = set()

    for rdir in SUBMISSIONS_REPOS:
        sdir = rdir / "submissions"
        if not sdir.exists():
            continue
        for mp_str in sorted(glob.glob(str(sdir / "**" / "*.json"), recursive=True)):
            mp = Path(mp_str)
            try:
                manifest = json.loads(mp.read_text(encoding="utf-8"))
            except Exception:
                continue

            sub_id = str(manifest.get("id") or "")
            if sub_id and sub_id in seen_ids:
                continue
            if sub_id:
                seen_ids.add(sub_id)

            drive_path = archive_to_google_drive(manifest, mp, rdir, drive_school_dir)
            if drive_path:
                archived_count += 1

            if manifest.get("teacherReviewed") is True:
                continue

            abs_files = [str((rdir / rel).resolve()) for rel in manifest.get("files", [])]
            pocket_id = extract_pocket_id(manifest)
            pk_date, pk_json_path, pk_answer_key = load_pocket_answer_key(pocket_id)

            item = {
                "repoDir": str(rdir.resolve()),
                "manifestPath": str(mp.resolve()),
                "driveArchiveDir": drive_path or "",
                "id": manifest.get("id"),
                "date": manifest.get("date"),
                "subjectId": manifest.get("subjectId"),
                "subjectName": manifest.get("subjectName"),
                "type": manifest.get("type"),
                "isCustomExtra": bool(manifest.get("isCustomExtra")),
                "target": manifest.get("target"),
                "note": manifest.get("note", ""),
                "status": manifest.get("status", "uploaded"),
                "files": abs_files,
            }
            if pocket_id:
                item["pocketQuizId"] = pocket_id
                item["pocketQuizDate"] = pk_date
                item["pocketQuizJsonPath"] = pk_json_path
                item["pocketAnswerKey"] = pk_answer_key
                item["writeBackContract"] = (
                    "批改後寫回 manifestPath："
                    "status='verified'|'retry', teacherReviewed=true, gradedAt=<ISO8601>, "
                    "scoreText='8/8', wrongQuestions=['Q3'], feedback='...', conceptCorrection='...'；"
                    "再執行 `python3 scripts/sync_from_obsidian.py --push` 自動同步至 data/pocket_quizzes/index.json 與網頁。"
                )
            pending_items.append(item)

    if not pending_items:
        print(f"NO_NEW_SUBMISSIONS (drive_archived_total={archived_count})")
        return

    print(json.dumps(pending_items, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
