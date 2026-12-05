# Jasmine 的三段讀書桌

以國中生日常讀書角度設計的四模組學習進度頁，與 Obsidian 知識庫（`佳恩_三段學習主控台.md`）直接連動。

## 四大模組架構
1. **今日課表**（`js/modules/schedule.js` / `data/schedule.json`）：7 天按表推進軌跡、今日指定講義頁碼、未完自動順延與接下來一週預排課表。
2. **提分策略**（`js/modules/strategy.js` / `data/strategy.json`）：從目前分數推進到目標的里程碑、時間比重分配、七科平時週考與段考落差做法。
3. **弱點與改法**（`js/modules/weaknesses.js` / `data/weaknesses.json`）：左欄列出考卷紅筆抓出的常錯點，右欄對應具體改法、排入哪天課表與可列印練習卷。
4. **七科進度**（`js/modules/subjects.js` / `data/subjects.json`）：各科雙講義章節三階段驗收（觀念／實作／錯題）、聯絡簿與批改紀錄。

## 從 Obsidian 同步更新
詳見 [OBSIDIAN_AGENT_SYNC.md](./OBSIDIAN_AGENT_SYNC.md)：
```bash
python3 scripts/sync_from_obsidian.py --push
```
