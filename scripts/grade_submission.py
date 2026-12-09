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
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
DASHBOARD_DATA_PATH = Path(os.environ.get("DASHBOARD_DATA_PATH", "data.json"))
MODULES_DIR = Path(os.environ.get("DASHBOARD_MODULES_DIR", "data"))
SUBMISSIONS_DIR = Path(os.environ.get("SUBMISSIONS_DIR", "submissions"))
WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"]


def extract_pocket_id(manifest: dict) -> str:
    explicit = str(manifest.get("pocketId") or "").strip().upper()
    if explicit:
        return explicit
    blob = f"{manifest.get('target', '')} {manifest.get('note', '')}"
    m = re.search(r"\b(PK-\d{4}-[A-Z]+)\b", blob, flags=re.IGNORECASE)
    return m.group(1).upper() if m else ""


def load_pocket_sheet_key(pocket_id: str) -> dict | None:
    if not pocket_id:
        return None
    pocket_dir = MODULES_DIR / "pocket_quizzes"
    if not pocket_dir.exists():
        return None
    for fp in sorted(pocket_dir.glob("20*.json"), reverse=True):
        try:
            bundle = json.loads(fp.read_text(encoding="utf-8"))
        except Exception:
            continue
        for sh in bundle.get("sheets", []):
            if str(sh.get("id", "")).upper() == pocket_id:
                return {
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
    return None


def update_pocket_index(pocket_id: str, manifest: dict) -> None:
    if not pocket_id:
        return
    index_fp = MODULES_DIR / "pocket_quizzes" / "index.json"
    if not index_fp.exists():
        return
    try:
        idx = json.loads(index_fp.read_text(encoding="utf-8"))
        changed = False
        for sh in idx.get("sheets", []):
            if str(sh.get("id", "")).upper() != pocket_id:
                continue
            sh["status"] = manifest.get("status", sh.get("status", "pending"))
            sh["gradedAt"] = manifest.get("gradedAt", "")
            sh["submissionId"] = manifest.get("id", "")
            sh["feedback"] = manifest.get("feedback", "")
            sh["conceptCorrection"] = manifest.get("conceptCorrection", "")
            if manifest.get("scoreText"):
                sh["scoreText"] = manifest["scoreText"]
            if manifest.get("wrongQuestions"):
                sh["wrongQuestions"] = manifest["wrongQuestions"]
            elif sh["status"] == "verified":
                sh.pop("wrongQuestions", None)
            changed = True
        if changed:
            index_fp.write_text(json.dumps(idx, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except Exception as err:
        print(f"[WARN] Failed updating pocket_quizzes/index.json for {pocket_id}: {err}", file=sys.stderr)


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
        manifest.get("status") in ("pending_review", "uploaded", "grading")
        or manifest.get("teacherReviewed") is False
    )
    if not is_unreviewed:
        return False

    if not API_KEY:
        # 沒有 GEMINI_API_KEY 時不偽造 verified，保持 uploaded/grading 狀態交由地端 AGY 批改 Agent 接手
        print(f"[SKIP] 無 GEMINI_API_KEY，保留待地端 Agent 批改：{manifest_path}", file=sys.stderr)
        return False

    sub_id = manifest["id"]
    subj_id = manifest["subjectId"]
    target = manifest.get("target", "")
    sub_type = manifest.get("type", "homework")
    note = manifest.get("note", "")
    files = [Path(p) for p in manifest.get("files", [])]
    pocket_id = extract_pocket_id(manifest)
    pocket_key = load_pocket_sheet_key(pocket_id)

    subj_obj = next((s for s in data.get("subjects", []) if s.get("id") == subj_id), None)
    subj_units = [u for u in data.get("units", []) if u.get("subjectId") == subj_id]
    subj_weaks = [w for w in data.get("weaknesses", []) if w.get("subjectId") == subj_id]
    subj_tasks = [t for t in data.get("dailyTasks", []) if t.get("subjectId") == subj_id and t.get("status") != "verified"]

    pocket_prompt_block = ""
    if pocket_key:
        pocket_prompt_block = (
            f"\n【課堂隨身挑戰單標準答案與檢核基準（{pocket_id}）】：\n"
            f"{json.dumps(pocket_key, ensure_ascii=False)}\n"
            "請嚴格依上述標準答案逐題批改計分（輸出 scoreText 如 '8/8' 或 '6/8'），"
            "檢查卷面是否圈畫 mustCircle 關鍵字與手寫微檢核；"
            "全對才給 overallStatus='verified'，只要有錯題或漏寫請給 overallStatus='retry' 並在 wrongQuestions 列出題號（如 ['Q3', 'Q7']）。\n"
        )

    prompt = f"""你是台灣國中家教老師，正在批改學生 Jasmine 剛傳上來的「{manifest.get('subjectName')}」作業或考卷照片。
上傳資訊：
- 類型：{sub_type}
- 對應項目：{target}
- 學生備註：{note or '無'}
{pocket_prompt_block}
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
  "scoreText": "若為隨身單或考卷請填得分如 '8/8' 或 '6/8'，否則空字串",
  "wrongQuestions": ["若有錯題請列題號如 'Q3', 'Q7'，全對填空陣列"],
  "feedback": "50字內簡短批改總結（例如哪幾頁完成、整體表現）",
  "conceptCorrection": "若有錯題、觀念混淆或漏寫，請像老師改考卷一樣逐點列出『Q題號：錯在哪 ➔ 正確觀念怎麼想』；若全對無須修正請填空字串",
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

    try:
        ai_res = call_gemini_vision(prompt, files)
    except Exception as err:
        print(f"[WARN] AI vision grading failed, keeping uploaded state for retry/local agent: {err}", file=sys.stderr)
        return False

    overall_status = "retry" if ai_res.get("overallStatus") == "retry" else "verified"
    feedback = str(ai_res.get("feedback") or "批改通過").strip()
    concept_correction = str(ai_res.get("conceptCorrection") or "").strip()
    score_text = str(ai_res.get("scoreText") or "").strip()
    wrong_questions = [str(q).strip() for q in (ai_res.get("wrongQuestions") or []) if str(q).strip()]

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

    if pocket_id:
        manifest["pocketId"] = pocket_id
    manifest["status"] = overall_status
    manifest["feedback"] = feedback
    if concept_correction:
        manifest["conceptCorrection"] = concept_correction
    if score_text:
        manifest["scoreText"] = score_text
    if wrong_questions:
        manifest["wrongQuestions"] = wrong_questions
    elif overall_status == "verified":
        manifest.pop("wrongQuestions", None)
    manifest["teacherReviewed"] = True
    manifest["gradedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    if pocket_id:
        update_pocket_index(pocket_id, manifest)

    subs = data.setdefault("submissions", [])
    subs = [s for s in subs if s.get("id") != sub_id]
    subs.insert(0, manifest)
    data["submissions"] = subs[:80]
    data["meta"]["lastUpdated"] = today_str
    data["meta"]["updatedAt"] = now_label
    return True


def main():
    if not API_KEY:
        print("[INFO] 未設定 GEMINI_API_KEY，保留待批改項目交由地端 AGY 批改 Agent 處理。", file=sys.stderr)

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
