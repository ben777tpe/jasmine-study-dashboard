# Obsidian ➔ 學習頁四大模組 Agent 同步指南

本專案的資料來源是 Obsidian `Ben_Vault` 中的原生 Markdown 檔案：
`Ben_Vault/50-Family-School/再興中學/佳恩_三段學習主控台.md`

## 四大對應模組

| Obsidian 區塊標題 | 模組代號 (`--module`) | 對應前端模組與資料檔 | 學生看到的重點 |
| :--- | :--- | :--- | :--- |
| `## 模組一：進步課表 (module: schedule)` | `schedule` | `js/modules/schedule.js` / `data/schedule.json` | 今天要寫哪幾頁、7 天按課表推進軌跡、接下來一週課表 |
| `## 模組二：提分策略 (module: strategy)` | `strategy` | `js/modules/strategy.js` / `data/strategy.json` | 目前分數到目標的距離、時間比重分配、各科拿分重點 |
| `## 模組三：弱點與改法 (module: weaknesses)` | `weaknesses` | `js/modules/weaknesses.js` / `data/weaknesses.json` | 常錯的地方、從哪張考卷/講義發現、具體怎麼改才會對 |
| `## 模組四：七科單元與練習卷 (module: subjects)` | `subjects` | `js/modules/subjects.js` / `data/subjects.json` | 各科雙講義頁碼進度、練習卷列印、聯絡簿與批改紀錄 |

## Agent 自動同步指令

當使用者在 Obsidian 更新討論結論、調整課表或新增弱點後，Agent 只需執行：

```bash
# 同步全部 4 個模組並自動推上 GitHub Pages
python3 scripts/sync_from_obsidian.py --push

# 或只針對單一模組推播更新（例如只改了課表）
python3 scripts/sync_from_obsidian.py --module schedule --push
```

同步腳本會自動完成：
1. **唯讀讀取聯絡簿**：不移動、不修改任何聯絡簿原檔，僅擷取最新作業與小考預告。
2. **保留學生已驗收紀錄**：若某項課表或弱點已在線上拍照批改通過（`verified`），不會被舊的 `pending` 蓋掉。
3. **隨身單批改結果回寫**：自動將 `submissions/`（含私人 `jasmine-submissions` 庫）中最新批改的 `PK-*` 結果同步回寫至 `data/pocket_quizzes/index.json`（含 `status`、`scoreText`、`wrongQuestions`、`feedback`、`conceptCorrection`、`gradedAt`）。
4. **去識別化與去 AI 味檢查**：自動將真實姓名與校名轉為 `Jasmine`，並攔截「賦能、閉環、抓手、結構性漏水、奪分槓桿」等 AI 罐頭詞。

## 課堂隨身挑戰單（`PK-*`）批改 Agent 收件與回寫契約（v12.4）

1. **收件**：執行 `python3 scripts/list_unreviewed_submissions.py`，系統會自動備份照片至 Google Drive，並輸出所有 `teacherReviewed != true` 的待批改項目；若為隨身單（`PK-MMDD-XXX`），會一併附上 `pocketQuizId` 與標準答案 `pocketAnswerKey`。
2. **上傳初始狀態**：網頁 `upload.js` 上傳後寫入 `status: "uploaded"`、`teacherReviewed: false`（與 `pocketId`），前端會先顯示 **⏳ AI 批改中**，不會預先打勾。
3. **批改回寫**：批改 Agent 看完照片後，寫回該筆 `submissions/YYYY-MM-DD/SUB-*.json`：
   ```json
   {
     "status": "verified",
     "teacherReviewed": true,
     "gradedAt": "2026-12-09T12:30:00+00:00",
     "scoreText": "8/8",
     "wrongQuestions": [],
     "feedback": "8/8 全對，關鍵字圈畫完整，手寫檢核正確。",
     "conceptCorrection": ""
   }
   ```
   - 通過填 `"status": "verified"`（前端立即亮起**綠色圓形打勾 ✓**並計入今日完成數）。
   - 有錯題待訂正填 `"status": "retry"` 並於 `wrongQuestions` 填入如 `["Q3", "Q7"]`（前端顯示紅框＋珊瑚便利貼與「上傳重算」按鈕，不算完成；學生重傳後會回到 `⏳ AI 批改中`，直到新上傳批改通過才打勾）。
4. **推送生效**：執行 `python3 scripts/sync_from_obsidian.py --push`，腳本會將批改結果同步寫回 `data/pocket_quizzes/index.json` 與 `data/subjects.json` 並推送上 GitHub；網頁端按「↻ 檢查結果」／「↻ 同步」（或等 15 秒自動同步）即可更新畫面。

