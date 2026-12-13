import {
  ICONS,
  escapeHtml,
  formatInlineMd,
  getTodayStr,
  getWeekdayLabel,
  getLocalUploads,
  allSubmissionsMerged,
  getSubjectColor,
  statusBadgeHtml,
  computeRollingTasks,
  taskEffectiveStatus,
  getPocketEvaluation,
  pocketEffectiveStatus,
  buildSevenDayTrack,
  daysBetween,
  hasErrorToFix,
  renderDualReviewHtml,
  computeExamReadiness
} from '../utils.js?v=12.22';

function computeQuickScoreOverview(data, rolling, localUploads) {
  const todayStr = getTodayStr();
  const remoteSubs = data.submissions || [];
  const allSubs = allSubmissionsMerged(data);
  const subjects = data.subjects || [];
  const quizzes = data.weeklyQuizzes || [];

  let urgentAlert = null;

  for (const s of subjects) {
    const base = Number(s.exam2) || 80;
    const subjTasks = rolling.filter(t => t.subjectId === s.id);
    const overdueTasks = subjTasks.filter(
      t => t.date < todayStr && taskEffectiveStatus(t, localUploads, remoteSubs) !== 'verified'
    ).length;

    const nextQuiz = quizzes
      .filter(q => q.subjectId === s.id && daysBetween(todayStr, q.date) >= 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    const nextQuizDays = nextQuiz ? daysBetween(todayStr, nextQuiz.date) : null;
    const hasRecentSub = allSubs.some(sub => sub.subjectId === s.id && daysBetween(sub.date || todayStr, todayStr) <= 7);

    let penalty = 0;
    let alertReason = '';

    if (nextQuiz && nextQuizDays <= 10 && !hasRecentSub) {
      penalty += 2.0;
      alertReason = `${s.name} 距離 ${nextQuiz.date.slice(5).replace('-', '/')} 週考剩 ${nextQuizDays} 天，尚未上傳作答`;
    }
    if (overdueTasks > 0) {
      penalty += overdueTasks * 1.5;
      alertReason = alertReason || `${s.name} 有 ${overdueTasks} 項逾期任務尚未補完`;
    }

    const latestScoredSub = allSubs.find(sub => sub.subjectId === s.id && typeof sub.score === 'number');
    if (latestScoredSub && latestScoredSub.score < 70 && nextQuiz && nextQuizDays <= 7) {
      const candPriority = 100 - latestScoredSub.score + (10 - nextQuizDays) * 5;
      if (!urgentAlert || candPriority > urgentAlert.priority) {
        urgentAlert = {
          priority: candPriority,
          subjectId: s.id,
          text: `最急科目：${s.name} ${nextQuiz.scope.slice(0, 6)} 練習卷 ${latestScoredSub.score} 分（距離 ${nextQuiz.date.slice(5).replace('-', '/')} 週考剩 ${nextQuizDays} 天）· 優先補通錯題觀念`
        };
      }
    }

    if (typeof s.recentQuizScore === 'number' && s.recentQuizScore < base) {
      const drop = Math.min(6, (base - s.recentQuizScore) * 0.45);
      penalty += drop;
      alertReason = `最急科目：${s.name} 最近週考 ${s.recentQuizScore} 分低於二段 ${base} 分`;
    }

    if (alertReason && (!urgentAlert || penalty * 10 > urgentAlert.priority)) {
      urgentAlert = {
        priority: penalty * 10,
        subjectId: s.id,
        text: alertReason
      };
    }
  }

  const readiness = computeExamReadiness(data, rolling, localUploads);
  const baselineAvg = Number(readiness.baselineAvg || data.meta?.baselineAvg || 82.4);
  const estAvg = Number(readiness.predictedAvg || baselineAvg);
  const targetAvg = Number(data.meta?.top3TargetAvg || 90.0);

  return { baselineAvg, estAvg, targetAvg, urgentAlert };
}

function getMildlinerClass(subjectId) {
  const map = {
    chinese: 'ml-coral',
    english: 'ml-sky',
    science: 'ml-matcha',
    math: 'ml-butter',
    history: 'ml-amber',
    geography: 'ml-teal',
    civics: 'ml-lavender'
  };
  return map[subjectId] || 'ml-matcha';
}

export function renderScheduleModule(data, state) {
  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const trackDays = buildSevenDayTrack(data, rolling, localUploads);
  const remoteSubs = data.submissions || [];
  const scoreInfo = computeQuickScoreOverview(data, rolling, localUploads);

  const selectedDate = state.selectedTrackDate || todayStr;
  const isSelectedToday = selectedDate === todayStr;
  const isSelectedPast = selectedDate < todayStr;
  const selShort = selectedDate.slice(5).replace('-', '/');
  const selWk = getWeekdayLabel(selectedDate);
  const isWeekend = ['六', '日'].includes(selWk);

  const selectedDayTasks = rolling
    .filter(t => (isSelectedPast ? t.effectiveDate === selectedDate || t.date === selectedDate : t.effectiveDate === selectedDate))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const selectedDayLogs = isSelectedPast
    ? (data.dailyLogs || []).filter(l => l.date === selectedDate)
    : [];

  const allMergedSubs = allSubmissionsMerged(data);
  const selectedTaskIds = selectedDayTasks.map(t => t.id);
  const extraSelectedUploads = allMergedSubs.filter(u => {
    if (u.date !== selectedDate) return false;
    if (u.isCustomExtra) return true;
    const tgt = String(u.target || '');
    return !selectedTaskIds.some(tid => tid && tgt.includes(tid));
  });

  const prevReviewedTasks = (data.dailyTasks || []).filter(t => {
    if (!t.feedback && !t.conceptCorrection) return false;
    const diff = daysBetween(t.date, todayStr);
    return diff >= 1 && diff <= 2;
  });

  const svgBust = encodeURIComponent(data.meta?.updatedAt || data.meta?.lastUpdated || '12.3');
  const activeDiagramsBySubj = new Map();
  for (const w of data.weaknesses || []) {
    if (w.status === 'resolved' || !w.diagram) continue;
    const arr = activeDiagramsBySubj.get(w.subjectId) || [];
    arr.push(w);
    activeDiagramsBySubj.set(w.subjectId, arr);
  }
  const subjHasDiagram = new Set(activeDiagramsBySubj.keys());

  const rangeLabel = trackDays.length
    ? `${trackDays[0].shortDate} – ${trackDays[trackDays.length - 1].shortDate}`
    : '';
  const monthNum = Number((trackDays.find(d => d.isToday) || trackDays[0] || {}).date?.slice(5, 7) || 12);

  const stripHtml = trackDays
    .map(d => {
      let middleHtml = '';
      if (d.allDone && d.taskCount > 0) {
        middleHtml = `
          <div class="techo-stamp-wrap">
            <span class="techo-stamp">済</span>
            <span class="techo-stamp-label">全完成</span>
          </div>
        `;
      } else if (d.isToday) {
        const total = Math.max(1, d.taskCount);
        const circles = Array.from({ length: Math.min(total, 4) }, (_, idx) =>
          idx < d.doneCount
            ? '<span class="techo-dot-done">✓</span>'
            : '<span class="techo-dot-empty"></span>'
        ).join('');
        middleHtml = `
          <span class="techo-today-pill">今天</span>
          <div class="techo-today-dots">${circles}</div>
          <span class="techo-strip-sub mono">${escapeHtml(d.stateText)}</span>
        `;
      } else {
        const dotCnt = Math.min(Math.max(d.taskCount, 0), 3);
        const dots = dotCnt
          ? `<div class="techo-future-dots">${'<span class="techo-fdot"></span>'.repeat(dotCnt)}</div>`
          : '<div class="techo-future-dots"><span class="techo-fdot muted"></span></div>';
        middleHtml = `${dots}`;
      }

      const quizHtml = (d.quizBadges || []).length
        ? d.quizBadges
            .slice(0, 1)
            .map(
              q =>
                `<div class="techo-quiz-chip ${getMildlinerClass(q.subjectId)}">${escapeHtml(q.shortText)}</div>`
            )
            .join('')
        : !d.allDone && !d.isToday
          ? `<span class="techo-strip-sub">${d.taskCount ? `待寫 ${d.taskCount} 項` : '彈性複習'}</span>`
          : '';

      return `
        <button type="button"
          class="techo-day-strip ${d.isToday ? 'is-today' : ''} ${d.allDone ? 'all-done' : ''} ${selectedDate === d.date ? 'is-selected' : ''}"
          data-select-day="${escapeHtml(d.date)}">
          <div class="techo-strip-head">
            <span class="techo-strip-date mono">${escapeHtml(d.shortDate)}</span>
            <span class="techo-strip-wk">(${escapeHtml(d.weekday)})</span>
          </div>
          <div class="techo-strip-mid">${middleHtml}</div>
          <div class="techo-strip-foot">${quizHtml}</div>
        </button>
      `;
    })
    .join('');

  // Full-width horizontal Score & Alert Strip (Straight, No Tape, No Tilt)
  const clampPct = val => Math.max(0, Math.min(100, ((val - 70) / 30) * 100));
  const basePct = clampPct(scoreInfo.baselineAvg);
  const estPct = clampPct(scoreInfo.estAvg);
  const targetPct = clampPct(scoreInfo.targetAvg);
  const fillLeft = Math.min(basePct, estPct);
  const fillWidth = Math.max(2, Math.abs(estPct - basePct));
  const isEstDrop = scoreInfo.estAvg < scoreInfo.baselineAvg;

  const urgentNoteText = scoreInfo.urgentAlert
    ? scoreInfo.urgentAlert.text
    : '目前各科進度穩定推進中，維持每天按課表完成並上傳作答！';

  const scoreStripHtml = `
    <section class="techo-card techo-score-strip" aria-label="目前整體水位與最急科目">
      <div class="techo-score-strip-left">
        <div class="techo-score-strip-head">
          <span class="techo-score-strip-title">目前整體水位</span>
          <div class="techo-score-readout mono">
            <span>二段 <strong>${scoreInfo.baselineAvg.toFixed(1)}</strong></span>
            <span class="techo-arrow">➔</span>
            <span class="${isEstDrop ? 'text-coral' : 'text-matcha'}">預估 <strong>${scoreInfo.estAvg.toFixed(1)}</strong></span>
            <span class="techo-slash">／</span>
            <span>目標 <strong>${scoreInfo.targetAvg.toFixed(1)}</strong></span>
          </div>
        </div>
        <div class="techo-ruler-wrap">
          <div class="techo-ruler-track">
            <div class="techo-ruler-base-fill" style="width:${basePct}%;"></div>
            <div class="techo-ruler-delta-fill ${isEstDrop ? 'is-neg' : ''}" style="left:${fillLeft}%;width:${fillWidth}%;"></div>
            <div class="techo-ruler-target-pin" style="left:${targetPct}%;"></div>
          </div>
          <div class="techo-ruler-ticks mono">
            <span>70</span>
            <span>80</span>
            <span style="color:#B8432E;font-weight:800;">90.0 目標</span>
            <span>100</span>
          </div>
        </div>
      </div>
      <div class="techo-score-strip-right">
        <span class="techo-alert-mark" aria-hidden="true">!</span>
        <div class="techo-alert-text">${escapeHtml(urgentNoteText)}</div>
      </div>
    </section>
  `;

  const dayHeadingTitle = isSelectedToday
    ? `${selShort} (${selWk}) 今天要寫的進度`
    : isSelectedPast
      ? `${selShort} (${selWk}) 完成紀錄`
      : `${selShort} (${selWk}) 預排進度`;

  const selectedDayRowsHtml = selectedDayTasks.length
    ? selectedDayTasks
        .map(t => {
          const effStatus = taskEffectiveStatus(t, localUploads, remoteSubs);
          const isOk = effStatus === 'verified';
          const reasonText = t.scheduleNote || t.reason || '';
          const hasReview = Boolean(t.feedback || t.conceptCorrection);
          const mlClass = getMildlinerClass(t.subjectId);

          const nextQ = (data.weeklyQuizzes || [])
            .filter(q => q.subjectId === t.subjectId && daysBetween(todayStr, q.date) >= 0)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
          const quizCountdown = nextQ
            ? `${nextQ.date.slice(5).replace('-', '/')} 週考倒數 ${daysBetween(todayStr, nextQ.date)} 天`
            : reasonText;

          const subjDiags = activeDiagramsBySubj.get(t.subjectId) || [];
          const diagDrawerHtml = subjDiags.length
            ? `
              <details class="inline-svg-drawer">
                <summary>展開本課必考觀念圖解（${subjDiags.length} 張）</summary>
                <div class="inline-svg-drawer-body">
                  ${subjDiags
                    .map(
                      d => `
                      <div class="inline-svg-card">
                        <div class="inline-svg-card-head">
                          <strong>${escapeHtml(d.unit)}</strong>
                          <a class="techo-diagram-link" href="./${escapeHtml(d.diagram)}?v=${svgBust}" target="_blank" rel="noopener">放大檢視 ↗</a>
                        </div>
                        <a href="./${escapeHtml(d.diagram)}?v=${svgBust}" target="_blank" rel="noopener">
                          <img class="weak-diagram-img" src="./${escapeHtml(d.diagram)}?v=${svgBust}" alt="${escapeHtml(d.unit)} 觀念圖解" loading="lazy" />
                        </a>
                      </div>
                    `
                    )
                    .join('')}
                </div>
              </details>
            `
            : '';

          const isRetry = effStatus === 'retry';
          const isGrading = effStatus === 'grading';
          const circleCls = isOk ? 'is-checked' : isRetry ? 'is-retry' : isGrading ? 'is-grading' : '';
          const circleChar = isOk ? '✓' : isRetry ? '!' : isGrading ? '⋯' : '';
          return `
          <div class="techo-task-row ${isOk ? 'is-done' : ''}">
            <div class="techo-task-main">
              <div class="techo-check-circle ${circleCls}" aria-hidden="true">${circleChar}</div>
              <div class="techo-task-content">
                <div class="techo-task-meta">
                  <span class="techo-ml-tag ${mlClass}">
                    ${escapeHtml(t.subject)}${quizCountdown ? ` · ${escapeHtml(quizCountdown)}` : ''}
                  </span>
                </div>
                <div class="techo-task-title">${escapeHtml(t.title)}</div>
                <div class="techo-task-desc">${formatInlineMd(t.pages)}</div>
              </div>
              <div class="row-actions">
                ${isOk || isRetry || isGrading ? statusBadgeHtml(effStatus) : ''}
                ${
                  t.examDocUrl
                    ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer} 列印練習卷</a>`
                    : ''
                }
                ${
                  isGrading
                    ? `<button type="button" class="btn btn-subtle btn-sm" data-check-grading="1">${ICONS.refresh} 檢查結果</button>`
                    : !isOk
                      ? `<button type="button" class="btn ${isRetry ? 'btn-retry-upload' : 'btn-subtle'} btn-sm techo-upload-btn"
                          data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                          ${ICONS.camera} ${isRetry ? '上傳重算' : '上傳作答'}
                        </button>`
                      : ''
                }
              </div>
            </div>
            ${diagDrawerHtml}
            ${hasReview ? renderDualReviewHtml(t.feedback, t.conceptCorrection) : ''}
          </div>
        `;
        })
        .join('')
    : `
      <div class="panel-body" style="color:var(--ink-muted);font-size:17px;">
        ${isSelectedToday ? '今天的進度都完成了！' : '這天目前沒有排定進度。'}
      </div>
    `;

  const pastLogsHtml = selectedDayLogs.length
    ? selectedDayLogs
        .map(
          l => `
        <div class="techo-task-row">
          <div class="techo-task-main">
            <div class="techo-check-circle is-checked">✓</div>
            <div class="techo-task-content">
              <div class="techo-task-meta">
                <span class="techo-ml-tag ${getMildlinerClass(l.subjectId)}">${escapeHtml(l.subject)} · 聯絡簿</span>
                ${l.quiz ? `<span class="reason-urgent">小考：${escapeHtml(l.quiz)}</span>` : ''}
              </div>
              <div class="techo-task-title">${escapeHtml(l.content)}</div>
            </div>
          </div>
        </div>
      `
        )
        .join('')
    : '';

  const prevReviewSectionHtml = prevReviewedTasks.length
    ? `
      <section class="techo-card" aria-label="老師批改筆記">
        <div class="techo-card-head">
          <div class="techo-card-title">老師批改筆記（近期已完成 ${prevReviewedTasks.length} 項）</div>
        </div>
        <div class="techo-review-list">
          ${prevReviewedTasks
            .map(t => {
              const color = getSubjectColor(data, t.subjectId);
              const hasDiag = subjHasDiagram.has(t.subjectId);
              return `
                <div class="techo-review-entry">
                  <div class="techo-review-entry-head">
                    <span class="subj-dot" style="--dot-color:${color};"></span>
                    <strong>${escapeHtml(t.subject)} · ${escapeHtml(t.title)}</strong>
                    <span class="mono techo-review-date">${escapeHtml(t.date.slice(5).replace('-', '/'))}</span>
                  </div>
                  <div class="techo-review-grid">
                    ${
                      t.feedback
                        ? `<div class="techo-note-box is-matcha">
                            <div class="techo-note-body"><strong>做穩的地方：</strong>${formatInlineMd(t.feedback)}</div>
                          </div>`
                        : ''
                    }
                    ${
                      t.conceptCorrection
                        ? `<div class="techo-note-box ${hasErrorToFix(t.conceptCorrection) ? 'is-coral' : 'is-butter'}">
                            <div class="techo-note-body"><strong>${hasErrorToFix(t.conceptCorrection) ? '考前必補：' : '順手修正：'}</strong>${formatInlineMd(t.conceptCorrection)}</div>
                            ${
                              hasDiag
                                ? `<div style="margin-top:8px;">
                                    <a class="techo-diagram-link" href="./print-weakness.html?subject=${escapeHtml(t.subjectId)}" target="_blank" rel="noopener">查看圖解卡 →</a>
                                  </div>`
                                : ''
                            }
                          </div>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  const extraUploadsHtml = extraSelectedUploads.length
    ? `
      <section class="techo-card" aria-label="當日其他上傳紀錄">
        <div class="techo-card-head">
          <div class="techo-card-title">${selShort} 其他上傳紀錄</div>
        </div>
        <div class="techo-review-list">
          ${extraSelectedUploads
            .map(u => {
              const color = getSubjectColor(data, u.subjectId);
              return `
                <div class="techo-review-entry">
                  <div class="techo-review-entry-head">
                    <span class="subj-dot" style="--dot-color:${color};"></span>
                    <strong>${escapeHtml(u.subjectName || u.subjectId)} · ${escapeHtml(u.target)}</strong>
                    <span class="mono techo-review-date">共 ${(u.files || []).length} 份</span>
                  </div>
                  ${u.note ? `<div class="techo-task-desc" style="margin-bottom:8px;">備註：${escapeHtml(u.note)}</div>` : ''}
                  ${renderDualReviewHtml(u.feedback, u.conceptCorrection)}
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  // Pocket quizzes for selectedDate (from data/pocket_quizzes/index.json + live/synced submissions)
  const formatShortStamp = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(5, 16).replace('-', '/');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}`;
  };
  const compactSnippet = (txt, maxLen = 74) => {
    const clean = String(txt || '').replace(/`/g, '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
  };

  const dayPockets = (data.pocketQuizzes?.sheets || []).filter(s => s.date === selectedDate);
  const evaluatedPockets = dayPockets.map(sheet => ({
    sheet,
    ev: getPocketEvaluation(sheet, localUploads, remoteSubs)
  }));
  const pocketDoneCount = evaluatedPockets.filter(x => x.ev.state === 'verified').length;

  const pocketProgressDotsHtml = evaluatedPockets
    .map(({ sheet, ev }) => {
      if (ev.state === 'verified') {
        return `<span class="pocket-dot is-verified" title="${escapeHtml(sheet.subject)}：AI 批改通過">✓</span>`;
      }
      if (ev.state === 'retry') {
        return `<span class="pocket-dot is-retry" title="${escapeHtml(sheet.subject)}：需重算">!</span>`;
      }
      if (ev.state === 'grading') {
        return `<span class="pocket-dot is-grading" title="${escapeHtml(sheet.subject)}：AI 批改中">⋯</span>`;
      }
      return `<span class="pocket-dot is-pending" title="${escapeHtml(sheet.subject)}：待寫"></span>`;
    })
    .join('');

  const pocketSectionHtml = dayPockets.length
    ? `
      <section class="techo-card" aria-label="課堂隨身挑戰單">
        <div class="techo-card-head">
          <div class="techo-card-title">課堂隨身挑戰單（${escapeHtml(selShort)} 共 ${dayPockets.length} 張）</div>
          <div class="pocket-head-right">
            <div class="pocket-progress-strip" aria-label="隨身單批改進度">
              ${pocketProgressDotsHtml}
              <span class="pocket-done-count mono">今日 <strong class="pocket-done-num">${pocketDoneCount}</strong> / ${dayPockets.length} 完成</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <a class="btn btn-subtle btn-sm" href="./print-pocket.html?date=${escapeHtml(selectedDate)}&key=1" target="_blank" rel="noopener">
                詳解檢視
              </a>
              <a class="btn btn-subtle btn-sm" href="./print-pocket.html?date=${escapeHtml(selectedDate)}" target="_blank" rel="noopener">
                ${ICONS.printer} 列印全部 ${dayPockets.length} 張
              </a>
            </div>
          </div>
        </div>
        <div class="pocket-grid">
          ${evaluatedPockets
            .map(({ sheet: s, ev }) => {
              const st = ev.state;
              const isVerified = st === 'verified';
              const isRetry = st === 'retry';
              const isGrading = st === 'grading';
              const mlClass = getMildlinerClass(s.subjectId);
              const cleanTitle = s.title.replace(/^週[一二三四五]第\d+節・/, '');
              const cardStateCls = isVerified
                ? 'is-verified is-done'
                : isRetry
                  ? 'is-retry'
                  : isGrading
                    ? 'is-grading'
                    : '';
              const circleCls = isVerified
                ? 'is-checked'
                : isRetry
                  ? 'is-retry'
                  : isGrading
                    ? 'is-grading'
                    : '';
              const circleChar = isVerified ? '✓' : isRetry ? '!' : isGrading ? '⋯' : '';
              const gradedShort = formatShortStamp(ev.gradedAt);
              const uploadedShort = formatShortStamp(ev.uploadedAt);
              const hasReviewDetail = Boolean(ev.feedback || ev.conceptCorrection);

              let midBodyHtml = '';
              if (isVerified && (ev.feedback || ev.scoreText || gradedShort)) {
                midBodyHtml = `
                  <div class="pocket-verified-summary">
                    ${ev.scoreText ? `<span class="pocket-score-pill mono">${escapeHtml(ev.scoreText)}</span>` : ''}
                    <span>${escapeHtml(compactSnippet(ev.feedback || 'AI 批改通過', 56))}</span>
                    ${gradedShort ? `<span class="pocket-time-meta mono">· ${escapeHtml(gradedShort)}</span>` : ''}
                  </div>
                `;
              } else if (isRetry) {
                const retryHead = ev.wrongQuestions.length
                  ? `要重算 ${ev.wrongQuestions.length} 題才算完成`
                  : '請訂正錯題後重新上傳';
                const retryChips = ev.wrongQuestions
                  .map(q => `<span class="pocket-q-chip mono">${escapeHtml(q)}</span>`)
                  .join('');
                const retryText = compactSnippet(
                  ev.conceptCorrection || ev.feedback || '批改判定尚有錯題待訂正，完成訂正後請重新拍照上傳。',
                  84
                );
                midBodyHtml = `
                  <div class="pocket-sticky-note">
                    <div class="pocket-sticky-tape" aria-hidden="true"></div>
                    <div class="pocket-sticky-head">
                      <span class="pocket-retry-mark" aria-hidden="true">再</span>
                      <span>${escapeHtml(retryHead)}</span>
                    </div>
                    <div class="pocket-sticky-body">
                      ${retryChips}
                      <span>${escapeHtml(retryText)}</span>
                    </div>
                  </div>
                `;
              } else if (isGrading) {
                midBodyHtml = `
                  <div class="pocket-grading-box">
                    已上傳${ev.fileCount ? ` ${ev.fileCount} 張作答` : '作答'}${uploadedShort ? `（${escapeHtml(uploadedShort)}）` : ''}，等待批改 Agent 檢視並回寫結果
                  </div>
                `;
              }

              let actionsHtml = '';
              if (isVerified) {
                actionsHtml = `
                  <span class="pocket-badge-verified">✓ 批改通過${ev.scoreText ? ` · ${escapeHtml(ev.scoreText)}` : ''}</span>
                  <div class="pocket-action-right">
                    ${
                      hasReviewDetail
                        ? `<button type="button" class="pocket-review-link" data-view-pocket-review="${escapeHtml(s.id)}">查看批改 ›</button>`
                        : ''
                    }
                    <a class="btn btn-subtle btn-sm" href="./print-pocket.html?date=${escapeHtml(selectedDate)}&id=${escapeHtml(s.id)}" target="_blank" rel="noopener">
                      ${ICONS.printer} 列印
                    </a>
                  </div>
                `;
              } else if (isRetry) {
                actionsHtml = `
                  <span class="pocket-badge-retry">需重算${ev.scoreText ? ` · ${escapeHtml(ev.scoreText)}` : ''}</span>
                  <div class="pocket-action-right">
                    ${
                      hasReviewDetail
                        ? `<button type="button" class="pocket-review-link is-retry" data-view-pocket-review="${escapeHtml(s.id)}">看評語</button>`
                        : ''
                    }
                    <button type="button" class="btn btn-sm btn-retry-upload"
                      data-upload-preset="${escapeHtml(s.subjectId)}|exam|${escapeHtml(s.id)} ${escapeHtml(s.title)}">
                      ${ICONS.camera} 上傳重算
                    </button>
                  </div>
                `;
              } else if (isGrading) {
                actionsHtml = `
                  <span class="pocket-badge-grading">⏳ AI 批改中</span>
                  <div class="pocket-action-right">
                    <button type="button" class="btn btn-subtle btn-sm" data-check-grading="1">
                      ${ICONS.refresh} 檢查結果
                    </button>
                  </div>
                `;
              } else {
                actionsHtml = `
                  <a class="btn btn-subtle btn-sm" href="./print-pocket.html?date=${escapeHtml(selectedDate)}&id=${escapeHtml(s.id)}" target="_blank" rel="noopener">
                    ${ICONS.printer} 列印
                  </a>
                  <div class="pocket-action-right">
                    <button type="button" class="btn btn-subtle btn-sm"
                      data-upload-preset="${escapeHtml(s.subjectId)}|exam|${escapeHtml(s.id)} ${escapeHtml(s.title)}">
                      ${ICONS.camera} 上傳作答
                    </button>
                  </div>
                `;
              }

              return `
                <div class="pocket-card ${cardStateCls}" data-pocket-id="${escapeHtml(s.id)}">
                  <div class="pocket-card-main">
                    <div class="techo-check-circle pocket-check-circle ${circleCls}" aria-hidden="true">${circleChar}</div>
                    <div class="pocket-card-body">
                      <div class="pocket-card-top">
                        <span class="techo-ml-tag ${mlClass}">${escapeHtml(s.subject)}</span>
                        <span class="pocket-period mono">${escapeHtml(s.period || '')}</span>
                      </div>
                      <div class="pocket-title">${escapeHtml(cleanTitle)}</div>
                    </div>
                  </div>
                  ${midBodyHtml}
                  <div class="pocket-actions">${actionsHtml}</div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="pocket-legend" aria-label="狀態圖例">
          <span class="pocket-legend-item"><span class="pocket-dot is-verified">✓</span> AI 批改通過＝完成</span>
          <span class="pocket-legend-item"><span class="pocket-dot is-retry">!</span> 需重算＝不算完成，附錯題提示</span>
          <span class="pocket-legend-item"><span class="pocket-dot is-grading">⋯</span> 已上傳、等待 Agent 批改回寫</span>
          <span class="pocket-legend-item"><span class="pocket-dot is-pending"></span> 待寫</span>
        </div>
      </section>
    `
    : '';

  const recentOverdueTasks = isSelectedToday
    ? rolling
        .filter(t => {
          if (!t.date || t.date >= todayStr) return false;
          const age = daysBetween(t.date, todayStr);
          if (age < 1 || age > 5) return false;
          return taskEffectiveStatus(t, localUploads, remoteSubs) !== 'verified';
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    : [];

  const overdueDrawerHtml = recentOverdueTasks.length
    ? `
      <details class="inline-svg-drawer" style="margin:0 18px 16px;">
        <summary>近期尚未補傳的進度（${recentOverdueTasks.length} 項，點此展開補交）</summary>
        <div class="inline-svg-drawer-body" style="display:flex;flex-direction:column;gap:10px;">
          ${recentOverdueTasks
            .map(t => {
              const effStatus = taskEffectiveStatus(t, localUploads, remoteSubs);
              const isRetry = effStatus === 'retry';
              const mlClass = getMildlinerClass(t.subjectId);
              return `
                <div class="techo-task-row" style="border:1px solid var(--border-light);border-radius:10px;padding:10px 12px;background:#fff;">
                  <div class="techo-task-main">
                    <div class="techo-task-content">
                      <div class="techo-task-meta">
                        <span class="techo-ml-tag ${mlClass}">${escapeHtml(t.subject)} · 原排 ${escapeHtml(t.date.slice(5).replace('-', '/'))}</span>
                      </div>
                      <div class="techo-task-title" style="font-size:15px;">${escapeHtml(t.title)}</div>
                      <div class="techo-task-desc" style="font-size:13px;">${formatInlineMd(t.pages)}</div>
                    </div>
                    <div class="row-actions">
                      <button type="button" class="btn ${isRetry ? 'btn-retry-upload' : 'btn-subtle'} btn-sm techo-upload-btn"
                        data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                        ${ICONS.camera} ${isRetry ? '上傳重算' : '補傳作答'}
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </details>
    `
    : '';

  return `
    <div class="module-stack">
      ${scoreStripHtml}

      <section class="techo-card techo-cal-card" aria-label="手帳日曆">
        <div class="techo-card-head">
          <div class="techo-card-title">${monthNum} 月手帳日曆</div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${
              !isSelectedToday
                ? `<button type="button" class="btn btn-subtle btn-sm" data-select-day="${escapeHtml(todayStr)}">回到今天</button>`
                : ''
            }
            <span class="techo-range-pill mono">${escapeHtml(rangeLabel)}</span>
          </div>
        </div>
        <div class="techo-strip-row">${stripHtml}</div>
      </section>

      <section class="techo-card" aria-label="選定日期進度">
        <div class="techo-card-head">
          <div class="techo-card-title">${escapeHtml(dayHeadingTitle)}</div>
          <span class="techo-quota-badge">${isWeekend ? '週末配額' : '平日配額'} ${selectedDayTasks.length} 項</span>
        </div>
        <div class="techo-task-list">${selectedDayRowsHtml}${pastLogsHtml}</div>
        ${overdueDrawerHtml}
      </section>

      ${pocketSectionHtml}
      ${prevReviewSectionHtml}
      ${extraUploadsHtml}
    </div>
  `;
}
