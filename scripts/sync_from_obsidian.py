#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Obsidian ➔ Jasmine 學習頁四大模組同步腳本 (sync_from_obsidian.py)

功能：
1. 讀取 Obsidian `佳恩_三段學習主控台.md` 的四大區塊：
   - schedule   (模組一：進步課表)
   - strategy   (模組二：提分策略)
   - weaknesses (模組三：弱點與改法)
   - subjects   (模組四：七科單元與練習卷)
2. 唯讀掃描最新聯絡簿 `.md`（絕不移動或修改聯絡簿原檔），自動補入新作業與小考預告。
3. 保留線上已通過 AI 批改驗收（verified / retry）的狀態與回饋，避免覆蓋學生實績。
4. 強制執行「去識別化」與「去 AI 味禁用詞檢查」，輸出模組化 `data/*.json` 與整合 `data.json`。
5. 加上 `--push` 可直接 commit 並推送至 GitHub Pages。
"""

from __future__ import annotations

import argparse
import datetime
import glob
import json
import re
import subprocess
import sys
from pathlib import Path

DEFAULT_MASTER_GLOB = (
    "~/Library/CloudStorage/GoogleDrive-*/我的雲端硬碟/Ben_Vault/"
    "50-Family-School/再興中學/佳恩_三段學習主控台.md"
)

BANNED_AI_TERMS = {
    "全方位": "",
    "賦能": "幫助",
    "閉環": "流程",
    "抓手": "重點",
    "結構性漏水": "掉分原因",
    "奪分槓桿": "拉分重點",
    "螺旋排雷": "分批複習",
    "核心戰略洞察": "核心方向",
    "總管 Agent": "系統",
    "重磅": "",
    "無縫": "直接",
}

DEIDENTIFY_PATTERNS = [
    (r"台北市私立再興中學|私立再興中學|再興中學", "學校"),
    (r"國中部八年愛班|八年愛班|八愛", "班級"),
    (r"李佳恩|佳恩", "Jasmine"),
    (r"11450140", ""),
    (r"5\s*號", ""),
]

SUBJECT_NAME_TO_ID = {
    "理化": "science",
    "自然": "science",
    "國文": "chinese",
    "國": "chinese",
    "英語": "english",
    "英文": "english",
    "英": "english",
    "數學": "math",
    "數": "math",
    "歷史": "history",
    "歷": "history",
    "公民": "civics",
    "公": "civics",
    "地理": "geography",
    "地": "geography",
}


def clean_text(raw: str, warnings: list[str], context: str = "") -> str:
    text = str(raw or "").strip()
    for pat, repl in DEIDENTIFY_PATTERNS:
        text = re.sub(pat, repl, text)
    for bad, repl in BANNED_AI_TERMS.items():
        if bad in text:
            warnings.append(f"[去AI味替換] {context}: 偵測到禁用詞「{bad}」，已自動調整")
            text = text.replace(bad, repl)
    return re.sub(r"\s{2,}", " ", text).strip()


def parse_frontmatter(md_text: str) -> tuple[dict[str, str], str]:
    meta: dict[str, str] = {}
    if not md_text.startswith("---"):
        return meta, md_text
    parts = md_text.split("---", 2)
    if len(parts) < 3:
        return meta, md_text
    for line in parts[1].splitlines():
        if ":" in line and not line.lstrip().startswith("-"):
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip().strip('"').strip("'")
    return meta, parts[2]


def split_module_sections(body: str) -> dict[str, str]:
    sections: dict[str, str] = {}
    pattern = re.compile(r"^##\s+.*?\(module:\s*([a-zA-Z0-9_-]+)\)\s*$", re.MULTILINE)
    matches = list(pattern.finditer(body))
    for idx, m in enumerate(matches):
        mod_name = m.group(1).strip().lower()
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        chunk = body[start:end]
        # Stop before trailing agent rules section if any
        rule_split = re.split(r"^##\s+寫作與更新規範", chunk, flags=re.MULTILINE)
        sections[mod_name] = rule_split[0].strip()
    return sections


def parse_markdown_tables(section_text: str) -> list[list[dict[str, str]]]:
    """Extract all markdown tables inside a section as lists of row dicts."""
    tables: list[list[dict[str, str]]] = []
    lines = section_text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|\s*:?-{2,}", lines[i + 1].strip()):
            headers = [c.strip() for c in line.strip("|").split("|")]
            i += 2
            rows: list[dict[str, str]] = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                raw_cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if len(raw_cells) < len(headers):
                    raw_cells += [""] * (len(headers) - len(raw_cells))
                row = {headers[col_idx]: raw_cells[col_idx] for col_idx in range(len(headers))}
                rows.append(row)
                i += 1
            tables.append(rows)
            continue
        i += 1
    return tables


def parse_bullet_kv(section_text: str) -> dict[str, str]:
    kv: dict[str, str] = {}
    for line in section_text.splitlines():
        m = re.match(r"^-\s*\*\*(.+?)\*\*[：:]\s*(.+)$", line.strip())
        if m:
            kv[m.group(1).strip()] = m.group(2).strip()
    return kv


def parse_bool(val: str) -> bool:
    return str(val or "").strip().lower() in ("true", "1", "yes", "✓", "done", "已通過")


def parse_weekly_quizzes_module(
    sec_text: str, existing_quizzes: list[dict], warnings: list[str]
) -> list[dict]:
    tables = parse_markdown_tables(sec_text)
    if not tables:
        return existing_quizzes
    prev_by_id = {q["id"]: q for q in existing_quizzes if "id" in q}
    quizzes: list[dict] = []
    for r in tables[0]:
        qid = r.get("ID", "").strip()
        if not qid:
            continue
        prev = prev_by_id.get(qid, {})
        raw_hot = r.get("考前抓題", "").strip()
        if raw_hot:
            hot_questions = [
                clean_text(x, warnings, f"quiz.{qid}.hot")
                for x in re.split(r"[；;]|<br\s*/?>", raw_hot)
                if x.strip()
            ]
        else:
            hot_questions = prev.get("hotQuestions", [])
        item = {
            "id": qid,
            "week": r.get("週次", "").strip(),
            "date": r.get("日期", "").strip(),
            "weekday": r.get("星期", "").strip(),
            "subjectId": r.get("科目ID", "").strip(),
            "subject": clean_text(r.get("科目", ""), warnings, f"quiz.{qid}"),
            "scope": clean_text(r.get("考試範圍", ""), warnings, f"quiz.{qid}"),
            "prep": clean_text(r.get("怎麼準備（具體教材與重點）", ""), warnings, f"quiz.{qid}"),
            "prepDays": clean_text(r.get("提前排入課表日", ""), warnings, f"quiz.{qid}"),
        }
        if hot_questions:
            item["hotQuestions"] = hot_questions
        quizzes.append(item)
    return quizzes


def parse_schedule_module(sec_text: str, existing_tasks: list[dict], warnings: list[str]) -> list[dict]:
    tables = parse_markdown_tables(sec_text)
    if not tables:
        return existing_tasks

    prev_by_id = {t["id"]: t for t in existing_tasks if "id" in t}
    tasks: list[dict] = []
    for r in tables[0]:
        tid = r.get("ID", "").strip()
        if not tid:
            continue
        prev = prev_by_id.get(tid, {})
        md_status = r.get("狀態", "pending").strip() or "pending"
        # Preserve cloud-graded verified/retry status if markdown still says pending
        final_status = (
            prev.get("status")
            if md_status == "pending" and prev.get("status") in ("verified", "retry", "uploaded")
            else md_status
        )
        tasks.append(
            {
                "id": tid,
                "date": r.get("日期", "").strip(),
                "weekday": r.get("星期", "").strip(),
                "subjectId": r.get("科目ID", "").strip(),
                "subject": clean_text(r.get("科目", ""), warnings, f"schedule.{tid}"),
                "unitCode": clean_text(r.get("單元", ""), warnings, f"schedule.{tid}"),
                "title": clean_text(r.get("任務名稱", ""), warnings, f"schedule.{tid}"),
                "pages": clean_text(r.get("具體頁碼與做法", ""), warnings, f"schedule.{tid}"),
                "reason": clean_text(r.get("為什麼排這項", ""), warnings, f"schedule.{tid}"),
                "status": final_status,
                "examDocUrl": r.get("練習卷連結", "").strip(),
                "feedback": prev.get("feedback", ""),
                "conceptCorrection": prev.get("conceptCorrection", ""),
            }
        )
    return tasks


def parse_strategy_module(sec_text: str, meta: dict[str, str], existing_strategy: dict, warnings: list[str]) -> dict:
    kv = parse_bullet_kv(sec_text)
    tables = parse_markdown_tables(sec_text)

    allocations = []
    subject_gaps = []
    if len(tables) >= 1:
        for r in tables[0]:
            allocations.append(
                {
                    "label": clean_text(r.get("科目區塊", ""), warnings, "strategy.alloc"),
                    "share": r.get("時間比重", "").strip(),
                    "gain": r.get("預期加權進帳", "").strip(),
                    "reason": clean_text(r.get("為什麼這樣分", ""), warnings, "strategy.alloc"),
                }
            )
    if len(tables) >= 2:
        for r in tables[1]:
            w_avg = float(r.get("平時週考", "0") or 0)
            ex2 = float(r.get("二段分數", "0") or 0)
            tgt = float(r.get("三段目標", "0") or 0)
            subject_gaps.append(
                {
                    "subjectId": r.get("科目ID", "").strip(),
                    "subject": clean_text(r.get("科目", ""), warnings, "strategy.gap"),
                    "weight": int(float(r.get("權數", "1") or 1)),
                    "weeklyAvg": w_avg,
                    "exam2": int(ex2) if ex2.is_integer() else ex2,
                    "drop": round(ex2 - w_avg, 1),
                    "target": int(tgt) if tgt.is_integer() else tgt,
                    "weightedGain": r.get("加權進帳", "").strip(),
                    "diagnosis": clean_text(r.get("掉分原因", ""), warnings, "strategy.gap"),
                    "action": clean_text(r.get("這三次段考怎麼拿分", "") or r.get("這次段考怎麼拿分", ""), warnings, "strategy.gap"),
                }
            )

    baseline = float(meta.get("baselineAvg", 82.39))
    front = float(meta.get("frontTargetAvg", 84.78))
    top_bench = float(meta.get("topBenchmarkAvg", 87.17))
    target_avg = float(meta.get("top3TargetAvg", 90.0))

    return {
        "updatedAt": meta.get("updatedAt", existing_strategy.get("updatedAt", "")),
        "headline": clean_text(kv.get("主標題", existing_strategy.get("headline", "")), warnings, "strategy.headline"),
        "coreInsight": clean_text(kv.get("核心說明", existing_strategy.get("coreInsight", "")), warnings, "strategy.core"),
        "latestNote": clean_text(kv.get("最新進度提醒", existing_strategy.get("latestNote", "")), warnings, "strategy.note"),
        "milestones": [
            {"label": "二段平均", "value": f"{baseline:.2f}", "note": "目前起點"},
            {"label": "班級前標", "value": f"{front:.2f}", "note": f"只差 {front - baseline:.1f} 分"},
            {"label": "班級頂標", "value": f"{top_bench:.2f}", "note": "補回理化與國筆即達標"},
            {"label": "三段目標", "value": f"{target_avg:.1f}+", "note": "把週考實力留到段考"},
        ],
        "allocations": allocations,
        "subjectGaps": subject_gaps,
    }


def parse_weekly_report_module(sec_text: str, existing_report: dict, warnings: list[str]) -> dict:
    kv = parse_bullet_kv(sec_text)
    findings: list[str] = []
    in_findings = False
    for line in sec_text.splitlines():
        s = line.strip()
        if s.startswith("### ") and "觀念修正" in s:
            in_findings = True
            continue
        if s.startswith("### ") and "觀念修正" not in s:
            in_findings = False
        if in_findings and s.startswith("- ") and not re.match(r"^-\s*\*\*(週次標題|本週完成亮點|接下來一週加強重點)\*\*", s):
            findings.append(clean_text(s[2:].strip(), warnings, "weekly_report.finding"))

    return {
        "weekLabel": clean_text(kv.get("週次標題", existing_report.get("weekLabel", "")), warnings, "weekly_report"),
        "summary": clean_text(kv.get("本週完成亮點", existing_report.get("summary", "")), warnings, "weekly_report"),
        "findings": findings if findings else existing_report.get("findings", []),
        "nextFocus": clean_text(kv.get("接下來一週加強重點", existing_report.get("nextFocus", "")), warnings, "weekly_report"),
    }


def parse_root_patterns_module(
    sec_text: str, existing_patterns: list[dict], warnings: list[str]
) -> list[dict]:
    tables = parse_markdown_tables(sec_text)
    if not tables:
        return existing_patterns
    patterns: list[dict] = []
    for r in tables[0]:
        rid = r.get("ID", "").strip()
        if not rid:
            continue
        patterns.append(
            {
                "id": rid,
                "title": clean_text(r.get("核心習慣", "") or r.get("標題", ""), warnings, f"root.{rid}"),
                "subjects": clean_text(r.get("科目", ""), warnings, f"root.{rid}"),
                "history": clean_text(r.get("過去紀錄", ""), warnings, f"root.{rid}"),
                "habitFix": clean_text(r.get("根本改法", ""), warnings, f"root.{rid}"),
                "progress": clean_text(r.get("改善進度", ""), warnings, f"root.{rid}"),
            }
        )
    return patterns or existing_patterns


def parse_weaknesses_module(sec_text: str, existing_weaks: list[dict], warnings: list[str]) -> list[dict]:
    tables = parse_markdown_tables(sec_text)
    if not tables:
        return existing_weaks

    prev_by_id = {w["id"]: w for w in existing_weaks if "id" in w}
    parsed_ids: set[str] = set()
    weaks: list[dict] = []

    for r in tables[0]:
        wid = r.get("ID", "").strip()
        if not wid:
            continue
        parsed_ids.add(wid)
        prev = prev_by_id.get(wid, {})
        md_status = r.get("狀態", "active").strip() or "active"
        final_status = "resolved" if prev.get("status") == "resolved" and md_status == "active" else md_status

        raw_cat = r.get("類型", "").strip()
        if raw_cat in ("habit", "解題習慣", "習慣"):
            category = "habit"
        elif raw_cat in ("concept", "核心觀念", "大單元觀念", "觀念"):
            category = "concept"
        else:
            category = prev.get("category", "concept")

        raw_prog = r.get("改善進度", "").strip()
        progress_note = (
            clean_text(raw_prog, warnings, f"weak.{wid}.prog")
            if raw_prog
            else prev.get("progressNote", "")
        )

        raw_diag = r.get("圖解", "").strip()
        raw_diag = re.sub(r"^!?\[\[|\]\]$", "", raw_diag).strip()
        if raw_diag in ("-", "無", "none", "NONE"):
            diagram_path = ""
        elif raw_diag:
            diagram_path = raw_diag if "/" in raw_diag else f"assets/diagrams/{raw_diag}"
        else:
            diagram_path = prev.get("diagram", "")

        item = {
            "id": wid,
            "category": category,
            "subjectId": r.get("科目ID", "").strip(),
            "subject": clean_text(r.get("科目", ""), warnings, f"weak.{wid}"),
            "unit": clean_text(r.get("常錯的地方", ""), warnings, f"weak.{wid}"),
            "evidence": clean_text(r.get("從哪發現的", ""), warnings, f"weak.{wid}"),
            "tip": clean_text(r.get("怎麼改就會對（具體動作）", ""), warnings, f"weak.{wid}"),
            "linkedSchedule": clean_text(r.get("對應課表", ""), warnings, f"weak.{wid}"),
            "addedDate": prev.get("addedDate", datetime.date.today().isoformat()),
            "status": final_status,
        }
        if progress_note:
            item["progressNote"] = progress_note
        if diagram_path:
            item["diagram"] = diagram_path
        weaks.append(item)

    # Keep any newly AI-discovered weaknesses from photo uploads that aren't in MD yet
    for w in existing_weaks:
        if w.get("id") and w["id"] not in parsed_ids:
            weaks.insert(0, w)

    return weaks


def parse_subjects_module(
    sec_text: str,
    strategy_gaps: list[dict],
    existing_data: dict,
    warnings: list[str],
) -> tuple[list[dict], list[dict], list[dict]]:
    tables = parse_markdown_tables(sec_text)
    if len(tables) < 3:
        return (
            existing_data.get("practiceExams", []),
            existing_data.get("subjects", []),
            existing_data.get("units", []),
        )

    prev_exams = {e["id"]: e for e in existing_data.get("practiceExams", []) if "id" in e}
    prev_subjs = {s["id"]: s for s in existing_data.get("subjects", []) if "id" in s}
    prev_units = {u["id"]: u for u in existing_data.get("units", []) if "id" in u}
    gap_by_id = {g["subjectId"]: g for g in strategy_gaps if g.get("subjectId")}

    exams: list[dict] = []
    for r in tables[0]:
        eid = r.get("ID", "").strip()
        if not eid:
            continue
        prev = prev_exams.get(eid, {})
        md_st = r.get("狀態", "pending").strip() or "pending"
        final_st = prev.get("status") if md_st == "pending" and prev.get("status") in ("verified", "retry") else md_st
        exams.append(
            {
                "id": eid,
                "createdAt": r.get("建立日期", "").strip(),
                "subjectId": r.get("科目ID", "").strip(),
                "subject": clean_text(r.get("科目", ""), warnings, f"exam.{eid}"),
                "title": clean_text(r.get("標題", ""), warnings, f"exam.{eid}"),
                "questionCount": int(float(r.get("題數", "25") or 25)),
                "durationMin": int(float(r.get("限時分鐘", "30") or 30)),
                "reason": clean_text(r.get("出題原因與範圍", ""), warnings, f"exam.{eid}"),
                "docUrl": r.get("GoogleDoc連結", "").strip(),
                "status": final_st,
                "feedback": prev.get("feedback", ""),
            }
        )

    subjects: list[dict] = []
    for r in tables[1]:
        sid = r.get("科目ID", "").strip()
        if not sid:
            continue
        prev = prev_subjs.get(sid, {})
        gap = gap_by_id.get(sid, {})
        subj_obj = {
            "id": sid,
            "name": clean_text(r.get("科目", ""), warnings, f"subj.{sid}"),
            "accent": r.get("色碼", prev.get("accent", "#1D634C")).strip(),
            "accentTint": r.get("淺底色", prev.get("accentTint", "#EAF4F0")).strip(),
            "textbook": clean_text(r.get("範圍摘要", ""), warnings, f"subj.{sid}"),
            "oneLineFocus": clean_text(r.get("目前這週重點", ""), warnings, f"subj.{sid}"),
            "weight": gap.get("weight", prev.get("weight", 1)),
            "weeklyAvg": gap.get("weeklyAvg", prev.get("weeklyAvg", 0)),
            "prevScore": gap.get("exam2", prev.get("prevScore", 0)),
            "targetScore": gap.get("target", prev.get("targetScore", 90)),
            "weightedGainTarget": gap.get("weightedGain", prev.get("weightedGainTarget", "")),
            "currentWeakness": gap.get("diagnosis", prev.get("currentWeakness", "")),
            "actionPlan": gap.get("action", prev.get("actionPlan", "")),
            "webInsights": prev.get("webInsights", []),
        }
        raw_rq = r.get("最近週考分", "").strip()
        if raw_rq:
            try:
                subj_obj["recentQuizScore"] = float(raw_rq)
            except ValueError:
                pass
        elif "recentQuizScore" in prev:
            subj_obj["recentQuizScore"] = prev["recentQuizScore"]

        raw_rqa = r.get("週考班平均", "").strip()
        if raw_rqa:
            try:
                subj_obj["recentQuizClassAvg"] = float(raw_rqa)
            except ValueError:
                pass
        elif "recentQuizClassAvg" in prev:
            subj_obj["recentQuizClassAvg"] = prev["recentQuizClassAvg"]

        subjects.append(subj_obj)

    units: list[dict] = []
    for r in tables[2]:
        uid = r.get("ID", "").strip()
        if not uid:
            continue
        prev = prev_units.get(uid, {})
        prev_stages = prev.get("stages", {})
        stages = {
            "concept": parse_bool(r.get("觀念", "false")) or bool(prev_stages.get("concept")),
            "practice": parse_bool(r.get("實作", "false")) or bool(prev_stages.get("practice")),
            "explain": parse_bool(r.get("錯題", "false")) or bool(prev_stages.get("explain")),
        }
        units.append(
            {
                "id": uid,
                "subjectId": r.get("科目ID", "").strip(),
                "chapter": clean_text(r.get("章節", ""), warnings, f"unit.{uid}"),
                "code": clean_text(r.get("代碼", ""), warnings, f"unit.{uid}"),
                "title": clean_text(r.get("單元與講義頁碼", ""), warnings, f"unit.{uid}"),
                "schoolStatus": clean_text(r.get("學校進度", ""), warnings, f"unit.{uid}"),
                "schedule": clean_text(r.get("排程日期", ""), warnings, f"unit.{uid}"),
                "concepts": clean_text(r.get("重點整理", ""), warnings, f"unit.{uid}"),
                "traps": clean_text(r.get("常考陷阱", ""), warnings, f"unit.{uid}"),
                "stages": stages,
                "evidence": clean_text(r.get("驗收紀錄", prev.get("evidence", "")), warnings, f"unit.{uid}"),
            }
        )

    return exams, subjects, units


def scan_readonly_contact_books(vault_root: Path, existing_logs: list[dict], warnings: list[str]) -> list[dict]:
    """Read-only scan of recent Markdown contact books in Ben_Vault without modifying any files."""
    if not vault_root.exists():
        return existing_logs

    known_keys = {(l.get("date"), l.get("subjectId"), l.get("content")) for l in existing_logs}
    candidates = sorted(
        list(vault_root.glob("再興中學_聯絡簿_*.md"))
        + list((vault_root / "50-Family-School/再興中學/聯絡簿").glob("*.md")),
        reverse=True,
    )[:14]

    weekdays = ["一", "二", "三", "四", "五", "六", "日"]
    added: list[dict] = []

    for fp in candidates:
        m_date = re.search(r"(202\d-\d{2}-\d{2})", fp.name)
        if not m_date:
            continue
        d_str = m_date.group(1)
        if d_str < "2026-12-03":
            continue
        try:
            dt = datetime.date.fromisoformat(d_str)
            wk = weekdays[dt.weekday()]
        except ValueError:
            wk = ""

        try:
            content_txt = fp.read_text(encoding="utf-8")
        except Exception:
            continue

        for line in content_txt.splitlines():
            row_m = re.match(r"^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|", line.strip())
            if not row_m:
                continue
            subj_raw, hw_raw, quiz_raw = row_m.group(1).strip(), row_m.group(2).strip(), row_m.group(3).strip()
            sid = SUBJECT_NAME_TO_ID.get(subj_raw)
            if not sid or hw_raw in ("作業內容", "上課進度與作業", "---"):
                continue
            hw_clean = clean_text(hw_raw, warnings, f"contact.{d_str}")
            quiz_clean = clean_text(quiz_raw if quiz_raw not in ("—", "-", "無") else "", warnings, f"contact.{d_str}")
            key = (d_str, sid, hw_clean)
            if key not in known_keys:
                known_keys.add(key)
                added.append(
                    {
                        "id": f"L-{d_str.replace('-', '')}-{sid[:3]}",
                        "date": d_str,
                        "weekday": wk,
                        "subjectId": sid,
                        "subject": subj_raw,
                        "content": hw_clean,
                        "quiz": quiz_clean,
                        "status": "assigned",
                    }
                )

    merged = added + existing_logs
    merged.sort(key=lambda x: str(x.get("date", "")), reverse=True)
    return merged[:30]


def resolve_master_md(explicit_path: str | None) -> Path:
    if explicit_path:
        p = Path(explicit_path).expanduser().resolve()
        if p.exists():
            return p
        raise FileNotFoundError(f"找不到指定的 Obsidian 主控檔：{p}")

    matches = glob.glob(str(Path(DEFAULT_MASTER_GLOB).expanduser()))
    if matches:
        return Path(matches[0]).resolve()
    raise FileNotFoundError(f"在預設 Google Drive 路徑找不到主控檔：{DEFAULT_MASTER_GLOB}")


def main() -> None:
    parser = argparse.ArgumentParser(description="從 Obsidian 主控 .md 同步更新至學習頁四大模組")
    parser.add_argument("--master-md", help="佳恩_三段學習主控台.md 路徑（預設自動偵測 Ben_Vault）")
    parser.add_argument(
        "--module",
        default="all",
        choices=["all", "weekly_quizzes", "schedule", "strategy", "weaknesses", "weekly_report", "subjects"],
        help="只更新指定模組或全部模組（預設 all）",
    )
    parser.add_argument("--repo-dir", default=".", help="GitHub repo 根目錄")
    parser.add_argument("--push", action="store_true", help="同步完成後自動 git commit 並 push 到 GitHub")
    args = parser.parse_args()

    repo_dir = Path(args.repo_dir).expanduser().resolve()
    data_json_path = repo_dir / "data.json"
    modules_dir = repo_dir / "data"
    modules_dir.mkdir(parents=True, exist_ok=True)

    existing_data: dict = {}
    if data_json_path.exists():
        existing_data = json.loads(data_json_path.read_text(encoding="utf-8"))

    master_md_path = resolve_master_md(args.master_md)
    raw_md = master_md_path.read_text(encoding="utf-8")
    fm, body = parse_frontmatter(raw_md)
    sections = split_module_sections(body)

    warnings: list[str] = []
    today_str = datetime.date.today().isoformat()

    meta = dict(existing_data.get("meta", {}))
    meta.update(
        {
            "studentName": fm.get("studentAlias", "Jasmine"),
            "termTitle": clean_text(fm.get("examTitle", "八上第三次段考"), warnings, "meta"),
            "examDate": fm.get("examDate", meta.get("examDate", "2027-01-13")),
            "lastUpdated": today_str,
            "updatedAt": fm.get("updatedAt", datetime.datetime.now().strftime("%Y-%m-%d %H:%M")),
            "baselineAvg": float(fm.get("baselineAvg", meta.get("baselineAvg", 82.39))),
            "frontTargetAvg": float(fm.get("frontTargetAvg", meta.get("frontTargetAvg", 84.78))),
            "topBenchmarkAvg": float(fm.get("topBenchmarkAvg", meta.get("topBenchmarkAvg", 87.17))),
            "top3TargetAvg": float(fm.get("top3TargetAvg", meta.get("top3TargetAvg", 90.0))),
        }
    )

    new_data = dict(existing_data)
    new_data["meta"] = meta

    if args.module in ("all", "weekly_quizzes", "schedule") and "weekly_quizzes" in sections:
        new_data["weeklyQuizzes"] = parse_weekly_quizzes_module(
            sections["weekly_quizzes"], existing_data.get("weeklyQuizzes", []), warnings
        )

    if args.module in ("all", "strategy") and "strategy" in sections:
        new_data["strategy"] = parse_strategy_module(
            sections["strategy"], fm, existing_data.get("strategy", {}), warnings
        )

    if args.module in ("all", "schedule") and "schedule" in sections:
        new_data["dailyTasks"] = parse_schedule_module(
            sections["schedule"], existing_data.get("dailyTasks", []), warnings
        )

    if args.module in ("all", "weaknesses", "weekly_report") and "weekly_report" in sections:
        new_data["weeklyReport"] = parse_weekly_report_module(
            sections["weekly_report"], existing_data.get("weeklyReport", {}), warnings
        )

    if args.module in ("all", "weaknesses") and "root_patterns" in sections:
        new_data["rootPatterns"] = parse_root_patterns_module(
            sections["root_patterns"], existing_data.get("rootPatterns", []), warnings
        )
    else:
        new_data.setdefault("rootPatterns", existing_data.get("rootPatterns", []))

    if args.module in ("all", "weaknesses") and "weaknesses" in sections:
        new_data["weaknesses"] = parse_weaknesses_module(
            sections["weaknesses"], existing_data.get("weaknesses", []), warnings
        )

    if args.module in ("all", "subjects") and "subjects" in sections:
        gaps = new_data.get("strategy", {}).get("subjectGaps", [])
        exams, subjs, units = parse_subjects_module(sections["subjects"], gaps, existing_data, warnings)
        new_data["practiceExams"] = exams
        new_data["subjects"] = subjs
        new_data["units"] = units

    # Sync native Obsidian SVGs (圖解SVG/*.svg -> assets/diagrams/*.svg) with de-identification
    obsidian_svg_dir = master_md_path.parent / "圖解SVG"
    if obsidian_svg_dir.exists():
        dest_svg_dir = repo_dir / "assets" / "diagrams"
        dest_svg_dir.mkdir(parents=True, exist_ok=True)
        for svg_fp in sorted(obsidian_svg_dir.glob("*.svg")):
            try:
                raw_svg = svg_fp.read_text(encoding="utf-8")
                cleaned_svg = clean_text(raw_svg, warnings, f"svg.{svg_fp.name}")
                out_fp = dest_svg_dir / svg_fp.name
                if not out_fp.exists() or out_fp.read_text(encoding="utf-8") != cleaned_svg:
                    out_fp.write_text(cleaned_svg, encoding="utf-8")
            except Exception as exc:
                warnings.append(f"無法同步 SVG {svg_fp.name}: {exc}")

    # Read-only scan for any newer contact books in Ben_Vault
    vault_root = master_md_path.parents[2] if len(master_md_path.parents) >= 3 else master_md_path.parent
    new_data["dailyLogs"] = scan_readonly_contact_books(
        vault_root, existing_data.get("dailyLogs", []), warnings
    )
    # Merge submission manifests on disk (both dashboard repo and private jasmine-submissions repo)
    merged_subs: dict[str, dict] = {}
    for s in existing_data.get("submissions", []):
        if isinstance(s, dict) and s.get("id"):
            merged_subs[s["id"]] = s
    for sdir in (repo_dir / "submissions", repo_dir.parent / "jasmine-submissions" / "submissions"):
        if not sdir.exists():
            continue
        for mp_str in sorted(glob.glob(str(sdir / "**" / "*.json"), recursive=True)):
            try:
                m = json.loads(Path(mp_str).read_text(encoding="utf-8"))
                if isinstance(m, dict) and m.get("id"):
                    merged_subs[m["id"]] = m
            except Exception:
                continue
    new_data["submissions"] = sorted(
        merged_subs.values(),
        key=lambda x: str(x.get("uploadedAt") or x.get("date") or ""),
        reverse=True,
    )[:80]

    # Sync latest graded submission feedback/conceptCorrection onto matched dailyTasks
    for s in reversed(new_data["submissions"]):
        if not s.get("teacherReviewed"):
            continue
        tgt = str(s.get("target") or "")
        s_fb = str(s.get("feedback") or "").strip()
        s_cc = str(s.get("conceptCorrection") or "").strip()
        for t in new_data.get("dailyTasks", []):
            tid = str(t.get("id") or "")
            if tid and re.search(rf"\b{re.escape(tid)}\b", tgt):
                if s_fb:
                    t["feedback"] = s_fb
                if s_cc:
                    t["conceptCorrection"] = s_cc
                if s.get("status") in ("verified", "retry"):
                    t["status"] = s["status"]

    # Sync latest submission states (verified / retry / grading) back onto data/pocket_quizzes/index.json
    pocket_index_path = modules_dir / "pocket_quizzes" / "index.json"
    pocket_index_serialized = ""
    if pocket_index_path.exists():
        try:
            pocket_idx = json.loads(pocket_index_path.read_text(encoding="utf-8"))
            sheets = pocket_idx.get("sheets") or []
            for sh in sheets:
                pk_id = str(sh.get("id") or "").strip().upper()
                if not pk_id:
                    continue
                pk_re = re.compile(rf"\b{re.escape(pk_id)}\b", re.IGNORECASE)
                matched = [
                    sub for sub in new_data["submissions"]
                    if str(sub.get("pocketId") or "").strip().upper() == pk_id
                    or pk_re.search(str(sub.get("target") or ""))
                ]
                if not matched:
                    continue
                matched.sort(
                    key=lambda x: str(x.get("gradedAt") or x.get("uploadedAt") or x.get("date") or ""),
                    reverse=True,
                )
                latest = matched[0]
                latest_ts = str(latest.get("gradedAt") or latest.get("uploadedAt") or "")
                sheet_ts = str(sh.get("gradedAt") or "")
                if sheet_ts and latest_ts and sheet_ts > latest_ts:
                    continue

                st_raw = str(latest.get("status") or "").strip().lower()
                reviewed = latest.get("teacherReviewed") is True
                if reviewed and st_raw in ("verified", "ok", "retry"):
                    sh["status"] = "retry" if st_raw == "retry" else "verified"
                    sh["gradedAt"] = str(latest.get("gradedAt") or latest.get("uploadedAt") or "")
                    sh["submissionId"] = str(latest.get("id") or "")
                    fb = clean_text(latest.get("feedback", ""), warnings, f"pocket.{pk_id}.feedback")
                    cc = clean_text(latest.get("conceptCorrection", ""), warnings, f"pocket.{pk_id}.correction")
                    if fb:
                        sh["feedback"] = fb
                    elif "feedback" in sh and sh["status"] == "verified":
                        sh["feedback"] = ""
                    if cc:
                        sh["conceptCorrection"] = cc
                    elif "conceptCorrection" in sh and sh["status"] == "verified":
                        sh["conceptCorrection"] = ""

                    score_txt = str(latest.get("scoreText") or "").strip()
                    if not score_txt:
                        m_sc = re.search(r"\b(\d{1,2}\s*/\s*\d{1,2})\b", f"{fb} {cc}")
                        if m_sc:
                            score_txt = re.sub(r"\s+", "", m_sc.group(1))
                    if score_txt:
                        sh["scoreText"] = score_txt

                    wrong_qs = latest.get("wrongQuestions")
                    if isinstance(wrong_qs, list) and wrong_qs:
                        sh["wrongQuestions"] = [str(q).strip() for q in wrong_qs if str(q).strip()]
                    elif sh["status"] == "verified":
                        sh.pop("wrongQuestions", None)
                elif not reviewed and st_raw in ("uploaded", "grading", "pending_review", "pending"):
                    sh["status"] = "grading"
                    sh["uploadedAt"] = str(latest.get("uploadedAt") or "")
                    sh["submissionId"] = str(latest.get("id") or "")

            pocket_index_serialized = json.dumps(pocket_idx, ensure_ascii=False, indent=2)
            pocket_index_path.write_text(pocket_index_serialized + "\n", encoding="utf-8")
        except Exception as exc:
            warnings.append(f"無法同步隨身單批改狀態至 data/pocket_quizzes/index.json: {exc}")

    # Write split module JSON files + unified data.json
    (modules_dir / "meta.json").write_text(json.dumps(new_data["meta"], ensure_ascii=False, indent=2), encoding="utf-8")
    (modules_dir / "schedule.json").write_text(
        json.dumps(
            {
                "weeklyQuizzes": new_data.get("weeklyQuizzes", []),
                "dailyTasks": new_data.get("dailyTasks", []),
                "dailyLogs": new_data.get("dailyLogs", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (modules_dir / "strategy.json").write_text(
        json.dumps(new_data.get("strategy", {}), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (modules_dir / "weaknesses.json").write_text(
        json.dumps(
            {
                "weeklyReport": new_data.get("weeklyReport", {}),
                "rootPatterns": new_data.get("rootPatterns", []),
                "weaknesses": new_data.get("weaknesses", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (modules_dir / "subjects.json").write_text(
        json.dumps(
            {
                "subjects": new_data.get("subjects", []),
                "units": new_data.get("units", []),
                "practiceExams": new_data.get("practiceExams", []),
                "submissions": new_data.get("submissions", []),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    data_json_path.write_text(json.dumps(new_data, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[OK] 已從 Obsidian 主控台同步模組 ({args.module}) ➔ {repo_dir}")
    print(
        f"     週考 {len(new_data.get('weeklyQuizzes', []))} 場 ｜ "
        f"課表 {len(new_data.get('dailyTasks', []))} 項 ｜ "
        f"弱點 {len(new_data.get('weaknesses', []))} 項 ｜ "
        f"單元 {len(new_data.get('units', []))} 個"
    )
    for w in warnings:
        print(f"  ! {w}")

    # Hard privacy gate before commit/push
    serialized = json.dumps(new_data, ensure_ascii=False) + "\n" + pocket_index_serialized
    leaked = re.findall(r"李佳恩|佳恩|再興|八愛|八年愛班|11450140", serialized)
    if leaked:
        print(f"[BLOCKED] 偵測到未去識別化敏感字眼：{set(leaked)}，中止推送！", file=sys.stderr)
        sys.exit(1)

    if args.push:
        subprocess.run(["git", "add", "data.json", "data/", "submissions/", "assets/"], cwd=repo_dir, check=True)
        status = subprocess.run(
            ["git", "status", "--porcelain", "data.json", "data/", "submissions/", "assets/"],
            cwd=repo_dir,
            capture_output=True,
            text=True,
            check=True,
        )
        if status.stdout.strip():
            msg = f"sync({args.module}): update study modules from Obsidian ({today_str}) [skip ci]"
            subprocess.run(["git", "commit", "-m", msg], cwd=repo_dir, check=True)
            subprocess.run(["git", "pull", "--rebase", "origin", "main"], cwd=repo_dir, check=True)
            subprocess.run(["git", "push", "origin", "main"], cwd=repo_dir, check=True)
            print("[OK] 已自動推送至 GitHub (origin/main)。")
        else:
            print("[OK] 資料無變更，無需推送。")


if __name__ == "__main__":
    main()
