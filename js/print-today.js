import {
  escapeHtml,
  formatInlineMd,
  parseDateLocal,
  getTodayStr,
  getWeekdayLabel,
  computeRollingTasks,
  hasErrorToFix
} from './utils.js?v=12.0';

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

function computeProjectedAvg(d, rolling, refDate) {
  const subjects = d.subjects || [];
  const units = d.units || [];
  const quizzes = d.weeklyQuizzes || [];
  const subs = d.submissions || [];
  let baseSum = 0;
  let estSum = 0;
  let wSum = 0;

  for (const s of subjects) {
    const w = Number(s.weight) || 1;
    const base = Number(s.exam2) || 80;
    const target = Number(s.target) || 90;
    const su = units.filter(u => u.subjectId === s.id);
    const doneStages = su.reduce(
      (acc, u) => acc + (u.stages?.concept ? 1 : 0) + (u.stages?.practice ? 1 : 0) + (u.stages?.explain ? 1 : 0),
      0
    );
    const ratio = doneStages / Math.max(1, su.length * 3);
    const verifiedCnt = rolling.filter(t => t.subjectId === s.id && t.status === 'verified').length;
    const nextQ = quizzes
      .filter(q => q.subjectId === s.id && daysBetween(refDate, q.date) >= 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    const hasRecentSub = subs.some(sub => sub.subjectId === s.id && daysBetween(sub.date || refDate, refDate) <= 7);

    const gain = Math.min(target - base, ratio * (target - base) * 0.65 + verifiedCnt * 0.9);
    const penalty = nextQ && daysBetween(refDate, nextQ.date) <= 10 && !hasRecentSub ? 2.0 : 0;
    const est = Math.max(50, Math.min(100, base + gain - penalty));
    baseSum += base * w;
    estSum += est * w;
    wSum += w;
  }

  return {
    baseAvg: wSum ? (baseSum / wSum).toFixed(1) : Number(d.meta?.baselineAvg || 82.4).toFixed(1),
    estAvg: wSum ? (estSum / wSum).toFixed(1) : Number(d.meta?.baselineAvg || 82.4).toFixed(1),
    targetAvg: Number(d.meta?.top3TargetAvg || 90).toFixed(0)
  };
}

function summarizeCorrection(text, maxLen = 112) {
  const clean = String(text || '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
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

          return `
            <div class="task-card-wrap">
              <div class="task-card-shadow tone-dots-dense" aria-hidden="true"></div>
              <div class="task-card">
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
        <button type="button" class="bar-btn primary" id="btnPrintNow">列印 ／ 匯出 A4 黑白 PDF</button>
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
