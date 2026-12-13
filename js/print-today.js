import {
  escapeHtml,
  formatInlineMd,
  parseDateLocal,
  getTodayStr,
  getWeekdayLabel,
  computeRollingTasks,
  hasErrorToFix,
  computeExamReadiness,
  getSubjectColor
} from './utils.js?v=12.22';

const DAY_THEMES = {
  '一': { name: '櫻霧珊瑚粉', main: '#C84B5A', soft: '#FFF6F7', tint: '#FDE3E7', border: '#EBB6BE' },
  '二': { name: '抹茶森綠', main: '#1D634C', soft: '#F2F9F6', tint: '#DCF0E8', border: '#A8D5C4' },
  '三': { name: '晴空海藍', main: '#1E5B88', soft: '#F2F8FC', tint: '#DCECF8', border: '#A9CBE6' },
  '四': { name: '暖陽琥珀橘', main: '#B86B14', soft: '#FFF9F0', tint: '#FDEBD0', border: '#EBC896' },
  '五': { name: '薰衣草紫', main: '#5B3E96', soft: '#F7F4FC', tint: '#EAE2FA', border: '#C7B6E8' },
  '六': { name: '湖水青瓷', main: '#186A6B', soft: '#F1FAFA', tint: '#D7F0F0', border: '#A3D7D7' },
  '日': { name: '莓果玫瑰', main: '#9A3B5E', soft: '#FDF4F7', tint: '#F7DFE7', border: '#E0AFC0' }
};

function applyDayTheme(wk) {
  const th = DAY_THEMES[wk] || DAY_THEMES['二'];
  const root = document.documentElement;
  root.style.setProperty('--day-main', th.main);
  root.style.setProperty('--day-soft', th.soft);
  root.style.setProperty('--day-tint', th.tint);
  root.style.setProperty('--day-border', th.border);
  return th;
}

let data = null;
let selectedDate = null;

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
        submissions: subjBundle.submissions || []
      };
    }
  } catch (_) {}

  const fallback = await fetch(`./data.json?t=${bust}`, { cache: 'no-store' });
  return fallback.json();
}

function computeProjectedAvg(d, rolling) {
  const readiness = computeExamReadiness(d, rolling, []);
  return {
    baseAvg: Number(readiness.baselineAvg || d.meta?.baselineAvg || 82.4).toFixed(1),
    estAvg: Number(readiness.predictedAvg || d.meta?.baselineAvg || 82.4).toFixed(1),
    targetAvg: Number(d.meta?.top3TargetAvg || 90).toFixed(0)
  };
}

function summarizeCorrection(text, maxLen = 108) {
  const clean = String(text || '').replace(/`/g, '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? clean.slice(0, maxLen - 1) + '…' : clean;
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
  const dayTheme = applyDayTheme(wk);
  const shortDate = selectedDate.slice(5).replace('-', '/');
  const noCode = selectedDate.slice(5).replace('-', '');
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date(selectedDate)) / 86400000));
  const avg = computeProjectedAvg(data, rolling, selectedDate);

  // Next 3 upcoming weekly quizzes
  const upcomingQuizzes = (data.weeklyQuizzes || [])
    .filter(q => daysBetween(selectedDate, q.date) >= 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 3);

  // Recent 1-2 day reviewed tasks (max 2 for clean 1-page A4 fit)
  const prevReviews = (data.dailyTasks || [])
    .filter(t => (t.feedback || t.conceptCorrection) && daysBetween(t.date, selectedDate) >= 1 && daysBetween(t.date, selectedDate) <= 2)
    .sort((a, b) => (hasErrorToFix(b.conceptCorrection) ? 1 : 0) - (hasErrorToFix(a.conceptCorrection) ? 1 : 0))
    .slice(0, 2);

  const dateOptionsHtml = availableDates
    .map(d => {
      const count = rolling.filter(t => t.effectiveDate === d).length;
      const tag = d === todayStr ? '今天' : `星期${getWeekdayLabel(d)}`;
      return `<option value="${escapeHtml(d)}" ${d === selectedDate ? 'selected' : ''}>${escapeHtml(d)}（${tag} · ${count} 項）</option>`;
    })
    .join('');

  const compactQa = dayTasks.length >= 3;

  const taskCardsHtml = dayTasks.length
    ? dayTasks
        .map(t => {
          const isOk = t.status === 'verified';
          const nextQ = (data.weeklyQuizzes || [])
            .filter(q => q.subjectId === t.subjectId && daysBetween(selectedDate, q.date) >= 0)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
          const countdownText = nextQ
            ? `${nextQ.date.slice(5).replace('-', '/')} 週考倒數 ${daysBetween(selectedDate, nextQ.date)} 天`
            : t.unitCode || '本週進度';

          const subjColor = getSubjectColor(data, t.subjectId);
          return `
            <div class="task-card-wrap">
              <div class="task-card-shadow tone-dots-dense" aria-hidden="true"></div>
              <div class="task-card" style="--subj-color:${escapeHtml(subjColor)};">
                <div class="task-top">
                  <span class="big-check">${isOk ? '✓' : ''}</span>
                  <div class="task-body">
                    <div class="task-tags">
                      <span class="subj-inv">${escapeHtml(t.subject)}</span>
                      <span class="countdown-tone tone-dots-light mono"><span>${escapeHtml(countdownText)}</span></span>
                    </div>
                    <div class="task-title">${escapeHtml(t.title)}</div>
                    <div class="task-desc">${formatInlineMd(t.pages)}</div>
                  </div>
                </div>
                <div class="qa-box">
                  <div class="qa-margin-tone tone-dots-dense" aria-hidden="true"></div>
                  <div class="qa-inner">
                    <div class="qa-head">
                      <span class="qa-label">不會／卡住的題號或想問的問題：</span>
                      <span class="qa-hint">寫完拍照上傳，老師直接針對題號講解</span>
                    </div>
                    <div class="qa-lines ${compactQa ? 'compact' : ''}"></div>
                  </div>
                </div>
              </div>
            </div>
          `;
        })
        .join('')
    : `
      <div class="task-card">
        <div style="text-align:center;padding:18px;font-weight:700;">這天目前沒有待辦進度。</div>
      </div>
    `;

  const prevReviewHtml = prevReviews.length
    ? `
      <section>
        <div class="sec-head">
          <div class="sec-title"><span class="sec-sq"></span> 前次作業老師批改重點（${escapeHtml(prevReviews[0].date.slice(5).replace('-', '/'))}）</div>
        </div>
        <div class="review-grid">
          ${prevReviews
            .map(t => {
              const needsFix = hasErrorToFix(t.conceptCorrection);
              const summaryText = t.conceptCorrection
                ? summarizeCorrection(t.conceptCorrection, 108)
                : summarizeCorrection(t.feedback, 108);
              return `
                <div class="rev-card">
                  <div class="rev-head">
                    <div class="rev-title">${escapeHtml(t.subject)} · ${escapeHtml(t.title.slice(0, 18))}</div>
                    <span class="rev-badge ${needsFix ? 'is-fix tone-hatch' : ''}"><span>${needsFix ? '考前必補' : '訂正完成'}</span></span>
                  </div>
                  <div class="rev-text">${formatInlineMd(summaryText)}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  const quizStripHtml = upcomingQuizzes.length
    ? `
      <div class="quiz-strip">
        ${upcomingQuizzes
          .map((q, idx) => {
            const dLeft = daysBetween(selectedDate, q.date);
            const isUrgent = q.subjectId === 'science' || dLeft <= 4 && idx === 1 || dLeft <= 2;
            const qDate = `${q.date.slice(5).replace('-', '/')} (${q.weekday})`;
            const scopeShort = q.scope.replace(/（[^）]*）/g, '').slice(0, 12);
            return `
              <div class="quiz-cell ${isUrgent ? 'is-urgent tone-dots-dense' : 'tone-dots-light'}">
                <div class="quiz-cell-inner mono">
                  ${escapeHtml(qDate)} ${escapeHtml(q.subject)} ${escapeHtml(scopeShort)}${isUrgent ? '・最急' : ''}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `
    : '';

  document.getElementById('printApp').innerHTML = `
    <div class="screen-bar no-print">
      <div class="bar-group">
        <a class="bar-btn" href="./index.html">← 回到手帳主頁</a>
        <select class="bar-select" id="dateSelect">${dateOptionsHtml}</select>
      </div>
      <div class="bar-group">
        <span class="mono" style="font-size:12.5px;font-weight:700;color:var(--day-main);">今日主題色：${escapeHtml(dayTheme.name)}</span>
        <button type="button" class="bar-btn primary" style="background:var(--day-main);border-color:var(--day-main);" id="btnPrintNow">列印 ／ 匯出 A4 PDF</button>
      </div>
    </div>

    <article class="a4-sheet">
      <header class="sheet-header">
        <div class="head-left">
          <div class="kicker-row mono">
            <span class="kicker-badge">DAILY STUDY SHEET</span>
            <span class="kicker-no">NO. ${escapeHtml(noCode)}</span>
          </div>
          <h1 class="sheet-title">${escapeHtml(data.meta.studentName || 'Jasmine')} 每日任務單 · ${escapeHtml(shortDate)} (${escapeHtml(wk)})</h1>
          <div class="hatch-bar tone-hatch" aria-hidden="true"></div>
          <div class="sheet-meta mono">距離期末考 ${diffDays} 天 ｜ 目標：班排前 5（加權 ${avg.targetAvg} 分）</div>
        </div>
        <div class="head-right">
          <div class="score-frame">
            <div class="score-inner">
              <div class="score-top tone-dots-light"><span>段考目標追蹤</span></div>
              <div class="score-val mono">二段 ${avg.baseAvg} ➔ 預估 ${avg.estAvg}</div>
            </div>
          </div>
          <div class="stamp-circle">今日完成<br/>印章</div>
        </div>
      </header>

      <section>
        <div class="sec-head">
          <div class="sec-title"><span class="sec-sq"></span> 今日必做進度</div>
          <div class="sec-right">完成請打勾 ✓</div>
        </div>
        <div class="task-stack">${taskCardsHtml}</div>
      </section>

      ${prevReviewHtml}

      <footer class="sheet-footer">
        ${quizStripHtml}
        <div class="signoff-row">
          <div>家長／自我檢核簽名：<span class="sign-line"></span></div>
          <div><span class="mini-sq"></span>已拍照上傳</div>
        </div>
      </footer>
    </article>
  `;

  document.getElementById('dateSelect')?.addEventListener('change', ev => {
    selectedDate = ev.target.value;
    render();
  });
  document.getElementById('btnPrintNow')?.addEventListener('click', () => window.print());
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const urlDate = params.get('date');
  if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
    selectedDate = urlDate;
  }
  data = await loadData();
  render();
}

init();
