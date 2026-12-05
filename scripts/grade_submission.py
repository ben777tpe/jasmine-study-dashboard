#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GitHub Actions 即時 AI 批改與首頁動態戰略更新引擎 (grade_submission.py - v5)
觸發時機：當學生／家長在網頁點選「上傳考卷 / 作答」推送 submissions/**/*.json 後立即啟動。
"""

import base64
import datetime
import glob
import json
import mimetypes
import os
import sys
import urllib.request
from pathlib import Path

API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
DASHBOARD_DATA_PATH = Path(os.environ.get("DASHBOARD_DATA_PATH", "data.json"))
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
        parts.append({"inline_data": {"mime_type": mime, "data": b64}})

    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    body_bytes = json.dumps(payload).encode("utf-8")

    for model in ("gemini-2.5-pro", "gemini-2.5-flash"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={API_KEY}"
        req = urllib.request.Request(
            url, data=body_bytes, headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
                text = raw["candidates"][0]["content"]["parts"][0]["text"]
                return json.loads(text)
        except Exception as err:
            print(f"[WARN] Model {model} failed: {err}", file=sys.stderr)
            continue

    raise RuntimeError("所有 Gemini 模型呼叫皆失敗，請檢查 GEMINI_API_KEY 與配額。")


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
            cap = 2 if is_wknd else 1
            if day_counts.get(t_str, 0) < cap:
                break
            target += datetime.timedelta(days=1)

        t_str = target.strftime("%Y-%m-%d")
        day_counts[t_str] = day_counts.get(t_str, 0) + 1
        cursor = target
        t["date"] = t_str
        t["weekday"] = WEEKDAYS[target.weekday()]

    data["dailyTasks"] = urgent_list + normal_list + verified


def process_manifest(manifest_path: Path, data: dict, today_str: str, now_label: str) -> bool:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("status") != "pending_review":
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

    prompt = f"""你是國中資深學科戰略教練（目標協助 Jasmine 衝刺班排前 3、校排前 50）。學生剛上傳了一份「{manifest.get('subjectName')}」作答或考卷照片。
上傳資訊：
- 類型：{sub_type}
- 對應單元／頁碼：{target}
- 學生備註：{note or '無'}

目前該科首頁弱點與高分打法：
{json.dumps(subj_obj or {}, ensure_ascii=False)}

目前該科追蹤中的單元：
{json.dumps(subj_units, ensure_ascii=False)}

目前該科待清零的弱點：
{json.dumps(subj_weaks, ensure_ascii=False)}

目前該科未完成的排程任務：
{json.dumps(subj_tasks, ensure_ascii=False)}

請仔細檢視圖片中的每一題作答、手寫算式與紅筆批改痕跡，嚴格遵守「去識別化（不可出現真實校名、班級、座號、學號、學生中文真名或老師姓名，一律稱呼 Jasmine 或直接對話）」輸出以下 JSON 結構：
{{
  "overallStatus": "verified" 或 "retry",
  "feedback": "100字內具體批改結論：點出哪幾題寫得好、哪幾題錯在什麼陷阱，以及下一步怎麼改",
  "updatedCurrentWeakness": "整合本次作答後，更新該科首頁『目前弱點是什麼』（80~130字，具體點出最新盲點與數據證據）",
  "updatedHowToScoreHigh": [
    "更新該科首頁『怎麼做才能拿高分』步驟 1（具體口訣、公式檢核或解題SOP）",
    "步驟 2",
    "步驟 3"
  ],
  "matchedTaskId": "若對應上述排程任務填其 id（如 T01），否則空字串",
  "matchedUnitId": "若對應上述單元填其 id（如 sci-5-1），否則空字串",
  "unlockStages": {{"concept": true/false, "practice": true/false, "explain": true/false}},
  "resolvedWeaknessIds": ["若本次上傳證明某既有弱點已完全重算正確，填入其 id 如 W01"],
  "newWeaknesses": [
    {{
      "unit": "單元與具體考點名稱",
      "category": "觀念混淆 / 公式換算失誤 / 讀題陷阱 / 計算粗心",
      "severity": "high" 或 "medium",
      "tip": "具體怎麼加強（寫清楚判斷口訣、公式列法或該練哪類變形題）",
      "evidence": "本次上傳作答的具體錯題觀察（去識別化）"
    }}
  ]
}}"""

    ai_res = call_gemini_vision(prompt, files)
    overall_status = ai_res.get("overallStatus") if ai_res.get("overallStatus") in ("verified", "retry") else "verified"
    feedback = str(ai_res.get("feedback") or "已完成 AI 批改與首頁弱點更新。").strip()

    if subj_obj is not None:
        if ai_res.get("updatedCurrentWeakness"):
            subj_obj["currentWeakness"] = str(ai_res["updatedCurrentWeakness"]).strip()
        if isinstance(ai_res.get("updatedHowToScoreHigh"), list) and ai_res["updatedHowToScoreHigh"]:
            subj_obj["howToScoreHigh"] = [str(x).strip() for x in ai_res["updatedHowToScoreHigh"] if str(x).strip()]

    if "strategy" in data and isinstance(data["strategy"], dict):
        data["strategy"]["updatedAt"] = now_label
        data["strategy"]["latestIntelSummary"] = (
            f"【最新上傳即時批改（{now_label}）】已完成「{manifest.get('subjectName')}・{target}」AI 批改：{feedback}"
        )

    matched_tid = str(ai_res.get("matchedTaskId") or "").strip()
    for t in data.get("dailyTasks", []):
        if (matched_tid and t["id"] == matched_tid) or (t["id"] in target):
            t["status"] = overall_status
            t["feedback"] = feedback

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
            u["evidence"] = f"{today_str} AI 批改：{feedback[:60]}"

    resolved_ids = set(ai_res.get("resolvedWeaknessIds") or [])
    for w in data.get("weaknesses", []):
        if w["id"] in resolved_ids:
            w["status"] = "resolved"
            w["evidence"] = f"{today_str} 訂正重算通過驗收清零"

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
                "unit": nw.get("unit") or target,
                "category": nw.get("category") or "AI 批改診斷",
                "severity": nw.get("severity") or "high",
                "tip": nw.get("tip") or "",
                "addedDate": today_str,
                "status": "active",
                "evidence": nw.get("evidence") or f"{today_str} 上傳批改發現",
            },
        )

    manifest["status"] = overall_status
    manifest["feedback"] = feedback
    manifest["gradedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    subs = data.setdefault("submissions", [])
    subs = [s for s in subs if s.get("id") != sub_id]
    subs.insert(0, manifest)
    data["submissions"] = subs[:80]
    data["meta"]["lastUpdated"] = today_str
    return True


def main():
    if not API_KEY:
        print("[ERROR] 未設定 GEMINI_API_KEY Secret，無法執行即時 AI 批改。", file=sys.stderr)
        sys.exit(1)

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
            print(f"[OK] 已完成即時批改：{mp}")
            changed = True

    rebalance_schedule(data, today)
    DASHBOARD_DATA_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[DONE] changed={changed}, schedule rebalanced for {today_str}.")


if __name__ == "__main__":
    main()
