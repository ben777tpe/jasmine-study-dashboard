#!/usr/bin/env python3
"""
Nano Banana Teacher Red-Pen Exam Photo Annotator (v12.9)
--------------------------------------------------------
Directly edits Jasmine's uploaded exam / pocket-quiz photos using Gemini Nano Banana
(gemini-2.5-flash-image / gemini-3.1-flash-image-preview) to draw realistic teacher
red-pen marks (big red checkmark for all-correct pages; red circles/X + Traditional
Chinese "correct direction" margin notes for wrong questions) right onto the original
uploaded images.

Privacy-first:
  Original photos and annotated *_graded.png files stay strictly inside the PRIVATE
  `ben777tpe/jasmine-submissions` repository, never in the public dashboard repo.

Zero third-party dependencies (Python 3.9+ stdlib only).

Usage examples:
  # Option A: Direct GitHub API mode (no local clone of jasmine-submissions needed!)
  GEMINI_API_KEY="AIza..." GITHUB_TOKEN="ghp_..." \
    python3 scripts/annotate_graded_photo.py --date 2026-12-11

  # Option B: Annotate a single paper ID
  GEMINI_API_KEY="AIza..." GITHUB_TOKEN="ghp_..." \
    python3 scripts/annotate_graded_photo.py --id SCH-1211-SCI

  # Option C: Local folder mode (if you already cloned jasmine-submissions locally)
  GEMINI_API_KEY="AIza..." \
    python3 scripts/annotate_graded_photo.py --date 2026-12-11 \
      --submissions-dir ../jasmine-submissions
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_MODEL = "gemini-2.5-flash-image"
DEFAULT_SUBMISSIONS_REPO = "ben777tpe/jasmine-submissions"
DEFAULT_GRADED_JSON = Path(__file__).resolve().parent.parent / "data" / "graded_papers.json"


def build_red_pen_prompt(
    paper: dict[str, Any],
    page_index: int,
    total_pages: int,
) -> str:
    """Construct a precise Nano Banana image-editing prompt for teacher red-pen grading."""
    page_anns = paper.get("pageAnnotations") or []
    page_info = page_anns[page_index] if page_index < len(page_anns) else None

    all_wrong_items = paper.get("wrongItems") or []
    if page_info is not None:
        page_all_correct = bool(page_info.get("allCorrect", False))
        wrong_nos = {str(n).strip().upper() for n in (page_info.get("wrongNos") or [])}
        if wrong_nos:
            page_wrong_items = [
                w for w in all_wrong_items
                if str(w.get("no", "")).strip().upper() in wrong_nos
            ]
        else:
            page_wrong_items = [] if page_all_correct else all_wrong_items
    else:
        page_all_correct = bool(paper.get("allCorrect", False)) and not all_wrong_items
        page_wrong_items = all_wrong_items

    score_display = (
        str(paper["scoreNum"])
        if isinstance(paper.get("scoreNum"), (int, float))
        else str(paper.get("scoreText") or ("100" if page_all_correct else ""))
    )
    stamp = paper.get("stampText") or ("全對！" if page_all_correct else "訂正加油")
    page_tag = f"（第 {page_index + 1}/{total_pages} 頁）" if total_pages > 1 else ""

    base_rules = (
        "You are editing a real photograph of a Taiwanese junior-high student's handwritten exam or worksheet. "
        "CRITICAL PRESERVATION RULES: Keep 100% of the original photograph intact—the exact paper texture, "
        "lighting, shadows, camera perspective, printed text, and every single stroke of the student's pencil/pen "
        "handwriting must remain completely unchanged. ONLY add realistic red ballpoint/felt-tip teacher grading "
        "ink (#C91E1A) naturally drawn on top of the paper surface as if a real Taiwanese teacher graded it by hand. "
        "All added Chinese text MUST be crisp, legible Traditional Chinese (繁體中文)."
    )

    if page_all_correct or not page_wrong_items:
        score_line = (
            f"In the top-right empty margin, hand-write the red score '{score_display}' with two classic red "
            f"underlines and a short red praise note '{stamp}'."
            if page_index == 0 and score_display
            else f"In the top-right margin, write a neat red note '本頁全對！' in Traditional Chinese."
        )
        return (
            f"{base_rules}\n\n"
            f"GRADING RESULT FOR THIS PAGE {page_tag}: ALL QUESTIONS ON THIS PAGE ARE 100% CORRECT.\n"
            f"WHAT TO DRAW IN RED INK:\n"
            f"1. Draw ONE big, bold, confident, natural hand-drawn red checkmark (✓) sweeping across the main "
            f"question area of the paper (semi-transparent red ink so all printed text and student writing remain clearly readable underneath).\n"
            f"2. {score_line}\n"
            f"3. Do NOT draw any X marks or red circles. Keep the red strokes authentic and clean."
        )

    wrong_bullets = []
    for item in page_wrong_items:
        qno = item.get("no", "錯題")
        mistake = item.get("studentMistake", "")
        ans = item.get("correctAnswer", "")
        direction = item.get("direction", "")
        # Keep margin note concise so Nano Banana renders Traditional Chinese cleanly
        short_dir = direction[:42] + ("…" if len(direction) > 42 else "")
        wrong_bullets.append(
            f"- Question {qno}: draw a clear red circle or red diagonal slash/X (✗) on the wrong answer"
            f"{f' ({mistake})' if mistake else ''}; next to it in the margin, draw a red arrow '→' and write "
            f"legible Traditional Chinese red-pen note: '正解：{ans}｜方向：{short_dir}'"
        )

    wrong_block = "\n".join(wrong_bullets)
    score_line = (
        f"In the top-right margin, hand-write the red score '{score_display}' with two classic red underlines."
        if page_index == 0 and score_display
        else "In the top-right margin, write a neat red note '紅筆訂正' in Traditional Chinese."
    )

    return (
        f"{base_rules}\n\n"
        f"GRADING RESULT FOR THIS PAGE {page_tag}: MOST QUESTIONS ARE CORRECT, WITH SPECIFIC WRONG ITEM(S) BELOW.\n"
        f"WHAT TO DRAW IN RED INK:\n"
        f"1. {score_line}\n"
        f"2. Put small, neat red checkmarks (✓) beside the correctly answered questions on this page.\n"
        f"3. Mark the wrong question(s) clearly in red ink with Traditional Chinese direction notes:\n"
        f"{wrong_block}\n"
        f"4. Place the red handwritten notes in nearby blank margins with short red arrows pointing to the exact question "
        f"so they do not obscure the original question text."
    )


def call_nano_banana(
    image_bytes: bytes,
    mime_type: str,
    prompt: str,
    api_key: str,
    model: str,
) -> tuple[bytes, str]:
    """Call Gemini Nano Banana image-editing endpoint and return (output_bytes, out_mime)."""
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {
            "responseModalities": ["IMAGE"],
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini API HTTP {exc.code}: {err_text[:600]}") from exc

    candidates = body.get("candidates") or []
    for cand in candidates:
        parts = (cand.get("content") or {}).get("parts") or []
        for part in parts:
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                out_mime = inline.get("mimeType") or inline.get("mime_type") or "image/png"
                return base64.b64decode(inline["data"]), out_mime

    raise RuntimeError(f"Nano Banana returned no image data. Raw response keys: {list(body.keys())}")


def gh_api_request(
    url: str,
    token: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    accept: str = "application/vnd.github+json",
) -> tuple[int, bytes]:
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": accept,
        "User-Agent": "jasmine-study-dashboard-annotator/12.9",
    }
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def fetch_original_image(
    rel_path: str,
    submissions_dir: Path | None,
    gh_repo: str,
    gh_token: str | None,
) -> tuple[bytes, str]:
    mime_type = mimetypes.guess_type(rel_path)[0] or "image/jpeg"
    if submissions_dir is not None:
        local_file = submissions_dir / rel_path
        if not local_file.is_file():
            raise FileNotFoundError(f"Local image not found: {local_file}")
        return local_file.read_bytes(), mime_type

    if not gh_token:
        raise RuntimeError("Set GITHUB_TOKEN or pass --submissions-dir to read private submission photos.")
    encoded = "/".join(urllib.parse.quote(seg, safe="") for seg in rel_path.split("/"))
    url = f"https://api.github.com/repos/{gh_repo}/contents/{encoded}"
    status, data = gh_api_request(url, gh_token, accept="application/vnd.github.raw+json")
    if status != 200:
        raise RuntimeError(f"GitHub download failed ({status}) for {rel_path}: {data[:200]!r}")
    return data, mime_type


def save_graded_image(
    rel_path: str,
    img_bytes: bytes,
    submissions_dir: Path | None,
    gh_repo: str,
    gh_token: str | None,
    commit_msg: str,
) -> None:
    if submissions_dir is not None:
        out_file = submissions_dir / rel_path
        out_file.parent.mkdir(parents=True, exist_ok=True)
        out_file.write_bytes(img_bytes)
        print(f"  [saved locally] {out_file}")
        return

    if not gh_token:
        raise RuntimeError("Set GITHUB_TOKEN or pass --submissions-dir to save graded photos.")

    encoded = "/".join(urllib.parse.quote(seg, safe="") for seg in rel_path.split("/"))
    url = f"https://api.github.com/repos/{gh_repo}/contents/{encoded}"

    # Check if file exists to grab its SHA for update
    status, existing = gh_api_request(url, gh_token, method="GET")
    sha = None
    if status == 200:
        try:
            sha = json.loads(existing.decode("utf-8")).get("sha")
        except Exception:
            sha = None

    payload: dict[str, Any] = {
        "message": commit_msg,
        "content": base64.b64encode(img_bytes).decode("ascii"),
    }
    if sha:
        payload["sha"] = sha

    put_status, put_resp = gh_api_request(url, gh_token, method="PUT", payload=payload)
    if put_status not in (200, 201):
        raise RuntimeError(f"GitHub upload failed ({put_status}) for {rel_path}: {put_resp[:300]!r}")
    print(f"  [uploaded to private repo] {gh_repo}/{rel_path}")


def collect_target_papers(data: dict[str, Any], target_date: str | None, target_id: str | None) -> list[dict[str, Any]]:
    papers: list[dict[str, Any]] = []
    for p in (data.get("pocketPapers") or {}).values():
        papers.append(p)
    for p in data.get("schoolPapers") or []:
        papers.append(p)

    selected: list[dict[str, Any]] = []
    for p in papers:
        originals = p.get("originalImages") or []
        if not originals:
            continue
        if target_id and str(p.get("id", "")).upper() != target_id.upper():
            continue
        if target_date and str(p.get("date", "")) != target_date:
            continue
        selected.append(p)
    return selected


def derive_graded_path(orig_path: str) -> str:
    p = Path(orig_path)
    return str(p.with_name(f"{p.stem}_graded.png")).replace("\\", "/")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Draw teacher red-pen marks directly onto Jasmine's uploaded exam photos via Nano Banana."
    )
    parser.add_argument("--date", help="Process all papers on this date (YYYY-MM-DD), e.g. 2026-12-11")
    parser.add_argument("--id", help="Process a single paper ID, e.g. PK-1211-ENG or SCH-1211-SCI")
    parser.add_argument("--all", action="store_true", help="Process all papers with originalImages")
    parser.add_argument("--model", default=os.environ.get("NANO_BANANA_MODEL", DEFAULT_MODEL),
                        help=f"Gemini image-editing model (default: {DEFAULT_MODEL})")
    parser.add_argument("--graded-json", type=Path, default=DEFAULT_GRADED_JSON,
                        help="Path to data/graded_papers.json")
    parser.add_argument("--submissions-dir", type=Path, default=None,
                        help="Optional local clone path of ben777tpe/jasmine-submissions (skips GitHub API)")
    parser.add_argument("--submissions-repo", default=DEFAULT_SUBMISSIONS_REPO,
                        help=f"Private GitHub repo (default: {DEFAULT_SUBMISSIONS_REPO})")
    parser.add_argument("--dry-run", action="store_true", help="Print prompts without calling Gemini API")
    args = parser.parse_args()

    if not (args.date or args.id or args.all):
        parser.error("Specify --date YYYY-MM-DD, --id PAPER_ID, or --all")

    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    gh_token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")

    if not args.dry_run and not api_key:
        print("Error: GEMINI_API_KEY environment variable is required.", file=sys.stderr)
        return 1

    data = json.loads(args.graded_json.read_text(encoding="utf-8"))
    targets = collect_target_papers(data, args.date, args.id)
    if not targets:
        print("No matching papers with originalImages found in graded_papers.json.")
        return 0

    print(f"Found {len(targets)} paper(s) to annotate with model={args.model}.")
    json_dirty = False

    for paper in targets:
        pid = paper.get("id", "UNKNOWN")
        originals = paper.get("originalImages") or []
        graded_paths = list(paper.get("gradedImages") or [])
        while len(graded_paths) < len(originals):
            graded_paths.append(derive_graded_path(originals[len(graded_paths)]))

        print(f"\n==> [{pid}] {paper.get('subject', '')} · {paper.get('title', '')} ({len(originals)} page(s))")
        for idx, orig_rel in enumerate(originals):
            out_rel = graded_paths[idx]
            prompt = build_red_pen_prompt(paper, idx, len(originals))
            if args.dry_run:
                print(f"  [dry-run page {idx + 1}] {orig_rel} -> {out_rel}")
                print(f"  prompt preview: {prompt[:260]}...\n")
                continue

            print(f"  [page {idx + 1}/{len(originals)}] downloading {orig_rel} ...")
            orig_bytes, mime_type = fetch_original_image(
                orig_rel, args.submissions_dir, args.submissions_repo, gh_token
            )
            print(f"  [page {idx + 1}/{len(originals)}] calling Nano Banana ({args.model}) ...")
            out_bytes, _ = call_nano_banana(orig_bytes, mime_type, prompt, api_key, args.model)
            save_graded_image(
                out_rel,
                out_bytes,
                args.submissions_dir,
                args.submissions_repo,
                gh_token,
                commit_msg=f"chore(graded): Nano Banana red-pen annotation for {pid} p.{idx + 1}",
            )

        if paper.get("gradedImages") != graded_paths:
            paper["gradedImages"] = graded_paths
            json_dirty = True

    if json_dirty and not args.dry_run:
        args.graded_json.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"\nUpdated {args.graded_json} with gradedImages paths.")

    print("\nAll done!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
