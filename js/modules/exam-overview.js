import {
  ICONS,
  escapeHtml,
  formatInlineMd,
  getLocalUploads,
  allSubmissionsMerged,
  computeRollingTasks,
  computeExamReadiness,
  unitPct,
  renderDualReviewHtml,
  getTodayStr,
  daysBetween
} from '../utils.js?v=9.1';

export function renderExamOverviewModule(data, state) {
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const exam = computeExamReadiness(data, rolling, localUploads);
  const allSubs = allSubmissionsMerged(data);
  const report = data.weeklyReport || null;
  const todayStr = getTodayStr();

  const selectedId =
    state.selectedSubjectId || (exam.subjectCards[0] && exam.subjectCards[0].id) || 'science';
  const currentSubj =
    exam.subjectCards.find(s => s.id === selectedId) || exam.subjectCards[0];
  const detailTab = state.examDetailTab || 'units';

  // Top 3 biggest score-gap subjects for "離目標還差多少"
  const topGapSubjects = [...exam.subjectCards]
    .sort((a, b) => b.scoreGap * b.weight - a.scoreGap * a.weight)
    .slice(0, 3);

  // Recent concrete progress wins from graded submissions
  const recentWins = allSubs.filter(s => s.feedback).slice(0, 3);

  const heroHtml = `
    <section class="exam-hero-grid" aria-label="段考總進度核心指標">
      <div class="hero-card">
        <div class="hero-card-label">目前進度走到哪</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">${exam.overallPct}%</span>
          <span class="hero-card-unit">三段全範圍</span>
        </div>
        <div class="progress-track" style="margin:10px 0 12px;">
          <div class="progress-fill" style="width:${exam.overallPct}%;"></div>
        </div>
        <div class="hero-card-detail">
          已完成 <strong>${exam.doneUnits}</strong> 單元、進行中 <strong>${exam.inProgressUnits}</strong> 單元，還有 <strong>${exam.notStartedUnits}</strong> 單元未開始（共 ${exam.totalUnits} 單元）。
        </div>
      </div>

      <div class="hero-card">
        <div class="hero-card-label">離段考目標還差多少</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">+${exam.gapToTop3.toFixed(1)}</span>
          <span class="hero-card-unit">分（二段 ${exam.baselineAvg.toFixed(1)} ➔ 目標 ${exam.top3TargetAvg.toFixed(0)}）</span>
        </div>
        <div class="hero-gap-bar">
          <span>先跨過頂標 ${exam.topBenchmarkAvg.toFixed(1)} 只差 <strong>+${exam.gapToTopBenchmark.toFixed(1)} 分</strong></span>
        </div>
        <div class="hero-card-detail">
          主要從這三科追回：${topGapSubjects
            .map(s => `<strong>${escapeHtml(s.name)}</strong> (+${s.scoreGap})`)
            .join('、')}。
        </div>
      </div>

      <div class="hero-card is-progress">
        <div class="hero-card-label">我最近的進步程度</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">${exam.doneTasksCount}</span>
          <span class="hero-card-unit">項進度過關 ／ 已批改 ${exam.gradedSubsCount} 份作答</span>
        </div>
        <div class="hero-win-list">
          ${
            recentWins.length
              ? recentWins
                  .map(
                    w => `<div class="hero-win-item">
                      <span class="win-dot">✓</span>
                      <span><strong>${escapeHtml(w.subjectName || w.subjectId)}</strong>：${escapeHtml(w.feedback)}</span>
                    </div>`
                  )
                  .join('')
              : `<div class="hero-card-detail">上傳講義或考卷作答後，這裡會累積你的每一次進步紀錄。</div>`
          }
        </div>
      </div>
    </section>
  `;

  const weeklyReportDrawerHtml =
    report && (report.summary || (report.findings && report.findings.length))
      ? `
      <section class="drawer-bar" aria-label="本週累積進步與弱點分析">
        <button type="button" class="drawer-trigger" id="btnToggleWeeklyReport" aria-expanded="${Boolean(state.weeklyReportOpen)}">
          <div class="drawer-trigger-left">
            <span class="drawer-badge has-note">本週累積分析</span>
            <span class="drawer-title-text">從已交作業看到的進步與待加強觀念</span>
            <span class="drawer-sub-text">${escapeHtml(report.weekLabel || '')}</span>
          </div>
          <span class="drawer-chevron">${state.weeklyReportOpen ? '收合分析 ▴' : '展開查看 ▾'}</span>
        </button>

        ${
          state.weeklyReportOpen
            ? `<div class="drawer-content" style="padding:18px 22px;">
                <div class="review-dual-grid">
                  <div style="display:flex;flex-direction:column;gap:12px;">
                    ${
                      report.summary
                        ? `<div class="review-box praise" style="flex:1;">
                            <div class="review-box-label">本週做得很穩的地方</div>
                            <div class="review-box-body">${formatInlineMd(report.summary)}</div>
                          </div>`
                        : ''
                    }
                    ${
                      report.nextFocus
                        ? `<div class="review-box next" style="flex:1;">
                            <div class="review-box-label">接下來一週優先順序</div>
                            <div class="review-box-body">${formatInlineMd(report.nextFocus)}</div>
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    Array.isArray(report.findings) && report.findings.length
                      ? `<div class="review-box fix">
                          <div class="review-box-label">從上傳作答抓出待補的觀念</div>
                          <div style="display:flex;flex-direction:column;gap:8px;">
                            ${report.findings.map(f => `<div class="review-box-body">• ${formatInlineMd(f)}</div>`).join('')}
                          </div>
                        </div>`
                      : ''
                  }
                </div>
              </div>`
            : ''
        }
      </section>
    `
      : '';

  // Left Column: 7-subject readiness list
  const subjectListHtml = exam.subjectCards
    .map(s => {
      const isSelected = s.id === currentSubj.id;
      const nextQuizDays = s.nextQuiz ? daysBetween(todayStr, s.nextQuiz.date) : null;
      const gapLabel = s.scoreGap > 0 ? `還差 +${s.scoreGap} 分` : '已達標';
      const weeklyNote =
        s.weeklyVsExam > 0
          ? `平時週考 ${s.weeklyAvg}（比二段高 ${s.weeklyVsExam} 分）`
          : `平時週考 ${s.weeklyAvg}`;

      return `
        <button type="button"
          class="subj-progress-row ${isSelected ? 'is-active' : ''}"
          style="--row-accent:${s.accent};"
          data-select-subject="${escapeHtml(s.id)}">
          <div class="subj-progress-top">
            <div class="subj-tag" style="font-size:16.5px;">
              <span class="subj-dot" style="--dot-color:${s.accent};"></span>
              <span>${escapeHtml(s.name)}</span>
              <span class="mono" style="font-size:12.5px;color:var(--ink-muted);font-weight:600;">×${s.weight}</span>
            </div>
            <div class="subj-progress-nums mono">
              <span style="color:var(--ink-muted);font-size:13.5px;">二段 ${s.prevScore} ➔ ${s.targetScore}</span>
              <span class="subj-pct-pill" style="color:${s.accent};">${s.pct}%</span>
            </div>
          </div>

          <div class="progress-track progress-sm" style="margin:8px 0;">
            <div class="progress-fill" style="width:${s.pct}%;background:${s.accent};"></div>
          </div>

          <div class="subj-progress-bottom">
            <span>${escapeHtml(gapLabel)} · ${escapeHtml(weeklyNote)}</span>
            ${
              s.nextQuiz
                ? `<span class="next-quiz-inline mono">${nextQuizDays <= 1 ? '明天考' : `${nextQuizDays} 天後`} ${escapeHtml(s.nextQuiz.scope.slice(0, 10))}</span>`
                : ''
            }
          </div>
        </button>
      `;
    })
    .join('');

  // Right Column: Selected Subject Detail (Units + Progress / Graded History)
  const currentSubs = allSubs.filter(item => item.subjectId === currentSubj.id);

  const unitsDetailHtml = currentSubj.units.length
    ? currentSubj.units
        .map(u => {
          const pct = unitPct(u);
          const remainingParts = [];
          if (!u.stages?.concept) remainingParts.push('觀念');
          if (!u.stages?.practice) remainingParts.push('實作練習');
          if (!u.stages?.explain) remainingParts.push('錯題複習');

          return `
            <div class="unit-row">
              <div class="unit-top">
                <div class="unit-heading">
                  <span class="code-badge mono">${escapeHtml(u.code)}</span>
                  <span class="unit-name">${escapeHtml(u.title)}</span>
                </div>
                <div class="row-actions">
                  <div class="stage-inline">
                    <span class="stage-tag ${u.stages?.concept ? 'done' : ''}">${u.stages?.concept ? '✓ ' : ''}觀念</span>
                    <span class="stage-tag ${u.stages?.practice ? 'done' : ''}">${u.stages?.practice ? '✓ ' : ''}實作</span>
                    <span class="stage-tag ${u.stages?.explain ? 'done' : ''}">${u.stages?.explain ? '✓ ' : ''}錯題</span>
                  </div>
                  <span class="mono" style="font-weight:800;min-width:42px;text-align:right;color:${currentSubj.accent};">${pct}%</span>
                </div>
              </div>

              <div class="unit-status-line">
                ${
                  pct === 100
                    ? `<span style="color:var(--primary-hover);font-weight:700;">已達段考水準</span> · ${escapeHtml(u.evidence)}`
                    : `<span>還缺：<strong>${escapeHtml(remainingParts.join('、'))}</strong></span> · ${escapeHtml(u.evidence)}`
                }
              </div>

              <div class="unit-notes-grid">
                <div class="unit-note-box">
                  <div class="note-box-label">這節重點</div>
                  <div>${escapeHtml(u.concepts)}</div>
                </div>
                <div class="unit-note-box trap">
                  <div class="note-box-label">常考陷阱</div>
                  <div>${escapeHtml(u.traps)}</div>
                </div>
              </div>
            </div>
          `;
        })
        .join('')
    : '<div class="panel-body" style="color:var(--ink-muted);">目前尚未建立此科單元明細。</div>';

  const historyDetailHtml = `
    ${
      currentSubs.length
        ? currentSubs
            .map(
              item => `
            <div class="review-item" style="--row-accent:${currentSubj.accent};">
              <div class="review-item-head">
                <div>
                  <div class="row-meta" style="margin-bottom:4px;">
                    <span class="reason-text mono">${escapeHtml((item.uploadedAt || item.date || '').replace('T', ' ').slice(0, 16))}</span>
                  </div>
                  <div class="row-title" style="margin-bottom:0;font-size:16.5px;">${escapeHtml(item.target)}</div>
                  ${item.note ? `<div class="row-desc" style="margin-top:4px;">備註：${escapeHtml(item.note)}</div>` : ''}
                </div>
              </div>
              ${renderDualReviewHtml(item.feedback, item.conceptCorrection)}
            </div>
          `
            )
            .join('')
        : '<div class="panel-body" style="color:var(--ink-muted);">這科目前還沒有上傳過作答照片。</div>'
    }
    ${
      currentSubj.logs.length
        ? `
          <div style="padding:12px 22px 6px;font-size:13.5px;font-weight:700;color:var(--ink-muted);background:var(--surface-subtle);border-top:1px solid var(--divider);border-bottom:1px solid var(--divider);">
            近期學校聯絡簿紀錄
          </div>
          ${currentSubj.logs
            .map(
              l => `
              <div class="action-row" style="--row-accent:${currentSubj.accent};padding:14px 22px;">
                <div>
                  <div class="row-meta" style="margin-bottom:2px;">
                    <span class="mono" style="font-weight:700;">${escapeHtml(l.date.slice(5).replace('-', '/'))} (${escapeHtml(l.weekday)})</span>
                    ${l.quiz ? `<span class="reason-urgent">小考：${escapeHtml(l.quiz)}</span>` : ''}
                  </div>
                  <div style="font-size:15.5px;font-weight:600;color:var(--ink);">${escapeHtml(l.content)}</div>
                </div>
                <div class="row-actions">
                  <button type="button" class="btn btn-subtle btn-sm"
                    data-upload-preset="${escapeHtml(currentSubj.id)}|exam|${escapeHtml(l.date)} ${escapeHtml(l.quiz || l.content)}">
                    ${ICONS.camera} 傳考卷
                  </button>
                </div>
              </div>
            `
            )
            .join('')}
        `
        : ''
    }
  `;

  return `
    <div class="module-stack">
      ${heroHtml}

      ${weeklyReportDrawerHtml}

      <div class="desktop-split-exam">
        <section class="panel" aria-label="七科段考進度總覽">
          <div class="panel-head">
            <div>
              <div class="panel-title">七科段考準備進度</div>
              <div class="panel-sub">點任一科看這科還差哪些單元、進步了多少。</div>
            </div>
          </div>
          <div>${subjectListHtml}</div>
        </section>

        <section class="panel" aria-label="${escapeHtml(currentSubj.name)}段考明細">
          <div class="panel-head" style="border-top:3px solid ${currentSubj.accent};">
            <div>
              <div class="panel-title">
                ${escapeHtml(currentSubj.name)}段考準備明細
                <span class="mono" style="font-size:14.5px;font-weight:700;color:${currentSubj.accent};margin-left:8px;">
                  目前 ${currentSubj.pct}%
                </span>
              </div>
              <div class="panel-sub" style="margin-top:3px;">
                二段 ${currentSubj.prevScore} ➔ 目標 ${currentSubj.targetScore}（還差 +${currentSubj.scoreGap} 分）｜ ${escapeHtml(currentSubj.currentWeakness)}
              </div>
            </div>
            <div class="row-actions">
              ${
                currentSubj.nextQuiz
                  ? `<button type="button" class="btn btn-subtle btn-sm" data-open-quiz="${escapeHtml(currentSubj.nextQuiz.id)}">
                      看下次週考 →
                    </button>`
                  : ''
              }
              <button type="button" class="btn btn-primary btn-sm"
                data-upload-preset="${escapeHtml(currentSubj.id)}|homework|">
                ${ICONS.camera} 傳作答
              </button>
            </div>
          </div>

          <div class="subtab-bar">
            <button type="button" class="filter-pill ${detailTab === 'units' ? 'active' : ''}" data-exam-detail-tab="units">
              單元進度與還差什麼 (${currentSubj.doneUnits}/${currentSubj.units.length} 完成)
            </button>
            <button type="button" class="filter-pill ${detailTab === 'history' ? 'active' : ''}" data-exam-detail-tab="history">
              已交作答與聯絡簿 (${currentSubs.length})
            </button>
          </div>

          <div>${detailTab === 'units' ? unitsDetailHtml : historyDetailHtml}</div>
        </section>
      </div>
    </div>
  `;
}
