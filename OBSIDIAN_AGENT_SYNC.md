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
3. **去識別化與去 AI 味檢查**：自動將真實姓名與校名轉為 `Jasmine`，並攔截「賦能、閉環、抓手、結構性漏水、奪分槓桿」等 AI 罐頭詞。
