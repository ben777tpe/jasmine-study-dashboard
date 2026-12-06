import {
  escapeHtml,
  formatInlineMd,
  parseDateLocal,
  getTodayStr,
  getWeekdayLabel,
  computeRollingTasks
} from './utils.js?v=11.0';

let data = null;
let selectedDate = null;
let includePracticeBox = true;

function daysBetween(fromStr, toStr) {
  const a = parseDateLocal(fromStr);
  const b = parseDateLocal(toStr);
  return Math.round((b - a) / 86400000);
}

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
      const [meta, sched, weakData, subjBundle] = await Promise.all([
        metaRes.json(),
        schedRes.json(),
        weakRes.json(),
        subjRes.json()
      ]);
      const weaknesses = Array.isArray(weakData) ? weakData : weakData.weaknesses || [];
      return {
        meta,
        weeklyQuizzes: sched.weeklyQuizzes || [],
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
    .split(/(?:；|。(?=\S)|，(?=再寫|順便|並)|(?:\s*＋\s*)(?=完成|遮住|寫|拍|一併|並|再))/)
    .map(s => s.trim().replace(/^[，、。；]+|[。；]+$/g, ''))
    .filter(Boolean);
  return parts.length ? parts : [raw];
}

function extractDictationItems(dayTasks, units) {
  const pairs = [];
  for (const t of dayTasks) {
    const blob = `${t.title || ''} ${t.pages || ''}`;
    if (!/(默寫|默測|手寫|聽寫)/.test(blob)) continue;

    const inlineMatches = [...blob.matchAll(/([\u4e00-\u9fa5]{1,4})[（(]([^）)]+)[）)]/g)];
    if (inlineMatches.length >= 4) {
      for (const m of inlineMatches) {
        const word = m[1].trim();
        const ans = m[2].trim();
        if (!['照課本', '嚴禁', '例如', '或印出'].some(skip => ans.includes(skip))) {
          pairs.push({ word, answer: ans });
        }
      }
      if (pairs.length) return { title: `${t.subject} ${t.unitCode || ''} 手寫默寫格`, pairs };
    }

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
    // Skip spoiling L7 glosses if dictation grid is already shown
    if (hasDictation && w.id === 'W03') continue;
    const byId = taskIds.some(tid => String(w.linkedSchedule || '').includes(tid));
    const bySubj = subjectIds.has(w.subjectId);
    if (byId || bySubj) {
      matched.push({ ...w, priorityScore: (byId ? 2 : 0) + (bySubj ? 1 : 0) });
    }
  }
  matched.sort((a, b) => b.priorityScore - a.priorityScore);

  return matched.slice(0, 2).map(w => ({
    subject: w.subject,
    unit: w.unit,
    tip: w.tip
  }));
}

function compactQuizPrep(prep) {
  const txt = String(prep || '').replace(/^跨七課小段考規格！/, '').trim();
  const firstClause = txt.split(/[；。]/)[0].trim();
  return firstClause.length > 46 ? firstClause.slice(0, 45) + '…' : firstClause;
}

function compactPrepDays(daysStr) {
  const parts = String(daysStr || '').split('、').filter(Boolean);
  if (parts.length <= 3) return daysStr;
  return `${parts[0]}～${parts[parts.length - 1]}`;
}

function render() {
  const todayStr = getTodayStr();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);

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

  // Upcoming weekly quizzes within 10 days of selectedDate (max 4 rows to stay cleanly on 1 A4 page)
  const upcomingQuizzes = (data.weeklyQuizzes || [])
    .filter(q => {
      const diff = daysBetween(selectedDate, q.date);
      return diff >= 0 && diff <= 10;
    })
    .slice(0, 4);

  const dictInfo = extractDictationItems(dayTasks, data.units || []);
  const reminders = pickRelevantReminders(dayTasks, data.weaknesses || [], Boolean(dictInfo));
  const prevCorrections = (data.dailyTasks || []).filter(t => {
    if (!t.conceptCorrection) return false;
    const diff = daysBetween(t.date, selectedDate);
    const hasSpecificError = /(?:第\s*\d+\s*題|優良|隨堂|錯|誤|漏)/.test(t.conceptCorrection);
    return diff >= 1 && diff <= 2 && hasSpecificError;
  });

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
              <td style="width:34px;text-align:center;">
                <span class="big-check"></span>
              </td>
              <td style="width:90px;">
                <div class="subj-cell">${idx + 1}. ${escapeHtml(t.subject)}</div>
                ${t.unitCode ? `<span class="unit-sub mono">${escapeHtml(t.unitCode)}</span>` : ''}
                ${t.quizUrgent ? `<span class="quiz-flag">小考優先</span>` : ''}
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
              <td class="self-check-col" style="width:124px;">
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
        <td colspan="4" style="text-align:center;padding:16px;color:var(--ink-muted);">
          這天目前沒有待辦項目。
        </td>
      </tr>
    `;

  const weeklyQuizHtml = upcomingQuizzes.length
    ? `
      <section>
        <div class="sec-head">
          <div class="sec-title">近期學校週考範圍 ＆ 準備檢核（接下來 10 天內）</div>
          <div class="sec-hint">週一國文・週二社會・週三英語・週四數學・週五理化</div>
        </div>
        <table class="quiz-table">
          <thead>
            <tr>
              <th style="width:98px;">考試日</th>
              <th style="width:155px;">科目與週考範圍</th>
              <th>考前準備重點（已拆入課表日）</th>
              <th style="width:68px;text-align:center;">考前自檢</th>
            </tr>
          </thead>
          <tbody>
            ${upcomingQuizzes
              .map(q => {
                const dLeft = daysBetween(selectedDate, q.date);
                const badge = dLeft === 0 ? '今天考' : dLeft === 1 ? '明天考' : `${dLeft}天後`;
                return `
                  <tr>
                    <td class="mono" style="white-space:nowrap;">
                      <strong>${escapeHtml(q.date.slice(5).replace('-', '/'))}(${escapeHtml(q.weekday)})</strong>
                      <div style="font-size:11px;color:var(--ink-muted);">${escapeHtml(badge)}</div>
                    </td>
                    <td>
                      <strong>${escapeHtml(q.subject)}</strong>：${escapeHtml(q.scope)}
                    </td>
                    <td>
                      ${formatInlineMd(compactQuizPrep(q.prep))}
                      <span class="mono" style="color:var(--ink-muted);font-size:11px;">［排程：${escapeHtml(compactPrepDays(q.prepDays))}］</span>
                    </td>
                    <td style="text-align:center;white-space:nowrap;">□ 就緒</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </section>
    `
    : '';

  const prevCorrectionHtml = prevCorrections.length
    ? `
      <section>
        <div class="sec-head">
          <div class="sec-title">✎ 前次作業老師觀念訂正（寫新進度前先翻開講義用紅筆改好）</div>
          <div class="sec-hint">□ 已翻開原頁碼訂正完畢</div>
        </div>
        <div class="reminder-box" style="border-left-width:4px;">
          ${prevCorrections
            .map(
              c => `
              <div class="reminder-item" style="white-space:pre-line;">
                <strong>【${escapeHtml(c.subject)} · ${escapeHtml(c.date.slice(5).replace('-', '/'))}】</strong>${formatInlineMd(c.conceptCorrection)}
              </div>
            `
            )
            .join('')}
        </div>
      </section>
    `
    : '';

  const remindersHtml = reminders.length
    ? `
      <section>
        <div class="sec-head">
          <div class="sec-title">今日寫題避錯提醒</div>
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
            <div class="sec-hint">照課本原字寫，寫完再翻開最下方折線逐字核對</div>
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
          </div>
        </section>
      `;

      const keyPairs = dictInfo.pairs.filter(p => p.answer);
      if (keyPairs.length) {
        answerStripHtml = `
          <div class="fold-answer">
            <div class="fold-label">✂ 默寫前可先把下條往後折，寫完再翻開紅筆對照（錯字重寫一次）：</div>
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
            <div class="sec-title">不會 ／ 卡住題號記錄區</div>
            <div class="sec-hint">寫完改完後連同作業一起拍一張上傳，系統會針對你寫的題號給解析</div>
          </div>
          <table class="task-table">
            <thead>
              <tr>
                <th style="width:14%;">科目</th>
                <th style="width:18%;">頁碼／卷名</th>
                <th style="width:18%;">不會的題號</th>
                <th style="width:50%;">卡在哪裡（哪一步看不懂或常搞混）</th>
              </tr>
            </thead>
            <tbody>
              <tr style="height:30px;"><td></td><td></td><td></td><td></td></tr>
              <tr style="height:30px;"><td></td><td></td><td></td><td></td></tr>
              <tr style="height:30px;"><td></td><td></td><td></td><td></td></tr>
              <tr style="height:30px;"><td></td><td></td><td></td><td></td></tr>
            </tbody>
          </table>
        </section>
      `;
    }
  }

  document.getElementById('printApp').innerHTML = `
    <div class="screen-bar no-print">
      <div class="bar-group">
        <a class="bar-btn" href="./index.html#schedule">← 回讀書桌</a>
        <select id="selPrintDate" class="bar-select" aria-label="選擇列印日期">${dateOptionsHtml}</select>
        <label class="bar-check">
          <input type="checkbox" id="chkPractice" ${includePracticeBox ? 'checked' : ''} />
          <span>附默寫／算式欄</span>
        </label>
      </div>
      <div class="bar-group">
        <button type="button" class="bar-btn primary" id="btnPrintNow">🖨️ 列印 A4</button>
      </div>
    </div>

    <main class="a4-sheet">
      <header class="sheet-header">
        <div>
          <h1 class="sheet-title">${escapeHtml(data.meta.studentName || 'Jasmine')} 每日任務單</h1>
          <div class="sheet-subtitle mono">
            日期：${escapeHtml(selectedDate)}（星期${escapeHtml(wk)}） · 離期末考 ${diffDays} 天 · 目標：班排前 5（約 90 分）
          </div>
        </div>
        <div class="time-box mono">
          <div>開始 ____:____ ｜ 完成 ____:____</div>
          <div>□ 已對答案紅筆訂正　□ 改完後拍照上傳一次</div>
        </div>
      </header>

      ${prevCorrectionHtml}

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

      ${weeklyQuizHtml}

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
