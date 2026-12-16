import {
  ICONS,
  escapeHtml,
  formatInlineMd,
  getTodayStr,
  getLocalUploads,
  getSubjectColor,
  computeRollingTasks,
  buildQuizContext,
  unitPct
} from '../utils.js?v=12.24';

function ringStrokeColor(pct) {
  if (pct >= 75) return '#3B6B44';
  if (pct >= 35) return '#1E5B88';
  return '#B8432E';
}

function renderProgressRing(pct, size = 50, strokeWidth = 5) {
  const safePct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - safePct / 100);
  const stroke = ringStrokeColor(safePct);
  const fontSize = size >= 60 ? 15 : 12;

  return `
    <svg class="quiz-ring-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="準備度 ${safePct}%">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E5E1D8" stroke-width="${strokeWidth}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
        stroke-linecap="round" transform="rotate(-90 ${size / 2} ${size / 2})" />
      <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle"
        font-family="JetBrains Mono, monospace" font-size="${fontSize}" font-weight="800" fill="#1F2421">${safePct}%</text>
    </svg>
  `;
}

export function renderQuizPrepModule(data, state) {
  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);

  const allUpcomingQuizzes = (data.weeklyQuizzes || []).filter(q => q.date >= todayStr);
  const allContexts = allUpcomingQuizzes.map(q => buildQuizContext(data, q, rolling, localUploads));

  const visibleContexts = state.showAllQuizzes
    ? allContexts
    : allContexts.filter(c => c.daysLeft <= 13);
  const displayList = visibleContexts.length ? visibleContexts : allContexts;

  const defaultCtx =
    displayList.find(c => c.hasTodayTask && !c.isCompositionOnly) ||
    displayList.find(c => c.hasTodayTask) ||
    displayList[0] ||
    null;

  const activeCtx =
    allContexts.find(c => c.quiz.id === state.selectedQuizId) || defaultCtx;

  if (!activeCtx) {
    return `<section class="techo-card"><div class="panel-body" style="color:var(--ink-muted);">目前沒有待考的週考排程。</div></section>`;
  }

  // Top horizontal strip of circular progress ring cards
  const ringCardsHtml = displayList
    .map(ctx => {
      const q = ctx.quiz;
      const isActive = q.id === activeCtx.quiz.id;
      const leftLabel =
        ctx.daysLeft === 0 ? '今天考' : ctx.daysLeft === 1 ? '明天考' : `倒數 ${ctx.daysLeft} 天`;
      const isUrgent = ctx.daysLeft <= 5 && ctx.readinessPct < 75;
      const statusText = ctx.readinessPct >= 95 ? '已備妥' : isUrgent ? `${leftLabel} · 最急` : leftLabel;

      return `
        <button type="button"
          class="quiz-ring-card ${isActive ? 'is-active' : ''} ${isUrgent ? 'is-urgent' : ''}"
          data-select-quiz="${escapeHtml(q.id)}">
          <div class="quiz-ring-card-top">
            <div class="quiz-ring-card-info">
              <div class="quiz-ring-date mono">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)}) ${escapeHtml(q.subject)}</div>
              <div class="quiz-ring-scope">${escapeHtml(q.scope)}</div>
            </div>
            ${renderProgressRing(ctx.readinessPct, 52, 5)}
          </div>
          <div class="quiz-ring-foot">
            <span class="quiz-ring-pill ${ctx.readinessPct >= 95 ? 'is-done' : isUrgent ? 'is-urgent' : ''}">${escapeHtml(statusText)}</span>
            ${ctx.hasTodayTask ? '<span class="quiz-ring-today">今天要寫</span>' : ''}
          </div>
        </button>
      `;
    })
    .join('');

  const q = activeCtx.quiz;
  const color = getSubjectColor(data, q.subjectId);
  const leftLabel =
    activeCtx.daysLeft === 0
      ? '今天考'
      : activeCtx.daysLeft === 1
        ? '明天考'
        : `倒數 ${activeCtx.daysLeft} 天`;
  const hotList = Array.isArray(q.hotQuestions) ? q.hotQuestions : [];
  const pastIssuesAll = [...activeCtx.pastIssues, ...activeCtx.extraSubIssues];
  const subjObj = (data.subjects || []).find(s => s.id === q.subjectId);
  const scoreTargetTag =
    subjObj && subjObj.exam2 && subjObj.target
      ? `二段 ${subjObj.exam2} ➔ 目標 ${subjObj.target}`
      : '';
  const svgBust = encodeURIComponent(data.meta?.updatedAt || data.meta?.lastUpdated || '12.3');
  const activeDiagrams = (data.weaknesses || []).filter(
    w => w.subjectId === q.subjectId && w.status !== 'resolved' && w.diagram
  );
  if (q.diagram && !activeDiagrams.some(w => w.diagram === q.diagram)) {
    activeDiagrams.unshift({ unit: `${q.subject}・${q.scope} 觀念圖解`, diagram: q.diagram });
  }

  return `
    <div class="module-stack">
      <section class="techo-card" aria-label="近期週考總覽">
        <div class="techo-card-head">
          <div class="techo-card-title">近期週考總覽</div>
          ${
            allContexts.length > visibleContexts.length || state.showAllQuizzes
              ? `<button type="button" class="btn btn-subtle btn-sm" id="btnToggleAllQuizzes">
                  ${state.showAllQuizzes ? '只看近兩週' : `顯示全部 (${allContexts.length} 場)`}
                </button>`
              : ''
          }
        </div>
        <div class="quiz-ring-strip">${ringCardsHtml}</div>
      </section>

      <section class="techo-card quiz-detail-banner" aria-label="選定週考摘要">
        <div class="quiz-detail-banner-left">
          ${renderProgressRing(activeCtx.readinessPct, 66, 6)}
          <div>
            <div class="quiz-detail-heading">
              ${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)}) ${escapeHtml(q.subject)}週考 — ${escapeHtml(q.scope)}
            </div>
            <div class="quiz-detail-pills">
              <span class="quiz-ring-pill ${activeCtx.daysLeft <= 5 ? 'is-urgent' : ''} mono">${escapeHtml(leftLabel)}</span>
              ${scoreTargetTag ? `<span class="quiz-ring-pill is-sky mono">${escapeHtml(scoreTargetTag)}</span>` : ''}
              <span class="quiz-ring-pill mono">進度 ${activeCtx.doneTasks.length} / ${activeCtx.tasks.length} 項完成</span>
            </div>
          </div>
        </div>
        <a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(q.subjectId)}" target="_blank" rel="noopener">
          ${ICONS.printer} 列印${escapeHtml(q.subject)}圖解卡
        </a>
      </section>

      <section class="techo-card" aria-label="本次週考重點提示與考前抓題">
        <div class="techo-card-head">
          <div class="techo-card-title">本次週考重點提示 ＆ 考前抓題</div>
        </div>
        <div class="quiz-full-body">
          <div class="quiz-prep-lead">${formatInlineMd(q.prep)}</div>
          ${
            hotList.length
              ? `
                <div class="quiz-hot-grid">
                  ${hotList
                    .map(
                      (h, idx) => `
                      <div class="quiz-hot-card">
                        <div class="quiz-hot-num mono">${idx + 1}</div>
                        <div class="quiz-hot-text">${formatInlineMd(h)}</div>
                      </div>
                    `
                    )
                    .join('')}
                </div>
              `
              : ''
          }
          ${
            activeDiagrams.length
              ? `
                <div class="inline-svg-grid">
                  ${activeDiagrams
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
              `
              : ''
          }
        </div>
      </section>

      <section class="techo-card" aria-label="對應課表進度">
        <div class="techo-card-head">
          <div class="techo-card-title">對應課表進度</div>
        </div>
        <div class="quiz-full-dual">
          <div class="quiz-col-box">
            <div class="quiz-col-title">還缺這些沒寫（剩 ${activeCtx.missingTasks.length} 項）</div>
            ${
              activeCtx.missingTasks.length
                ? activeCtx.missingTasks
                    .map(t => {
                      const isToday = t.effectiveDate === todayStr;
                      return `
                        <div class="quiz-task-item">
                          <div style="min-width:0;flex:1;">
                            <div class="quiz-task-item-head">
                              ${isToday ? '<span class="today-tag">今天要寫</span>' : `<span class="mono quiz-task-date">${escapeHtml((t.effectiveDate || t.date).slice(5).replace('-', '/'))} (${escapeHtml(t.effectiveWeekday || t.weekday)})</span>`}
                              <strong>${escapeHtml(t.title)}</strong>
                            </div>
                            <div class="quiz-task-item-pages">${formatInlineMd(t.pages)}</div>
                          </div>
                          <div class="row-actions" style="gap:6px;">
                            ${
                              t.examDocUrl
                                ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer}</a>`
                                : ''
                            }
                            <button type="button" class="btn btn-subtle btn-sm"
                              data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                              ${ICONS.camera} 上傳作答
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
                : `<div class="quiz-empty-ok">排定進度都完成了！</div>`
            }
          </div>

          <div class="quiz-col-box">
            <div class="quiz-col-title">已完成（${activeCtx.doneTasks.length} / ${activeCtx.tasks.length}）</div>
            ${
              activeCtx.units.length
                ? activeCtx.units
                    .map(
                      u => `
                    <div class="quiz-mini-unit" style="font-size:15px;padding:10px 13px;">
                      <span class="code-badge mono">${escapeHtml(u.code)}</span>
                      <div class="stage-inline">
                        <span class="stage-tag ${u.stages?.concept ? 'done' : ''}">${u.stages?.concept ? '✓ ' : ''}觀念</span>
                        <span class="stage-tag ${u.stages?.practice ? 'done' : ''}">${u.stages?.practice ? '✓ ' : ''}實作</span>
                        <span class="stage-tag ${u.stages?.explain ? 'done' : ''}">${u.stages?.explain ? '✓ ' : ''}錯題</span>
                      </div>
                      <span class="mono" style="font-weight:800;color:${color};margin-left:auto;">${unitPct(u)}%</span>
                    </div>
                  `
                    )
                    .join('')
                : ''
            }
            ${
              activeCtx.doneTasks.length
                ? activeCtx.doneTasks
                    .map(
                      t => `
                    <div class="quiz-done-item">
                      <div><span class="win-dot">✓</span> <span class="mono quiz-task-date">${escapeHtml(t.date.slice(5).replace('-', '/'))}</span> <strong>${escapeHtml(t.title)}</strong></div>
                      ${t.feedback ? `<div class="quiz-done-fb">${escapeHtml(t.feedback)}</div>` : ''}
                    </div>
                  `
                    )
                    .join('')
                : `<div style="font-size:16px;color:var(--ink-muted);">目前尚未有已驗收項目。</div>`
            }
          </div>
        </div>
      </section>

      ${
        pastIssuesAll.length || activeCtx.weaknesses.length
          ? `
            <section class="techo-card" aria-label="這科考前留意弱點">
              <div class="techo-card-head">
                <div class="techo-card-title">這科考前留意弱點</div>
                <a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(q.subjectId)}" target="_blank" rel="noopener">
                  ${ICONS.printer} 列印${escapeHtml(q.subject)}圖解卡
                </a>
              </div>
              <div class="quiz-full-body">
                ${pastIssuesAll
                  .map(item => {
                    const itemTitle = item.title || item.target || '先前作業';
                    const itemDate = (item.date || item.uploadedAt || '').slice(5, 10).replace('-', '/');
                    return `
                      <div class="techo-note-box is-coral">
                        <div style="font-size:16px;font-weight:800;margin-bottom:4px;">${escapeHtml(itemDate)} ${escapeHtml(itemTitle)}</div>
                        <div style="font-size:15.5px;line-height:1.65;white-space:pre-line;">${formatInlineMd(item.conceptCorrection)}</div>
                      </div>
                    `;
                  })
                  .join('')}
                ${activeCtx.weaknesses
                  .map(
                    w => `
                    <div class="techo-note-box is-butter">
                      <div style="font-size:16.5px;font-weight:800;margin-bottom:4px;">${escapeHtml(w.unit)}</div>
                      <div style="font-size:16px;line-height:1.65;">${formatInlineMd(w.tip)}</div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </section>
          `
          : ''
      }
    </div>
  `;
}
