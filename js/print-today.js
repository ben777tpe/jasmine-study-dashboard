import {
  escapeHtml,
  formatInlineMd,
  getTodayStr,
  getWeekdayLabel,
  computeRollingTasks
} from './utils.js';

let data = null;
let selectedDate = null;
let includePracticeBox = true;

async function loadData() {
  const bust = Date.now();
  try {
    const [metaRes, schedRes, weakRes, subjRes] = await Promise.all([
      fetch(`./data/meta.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/schedule.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/weaknesses.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/subjects.json?t=${bust}`, { cache: 'no-store' })
    ]);
    if (metaRes.ok && schedRes.ok && weakRes.ok && subjRes.ok) {
      const [meta, sched, weaknesses, subjBundle] = await Promise.all([
        metaRes.json(),
        schedRes.json(),
        weakRes.json(),
        subjRes.json()
      ]);
      return {
        meta,
        dailyTasks: sched.dailyTasks || [],
        dailyLogs: sched.dailyLogs || [],
        weaknesses,
        subjects: subjBundle.subjects || [],
        units: subjBundle.units || [],
        practiceExams: subjBundle.practiceExams || []
      };
    }
  } catch (_) {}

  const fallback = await fetch(`./data.json?t=${bust}`, { cache: 'no-store' });
  return fallback.json();
}

function splitActionSteps(pagesText) {
  const raw = String(pagesText || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/(?:；|。(?=\S)|\s*＋\s*(?=完成|遮住|寫|拍|一併|並|再))/)
    .map(s => s.trim().replace(/^[，、。；]+|[。；]+$/g, ''))
    .filter(Boolean);
  return parts.length ? parts : [raw];
}

function extractDictationItems(dayTasks, units) {
  const pairs = [];
  for (const t of dayTasks) {
    const blob = `${t.title || ''} ${t.pages || ''}`;
    if (!/(默寫|默測|手寫|聽寫)/.test(blob)) continue;

    // Pattern A: inline word(meaning) pairs e.g. 致（送達）、任（承受）
    const inlineMatches = [...blob.matchAll(/([\u4e00-\u9fa5]{1,4})[（(]([^）)]+)[）)]/g)];
    if (inlineMatches.length >= 4) {
      for (const m of inlineMatches) {
        const word = m[1].trim();
        const ans = m[2].trim();
        if (!['照課本', '嚴禁', '例如'].some(skip => ans.includes(skip))) {
          pairs.push({ word, answer: ans });
        }
      }
      if (pairs.length) return { title: `${t.subject} ${t.unitCode || ''} 手寫默寫格`, pairs };
    }

    // Pattern B: list of words in task e.g. 蕃、染、妖... matched against unit traps
    const listMatch = blob.match(/([：:])\s*([\u4e00-\u9fa5](?:[、/][\u4e00-\u9fa5]){3,})/);
    if (listMatch) {
      const words = listMatch[2].split(/[、/]/).map(w => w.trim()).filter(Boolean);
      const unitObj = units.find(u => u.subjectId === t.subjectId && u.code === t.unitCode);
      const trapMap = {};
      if (unitObj && unitObj.traps) {
        for (const m of unitObj.traps.matchAll(/([\u4e00-\u9fa5]{1,4})[（(]([^）)]+)[）)]/g)) {
          trapMap[m[1].trim()] = m[2].trim();
        }
      }
      for (const w of words) {
        pairs.push({ word: w, answer: trapMap[w] || '' });
      }
      if (pairs.length) {
        return {
          title: `${t.subject} ${t.unitCode || ''} 注釋手寫默寫格（先不看課本，直接默寫）`,
          pairs
        };
      }
    }
  }
  return null;
}

function pickRelevantReminders(dayTasks, weaknesses, hasDictation) {
  const taskIds = dayTasks.map(t => t.id);
  const subjectIds = new Set(dayTasks.map(t => t.subjectId));

  const matched = [];
  for (const w of weaknesses) {
    if (w.status === 'resolved') continue;
    const byId = taskIds.some(tid => String(w.linkedSchedule || '').includes(tid));
    const bySubj = subjectIds.has(w.subjectId);
    if (byId || bySubj) {
      matched.push({ ...w, priorityScore: byId ? 2 : 1 });
    }
  }
  matched.sort((a, b) => b.priorityScore - a.priorityScore);

  return matched.slice(0, 3).map(w => {
    let tipText = w.tip;
    // If today has dictation box, don't spoil L7 exact glosses in the top reminder box!
    if (hasDictation && w.id === 'W03') {
      tipText = '注釋題不能靠大概意思自己造白話詞，要照課本標準字逐字寫準；寫完再翻開最下方對折線逐字核對。';
    }
    return {
      subject: w.subject,
      unit: w.unit,
      tip: tipText
    };
  });
}

function render() {
  const todayStr = getTodayStr();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);

  // Collect available dates for dropdown
  const dateSet = new Set([todayStr]);
  for (const t of rolling) {
    if (t.effectiveDate >= todayStr) dateSet.add(t.effectiveDate);
  }
  const availableDates = [...dateSet].sort();
  if (!selectedDate || !availableDates.includes(selectedDate)) {
    selectedDate = availableDates[0] || todayStr;
  }

  const dayTasks = rolling.filter(t => t.effectiveDate === selectedDate);
  const wk = getWeekdayLabel(selectedDate);
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date(selectedDate)) / 86400000));

  const dictInfo = extractDictationItems(dayTasks, data.units || []);
  const reminders = pickRelevantReminders(dayTasks, data.weaknesses || [], Boolean(dictInfo));

  const dateOptionsHtml = availableDates
    .map(d => {
      const count = rolling.filter(t => t.effectiveDate === d).length;
      const tag = d === todayStr ? '今天' : `星期${getWeekdayLabel(d)}`;
      return `<option value="${escapeHtml(d)}" ${d === selectedDate ? 'selected' : ''}>${escapeHtml(d)}（${tag} · ${count} 項）</option>`;
    })
    .join('');

  const taskRowsHtml = dayTasks.length
    ? dayTasks
        .map((t, idx) => {
          const steps = splitActionSteps(t.pages);
          return `
            <tr>
              <td style="width:36px;text-align:center;">
                <span class="big-check"></span>
              </td>
              <td style="width:92px;">
                <div class="subj-cell">${idx + 1}. ${escapeHtml(t.subject)}</div>
                ${t.unitCode ? `<span class="unit-sub mono">${escapeHtml(t.unitCode)}</span>` : ''}
                ${t.quizUrgent ? `<span class="quiz-flag">明日小考</span>` : ''}
              </td>
              <td>
                <div class="task-item-title">${escapeHtml(t.title)}</div>
                <ul class="step-checks">
                  ${steps
                    .map(
                      st => `
                      <li>
                        <span class="mini-box"></span>
                        <span>${formatInlineMd(st)}</span>
                      </li>
                    `
                    )
                    .join('')}
                </ul>
              </td>
              <td class="self-check-col" style="width:128px;">
                <div>□ 全對順暢</div>
                <div>□ 訂正後懂了</div>
                <div>卡關題號：______</div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="4" style="text-align:center;padding:20px;color:var(--ink-muted);">
          這天目前沒有待辦項目。
        </td>
      </tr>
    `;

  const remindersHtml = reminders.length
    ? `
      <section>
        <div class="sec-head">
          <div class="sec-title">動筆前先看一眼（今日避錯重點）</div>
        </div>
        <div class="reminder-box">
          ${reminders
            .map(
              r => `
              <div class="reminder-item">
                <strong>【${escapeHtml(r.subject)}】</strong>${formatInlineMd(r.tip)}
              </div>
            `
            )
            .join('')}
        </div>
      </section>
    `
    : '';

  let practiceSectionHtml = '';
  let answerStripHtml = '';

  if (includePracticeBox) {
    if (dictInfo && dictInfo.pairs.length) {
      const cells = [...dictInfo.pairs];
      if (cells.length % 2 === 1) cells.push({ word: '', answer: '' });

      practiceSectionHtml = `
        <section>
          <div class="sec-head">
            <div class="sec-title">${escapeHtml(dictInfo.title)}</div>
            <div class="sec-hint">寫完再用紅筆對照最下方課本標準字訂正</div>
          </div>
          <div class="practice-box">
            <div class="dict-grid">
              ${cells
                .map((item, i) =>
                  item.word
                    ? `
                    <div class="dict-cell">
                      <span class="dict-word">${i + 1}. ${escapeHtml(item.word)}：</span>
                      <span class="dict-line"></span>
                    </div>
                  `
                    : `<div class="dict-cell"></div>`
                )
                .join('')}
            </div>
            <div class="scratch-area" style="min-height:54px;">
              算式／卡住題號筆記：
            </div>
          </div>
        </section>
      `;

      const keyPairs = dictInfo.pairs.filter(p => p.answer);
      if (keyPairs.length) {
        answerStripHtml = `
          <div class="fold-answer">
            <div class="fold-label">✂ 寫之前可先把下面這條往後折，默寫完再翻開逐字核對（錯字請用紅筆重寫一次）：</div>
            <div class="upside-down-key">
              【標準注釋核對】${keyPairs.map((p, i) => `${i + 1}.${escapeHtml(p.word)}＝${escapeHtml(p.answer)}`).join(' ｜ ')}
            </div>
          </div>
        `;
      }
    } else {
      practiceSectionHtml = `
        <section>
          <div class="sec-head">
            <div class="sec-title">重算算式 ＆ 錯題訂正欄</div>
            <div class="sec-hint">計算題請寫出完整等式與單位，方便拍照檢查哪一步卡住</div>
          </div>
          <div class="practice-box">
            <div class="scratch-area" style="min-height:145px;">
              題號與算式紀錄：
            </div>
          </div>
        </section>
      `;
    }
  }

  document.getElementById('printApp').innerHTML = `
    <div class="screen-bar no-print">
      <div class="bar-group">
        <a class="bar-btn" href="./index.html#schedule">← 回到讀書桌</a>
        <label for="selPrintDate" style="font-size:14px;font-weight:700;">選擇列印日期：</label>
        <select id="selPrintDate" class="bar-select">${dateOptionsHtml}</select>
        <label class="bar-check">
          <input type="checkbox" id="chkPractice" ${includePracticeBox ? 'checked' : ''} />
          <span>附上默寫／算式欄</span>
        </label>
      </div>
      <div class="bar-group">
        <button type="button" class="bar-btn primary" id="btnPrintNow">🖨️ 列印這張 A4 任務單</button>
      </div>
    </div>

    <main class="a4-sheet">
      <header class="sheet-header">
        <div>
          <h1 class="sheet-title">${escapeHtml(data.meta.studentName || 'Jasmine')} 今日讀書任務單</h1>
          <div class="sheet-subtitle mono">
            日期：${escapeHtml(selectedDate)}（星期${escapeHtml(wk)}） ｜ 距離第三次段考 ${diffDays} 天
          </div>
        </div>
        <div class="time-box mono">
          <div>開始時間：_____ : _____　完成時間：_____ : _____</div>
          <div>全部完成後：□ 已對答案紅筆訂正　□ 已拍照上傳驗收</div>
        </div>
      </header>

      <section>
        <div class="sec-head">
          <div class="sec-title">今日課表項目（共 ${dayTasks.length} 項）</div>
          <div class="sec-hint">每做完一小步就打勾，遇到不會的題號記在右欄</div>
        </div>
        <table class="task-table">
          <thead>
            <tr>
              <th style="text-align:center;">完成</th>
              <th>科目</th>
              <th>今天要寫的頁碼與步驟</th>
              <th>寫完自評</th>
            </tr>
          </thead>
          <tbody>${taskRowsHtml}</tbody>
        </table>
      </section>

      ${remindersHtml}

      ${practiceSectionHtml}

      <footer class="sheet-footer">
        <div class="signoff-bar">
          <span>完成後把這張任務單連同講義／考卷一起拍照上傳，系統就會更新進度。</span>
          <span>家長鼓勵／簽名：__________________</span>
        </div>
        ${answerStripHtml}
      </footer>
    </main>
  `;

  document.getElementById('selPrintDate')?.addEventListener('change', ev => {
    selectedDate = ev.target.value;
    const url = new URL(window.location.href);
    url.searchParams.set('date', selectedDate);
    history.replaceState(null, '', url);
    render();
  });

  document.getElementById('chkPractice')?.addEventListener('change', ev => {
    includePracticeBox = ev.target.checked;
    render();
  });

  document.getElementById('btnPrintNow')?.addEventListener('click', () => {
    window.print();
  });
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('date')) {
    selectedDate = params.get('date');
  }
  data = await loadData();
  render();
}

init();
