#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GitHub Actions 即時批改與進度更新腳本 (grade_submission.py)
嚴格遵守「去識別化」與「去 AI 味（真人國二學科老師口吻）」規範，並同步寫入 data.json 與 data/*.json。
"""

import base64
import datetime
import glob
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
DASHBOARD_DATA_PATH = Path(os.environ.get("DASHBOARD_DATA_PATH", "data.json"))
MODULES_DIR = Path(os.environ.get("DASHBOARD_MODULES_DIR", "data"))
SUBMISSIONS_DIR = Path(os.environ.get("SUBMISSIONS_DIR", "submissions"))
WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"]


def call_gemini_vision(prompt_text: str, file_paths: list[Path]) -> dict:
    parts = [{"text": prompt_text}]
    for fp in file_paths:
        if not fp.exists():
            continue
        mime, _ = mimetypes.guess_type(str(fp))
        if not mime:
            mime = "application/pdf" if fp.suffix.lower() == ".pdf" else "image/jpeg"
        b64 = base64.b64encode(fp.read_bytes()).decode("ascii")
        parts.append({"inlineData": {"mimeType": mime, "data": b64}})

    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    body_bytes = json.dumps(payload).encode("utf-8")

    for model in ("gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={API_KEY}"
        req = urllib.request.Request(
            url, data=body_bytes, headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
                text = raw["candidates"][0]["content"]["parts"][0]["text"]
                return json.loads(text)
        except urllib.error.HTTPError as err:
            err_body = ""
            try:
                err_body = err.read().decode("utf-8")[:200]
            except Exception:
                pass
            print(f"[WARN] Model {model} failed ({err.code}): {err_body}", file=sys.stderr)
            continue
        except Exception as err:
            print(f"[WARN] Model {model} failed: {err}", file=sys.stderr)
            continue

    raise RuntimeError("Gemini 模型呼叫失敗，請檢查 GEMINI_API_KEY 與配額。")


def rebalance_schedule(data: dict, today: datetime.date):
    today_str = today.strftime("%Y-%m-%d")
    logs = data.get("dailyLogs") or []
    active_quizzes = [l for l in logs if l.get("quiz") and l.get("status") != "verified"]

    tasks = data.get("dailyTasks") or []
    verified = [t for t in tasks if t.get("status") == "verified"]
    pending = [t for t in tasks if t.get("status") != "verified"]

    urgent_ids = set()
    for q in active_quizzes:
        q_blob = f"{q.get('content', '')} {q.get('quiz', '')}".lower()
        for t in pending:
            if t.get("subjectId") == q.get("subjectId"):
                code = str(t.get("unitCode") or "").lower()
                if not code or code in q_blob:
                    urgent_ids.add(t["id"])
                    break

    urgent_list = []
    normal_list = []
    for t in pending:
        if t["id"] in urgent_ids:
            t["date"] = today_str
            t["weekday"] = WEEKDAYS[today.weekday()]
            urgent_list.append(t)
        else:
            normal_list.append(t)

    normal_list.sort(key=lambda x: (0 if x.get("status") == "retry" else 1, str(x.get("date") or "")))

    day_counts = {today_str: len(urgent_list)}
    cursor = today

    for t in normal_list:
        orig_str = str(t.get("date") or today_str)
        try:
            orig_dt = datetime.date.fromisoformat(orig_str)
        except ValueError:
            orig_dt = today

        target = orig_dt if orig_dt > cursor else cursor
        while True:
            t_str = target.strftime("%Y-%m-%d")
            is_wknd = target.weekday() >= 5
            cap = 3 if is_wknd else 2
            if day_counts.get(t_str, 0) < cap:
                break
            target += datetime.timedelta(days=1)

        t_str = target.strftime("%Y-%m-%d")
        day_counts[t_str] = day_counts.get(t_str, 0) + 1
        cursor = target
        t["date"] = t_str
        t["weekday"] = WEEKDAYS[target.weekday()]

    data["dailyTasks"] = urgent_list + normal_list + verified


def write_split_modules(data: dict):
    MODULES_DIR.mkdir(parents=True, exist_ok=True)
    (MODULES_DIR / "meta.json").write_text(json.dumps(data.get("meta", {}), ensure_ascii=False, indent=2), encoding="utf-8")
    (MODULES_DIR / "schedule.json").write_text(
        json.dumps(
            {
                "weeklyQuizzes": data.get("weeklyQuizzes", []),
                "dailyTasks": data.get("dailyTasks", []),
                "dailyLogs": data.get("dailyLogs", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (MODULES_DIR / "strategy.json").write_text(
        json.dumps(data.get("strategy", {}), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (MODULES_DIR / "weaknesses.json").write_text(
        json.dumps(
            {
                "weeklyReport": data.get("weeklyReport", {}),
                "rootPatterns": data.get("rootPatterns", []),
                "weaknesses": data.get("weaknesses", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (MODULES_DIR / "subjects.json").write_text(
        json.dumps(
            {
                "subjects": data.get("subjects", []),
                "units": data.get("units", []),
                "practiceExams": data.get("practiceExams", []),
                "submissions": data.get("submissions", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )


def process_manifest(manifest_path: Path, data: dict, today_str: str, now_label: str) -> bool:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    is_unreviewed = (
        manifest.get("status") == "pending_review"
        or (manifest.get("status") == "verified" and manifest.get("teacherReviewed") is False)
    )
    if not is_unreviewed:
        return False

    sub_id = manifest["id"]
    subj_id = manifest["subjectId"]
    target = manifest.get("target", "")
    sub_type = manifest.get("type", "homework")
    note = manifest.get("note", "")
    files = [Path(p) for p in manifest.get("files", [])]

    subj_obj = next((s for s in data.get("subjects", []) if s.get("id") == subj_id), None)
    subj_units = [u for u in data.get("units", []) if u.get("subjectId") == subj_id]
    subj_weaks = [w for w in data.get("weaknesses", []) if w.get("subjectId") == subj_id]
    subj_tasks = [t for t in data.get("dailyTasks", []) if t.get("subjectId") == subj_id and t.get("status") != "verified"]

    prompt = f"""你是台灣國中家教老師，正在批改學生 Jasmine 剛傳上來的「{manifest.get('subjectName')}」作業或考卷照片。
上傳資訊：
- 類型：{sub_type}
- 對應項目：{target}
- 學生備註：{note or '無'}

目前該科狀態：{json.dumps(subj_obj or {}, ensure_ascii=False)}
目前該科單元：{json.dumps(subj_units, ensure_ascii=False)}
目前該科弱點：{json.dumps(subj_weaks, ensure_ascii=False)}
目前該科待完成課表：{json.dumps(subj_tasks, ensure_ascii=False)}

【寫作規範（嚴格去 AI 味 ＋ 去識別化）】：
1. 一律稱呼學生 Jasmine，禁止出現真實中文姓名、校名、班級、座號、學號或老師姓名。
2. 禁止使用 AI 罐頭詞或誇飾詞（嚴禁：全方位、賦能、閉環、抓手、結構性漏水、奪分槓桿、螺旋排雷、護城河、值得注意的是、總而言之）。
3. 禁止使用驚嘆號熱血口號或心理諮商式安慰。直接講具體題號、哪一步算錯、哪個字寫錯、下次怎麼改，句子長短自然交錯。

請輸出以下 JSON：
{{
  "overallStatus": "verified" 或 "retry",
  "feedback": "50字內簡短批改總結（例如哪幾頁完成、整體表現）",
  "conceptCorrection": "若有錯題、觀念混淆或漏寫，請像老師改考卷一樣逐點列出『題號：錯在哪 ➔ 正確觀念怎麼想』；若全對無須修正請填空字串",
  "updatedOneLineFocus": "28字內本週這科最該顧好的一件事",
  "matchedTaskId": "對應課表 id 如 T01，無則空字串",
  "matchedUnitId": "對應單元 id 如 sci-5-1，無則空字串",
  "unlockStages": {{"concept": true/false, "practice": true/false, "explain": true/false}},
  "resolvedWeaknessIds": ["這次已確定重算全對的弱點 id 如 W01"],
  "newWeaknesses": [
    {{
      "unit": "具體錯的考點名稱",
      "evidence": "從哪一題發現的（去識別化）",
      "tip": "下次遇到這題具體怎麼做才會對",
      "linkedSchedule": "建議排入複習時機"
    }}
  ]
}}"""

    ai_res = {}
    if API_KEY:
        try:
            ai_res = call_gemini_vision(prompt, files)
        except Exception as err:
            print(f"[WARN] AI vision grading skipped, marking uploaded item OK directly: {err}", file=sys.stderr)
            ai_res = {}

    # 學生上傳完成即預設標為 verified (OK)，除非 AI 明確判斷需要 retry
    overall_status = "retry" if ai_res.get("overallStatus") == "retry" else "verified"
    feedback = str(ai_res.get("feedback") or "✓ 已上傳完成（OK）").strip()
    concept_correction = str(ai_res.get("conceptCorrection") or "").strip()

    if subj_obj is not None and ai_res.get("updatedOneLineFocus"):
        subj_obj["oneLineFocus"] = str(ai_res["updatedOneLineFocus"]).strip()

    if "strategy" in data and isinstance(data["strategy"], dict):
        data["strategy"]["updatedAt"] = now_label
        data["strategy"]["latestNote"] = f"{now_label} 剛改完「{manifest.get('subjectName')}・{target}」：{feedback}"

    matched_tid = str(ai_res.get("matchedTaskId") or "").strip()
    for t in data.get("dailyTasks", []):
        if (matched_tid and t["id"] == matched_tid) or (t["id"] in target):
            t["status"] = overall_status
            t["feedback"] = feedback
            if concept_correction:
                t["conceptCorrection"] = concept_correction
            if overall_status == "verified":
                u_code = str(t.get("unitCode") or "").lower()
                for lg in data.get("dailyLogs", []):
                    if lg.get("subjectId") == subj_id and (
                        not u_code or u_code in f"{lg.get('content', '')} {lg.get('quiz', '')}".lower()
                    ):
                        lg["status"] = "verified"

    for ex in data.get("practiceExams", []):
        if ex.get("id") and ex["id"] in target:
            ex["status"] = overall_status
            ex["feedback"] = feedback

    matched_uid = str(ai_res.get("matchedUnitId") or "").strip()
    unlock = ai_res.get("unlockStages") or {}
    for u in data.get("units", []):
        if matched_uid and u["id"] == matched_uid:
            for k in ("concept", "practice", "explain"):
                if unlock.get(k) is True:
                    u["stages"][k] = True
            u["evidence"] = f"{today_str} 批改紀錄：{feedback[:60]}"

    resolved_ids = set(ai_res.get("resolvedWeaknessIds") or [])
    for w in data.get("weaknesses", []):
        if w["id"] in resolved_ids:
            w["status"] = "resolved"
            w["evidence"] = f"{today_str} 重算全對，已過關"

    existing_cnt = len(data.get("weaknesses", []))
    subj_name = manifest.get("subjectName", subj_id)
    for idx, nw in enumerate(ai_res.get("newWeaknesses") or [], start=1):
        new_id = f"W{existing_cnt + idx:02d}"
        data.setdefault("weaknesses", []).insert(
            0,
            {
                "id": new_id,
                "subjectId": subj_id,
                "subject": subj_name,
                "category": "weekly",
                "unit": nw.get("unit") or target,
                "evidence": nw.get("evidence") or f"{today_str} 作業／考卷批改",
                "tip": nw.get("tip") or "",
                "progressNote": "",
                "linkedSchedule": nw.get("linkedSchedule") or "近期課表複習",
                "addedDate": today_str,
                "status": "active",
            },
        )

    manifest["status"] = overall_status
    manifest["feedback"] = feedback
    if concept_correction:
        manifest["conceptCorrection"] = concept_correction
    if ai_res:
        manifest["teacherReviewed"] = True
    manifest["gradedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    subs = data.setdefault("submissions", [])
    subs = [s for s in subs if s.get("id") != sub_id]
    subs.insert(0, manifest)
    data["submissions"] = subs[:80]
    data["meta"]["lastUpdated"] = today_str
    data["meta"]["updatedAt"] = now_label
    return True


def main():
    if not API_KEY:
        print("[WARN] 未設定 GEMINI_API_KEY，將直接把已上傳項目更新為 OK (verified)。", file=sys.stderr)

    if not DASHBOARD_DATA_PATH.exists():
        print(f"[ERROR] 找不到 {DASHBOARD_DATA_PATH}", file=sys.stderr)
        sys.exit(1)

    tz_tw = datetime.timezone(datetime.timedelta(hours=8))
    now_tw = datetime.datetime.now(tz_tw)
    today = now_tw.date()
    today_str = today.strftime("%Y-%m-%d")
    now_label = now_tw.strftime("%Y-%m-%d %H:%M")

    data = json.loads(DASHBOARD_DATA_PATH.read_text(encoding="utf-8"))
    manifests = sorted(Path(p) for p in glob.glob(str(SUBMISSIONS_DIR / "**" / "*.json"), recursive=True))

    changed = False
    for mp in manifests:
        if process_manifest(mp, data, today_str, now_label):
            print(f"[OK] 已批改：{mp}")
            changed = True

    if changed:
        rebalance_schedule(data, today)
        DASHBOARD_DATA_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        write_split_modules(data)
    print(f"[DONE] changed={changed}, schedule updated for {today_str}.")


if __name__ == "__main__":
    main()
