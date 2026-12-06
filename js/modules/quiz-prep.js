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
} from '../utils.js?v=11.1';

function readinessTone(pct) {
  if (pct >= 75) return 'good';
  if (pct >= 35) return 'mid';
  return 'low';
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
    return `<section class="panel"><div class="panel-body" style="color:var(--ink-muted);">目前沒有待考的週考排程。</div></section>`;
  }

  const quizListHtml = displayList
    .map(ctx => {
      const q = ctx.quiz;
      const color = getSubjectColor(data, q.subjectId);
      const isActive = q.id === activeCtx.quiz.id;
      const leftLabel =
        ctx.daysLeft === 0 ? '今天考' : ctx.daysLeft === 1 ? '明天考' : `${ctx.daysLeft} 天後`;
      const isSoon = ctx.daysLeft <= 6;

      return `
        <button type="button"
          class="quiz-nav-card ${isActive ? 'is-active' : ''}"
          style="--row-accent:${color};"
          data-select-quiz="${escapeHtml(q.id)}">
          <div class="quiz-nav-top">
            <div class="quiz-nav-meta">
              <span class="mono" style="font-weight:700;color:var(--ink);">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)})</span>
              <span class="${isSoon ? 'reason-urgent' : 'reason-text'} mono">${escapeHtml(leftLabel)}</span>
            </div>
            ${ctx.hasTodayTask ? '<span class="today-tag">今天要寫</span>' : ''}
          </div>
          <div class="quiz-nav-title" style="font-size:16.5px;">
            <span class="subj-dot" style="--dot-color:${color};"></span>
            <span>${escapeHtml(q.subject)}・${escapeHtml(q.scope)}</span>
          </div>
          <div class="quiz-nav-meter">
            <div class="progress-track progress-sm" style="flex:1;">
              <div class="progress-fill tone-${readinessTone(ctx.readinessPct)}" style="width:${ctx.readinessPct}%;"></div>
            </div>
            <span class="mono quiz-nav-pct">${ctx.readinessPct}%</span>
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
        : `還有 ${activeCtx.daysLeft} 天`;
  const hotList = Array.isArray(q.hotQuestions) ? q.hotQuestions : [];
  const pastIssuesAll = [...activeCtx.pastIssues, ...activeCtx.extraSubIssues];

  return `
    <div class="desktop-split-quiz">
      <aside class="desktop-col-stack" aria-label="近期週考清單">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-title">近期週考</div>
            ${
              allContexts.length > visibleContexts.length || state.showAllQuizzes
                ? `<button type="button" class="btn btn-subtle btn-sm" id="btnToggleAllQuizzes">
                    ${state.showAllQuizzes ? '近兩週' : `全部 (${allContexts.length})`}
                  </button>`
                : ''
            }
          </div>
          <div>${quizListHtml}</div>
        </section>
      </aside>

      <div class="desktop-col-stack" aria-label="週考備戰詳情">
        <section class="panel">
          <div class="panel-head" style="border-top:4px solid ${color};">
            <div>
              <div class="row-meta" style="margin-bottom:6px;">
                <span class="subj-tag" style="font-size:16px;">
                  <span class="subj-dot" style="--dot-color:${color};"></span>
                  ${escapeHtml(q.subject)}週考
                </span>
                <span class="mono" style="font-weight:700;color:var(--ink);">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)})</span>
                <span class="${activeCtx.daysLeft <= 6 ? 'reason-urgent' : 'reason-text'} mono">${escapeHtml(leftLabel)}</span>
              </div>
              <div class="panel-title" style="font-size:22px;">${escapeHtml(q.scope)}</div>
            </div>
            <div class="quiz-readiness-badge tone-${readinessTone(activeCtx.readinessPct)} mono">
              準備度 ${activeCtx.readinessPct}%
            </div>
          </div>

          <div class="panel-body" style="display:flex;flex-direction:column;gap:18px;">
            <div class="progress-track">
              <div class="progress-fill tone-${readinessTone(activeCtx.readinessPct)}" style="width:${activeCtx.readinessPct}%;"></div>
            </div>

            <div class="quiz-ws-block is-hot" style="padding:18px 20px;">
              <div class="quiz-ws-block-title" style="font-size:16px;">本次週考重點提示 ＆ 可能抓題</div>
              <div style="font-size:16.5px;color:var(--ink-body);line-height:1.65;">${formatInlineMd(q.prep)}</div>
              ${
                hotList.length
                  ? `<ul class="hot-q-list" style="font-size:16px;gap:8px;margin-top:4px;">
                      ${hotList.map(h => `<li>${formatInlineMd(h)}</li>`).join('')}
                    </ul>`
                  : ''
              }
            </div>

            <div class="quiz-ws-dual" style="gap:16px;">
              <div class="quiz-ws-block" style="padding:18px 20px;">
                <div class="quiz-ws-block-title" style="font-size:16px;">已完成（${activeCtx.doneTasks.length} / ${activeCtx.tasks.length}）</div>
                ${
                  activeCtx.units.length
                    ? activeCtx.units
                        .map(
                          u => `
                        <div class="quiz-mini-unit" style="font-size:14.5px;padding:9px 12px;">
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
                        <div class="quiz-mini-done" style="font-size:15.5px;padding:10px 14px;">
                          <div><span class="win-dot">✓</span> <span class="mono" style="font-size:14px;color:var(--ink-muted);">${escapeHtml(t.date.slice(5).replace('-', '/'))}</span> <strong>${escapeHtml(t.title)}</strong></div>
                          ${t.feedback ? `<div style="font-size:15px;color:var(--ink-body);margin-top:4px;">${escapeHtml(t.feedback)}</div>` : ''}
                        </div>
                      `
                        )
                        .join('')
                    : `<div style="font-size:16px;color:var(--ink-muted);">目前尚未有已驗收項目。</div>`
                }
              </div>

              <div class="quiz-ws-block" style="padding:18px 20px;">
                <div class="quiz-ws-block-title" style="font-size:16px;">還缺這些沒寫（剩 ${activeCtx.missingTasks.length} 項）</div>
                ${
                  activeCtx.missingTasks.length
                    ? activeCtx.missingTasks
                        .map(t => {
                          const isToday = t.effectiveDate === todayStr;
                          return `
                            <div class="quiz-mini-missing" style="padding:11px 14px;">
                              <div style="min-width:0;flex:1;">
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                                  ${isToday ? '<span class="today-tag">今天要寫</span>' : `<span class="mono" style="font-size:14px;color:var(--ink-muted);font-weight:700;">${escapeHtml((t.effectiveDate || t.date).slice(5).replace('-', '/'))} (${escapeHtml(t.effectiveWeekday || t.weekday)})</span>`}
                                  <strong style="font-size:16px;color:var(--ink);">${escapeHtml(t.title)}</strong>
                                </div>
                                <div style="font-size:15.5px;color:var(--ink-body);line-height:1.55;">${formatInlineMd(t.pages)}</div>
                              </div>
                              <div class="row-actions" style="gap:6px;">
                                ${
                                  t.examDocUrl
                                    ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer}</a>`
                                    : ''
                                }
                                <button type="button" class="btn ${isToday ? 'btn-primary' : 'btn-subtle'} btn-sm"
                                  data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                                  ${ICONS.camera}
                                </button>
                              </div>
                            </div>
                          `;
                        })
                        .join('')
                    : `<div style="font-size:16px;color:var(--primary-hover);font-weight:700;">排定進度都完成了！</div>`
                }
              </div>
            </div>

            ${
              pastIssuesAll.length || activeCtx.weaknesses.length
                ? `
                  <div class="quiz-ws-block is-fix" style="padding:18px 20px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                      <div class="quiz-ws-block-title" style="font-size:16px;">這科考前留意弱點</div>
                      <a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(q.subjectId)}" target="_blank" rel="noopener">
                        ${ICONS.printer} 列印本科弱點整理
                      </a>
                    </div>
                    ${pastIssuesAll
                      .map(item => {
                        const itemTitle = item.title || item.target || '先前作業';
                        const itemDate = (item.date || item.uploadedAt || '').slice(5, 10).replace('-', '/');
                        return `
                          <div class="quiz-past-issue-card" style="padding:13px 15px;">
                            <div style="font-size:15.5px;font-weight:700;color:var(--ink);margin-bottom:5px;">
                              ${escapeHtml(itemDate)} ${escapeHtml(itemTitle)}
                            </div>
                            <div style="font-size:15.5px;color:var(--ink-body);line-height:1.6;white-space:pre-line;">${formatInlineMd(item.conceptCorrection)}</div>
                          </div>
                        `;
                      })
                      .join('')}
                    ${activeCtx.weaknesses
                      .map(
                        w => `
                        <div class="quiz-past-weak-item" style="padding:12px 15px;">
                          <div style="min-width:0;flex:1;">
                            <div style="font-size:16px;font-weight:700;color:var(--ink);margin-bottom:4px;">${escapeHtml(w.unit)}</div>
                            <div style="font-size:15.5px;color:var(--ink-body);line-height:1.6;">${formatInlineMd(w.tip)}</div>
                          </div>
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
      </div>
    </div>
  `;
}
