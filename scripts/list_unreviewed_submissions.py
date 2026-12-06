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
        f"- **學生備註**：{manifest.get('note') or '無'}",
        f"- **老師評語**：{manifest.get('feedback') or '待批改'}",
    ]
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
            pending_items.append(
                {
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
                    "files": abs_files,
                }
            )

    if not pending_items:
        print(f"NO_NEW_SUBMISSIONS (drive_archived_total={archived_count})")
        return

    print(json.dumps(pending_items, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
