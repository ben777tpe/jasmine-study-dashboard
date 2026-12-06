import {
  ICONS,
  escapeHtml,
  formatInlineMd,
  getTodayStr,
  getLocalUploads,
  getSubjectColor,
  computeRollingTasks,
  buildQuizContext,
  unitPct,
  renderDualReviewHtml
} from '../utils.js?v=9.0';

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

  // Default to the first upcoming quiz that has a task today, or simply the very next quiz
  const defaultCtx =
    displayList.find(c => c.hasTodayTask && !c.isCompositionOnly) ||
    displayList.find(c => c.hasTodayTask) ||
    displayList[0] ||
    null;

  const activeCtx =
    allContexts.find(c => c.quiz.id === state.selectedQuizId) || defaultCtx;

  if (!activeCtx) {
    return `
      <section class="panel">
        <div class="panel-body" style="color:var(--ink-muted);">目前沒有待考的週考排程。</div>
      </section>
    `;
  }

  // Left Column: Quiz Selector Cards
  const quizListHtml = displayList
    .map(ctx => {
      const q = ctx.quiz;
      const color = getSubjectColor(data, q.subjectId);
      const isActive = q.id === activeCtx.quiz.id;
      const leftLabel =
        ctx.daysLeft === 0 ? '今天考' : ctx.daysLeft === 1 ? '明天考' : `${ctx.daysLeft} 天後`;
      const isSoon = ctx.daysLeft <= 6;
      const issueCount = ctx.totalPastIssues + ctx.weaknesses.length;

      const summaryParts = [];
      if (ctx.missingTasks.length) summaryParts.push(`缺 ${ctx.missingTasks.length} 項`);
      else if (ctx.tasks.length) summaryParts.push('排程已完成');
      if (issueCount) summaryParts.push(`${issueCount} 個待補弱點`);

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

          <div class="quiz-nav-title">
            <span class="subj-dot" style="--dot-color:${color};"></span>
            <span>${escapeHtml(q.subject)}・${escapeHtml(q.scope)}</span>
          </div>

          <div class="quiz-nav-meter">
            <div class="progress-track progress-sm" style="flex:1;">
              <div class="progress-fill tone-${readinessTone(ctx.readinessPct)}" style="width:${ctx.readinessPct}%;"></div>
            </div>
            <span class="mono quiz-nav-pct">${ctx.readinessPct}%</span>
          </div>

          <div class="quiz-nav-foot">
            ${escapeHtml(summaryParts.join(' · ') || '考前複習即可')}
          </div>
        </button>
      `;
    })
    .join('');

  // Right Column: Selected Quiz 4-Question Student War Room
  const q = activeCtx.quiz;
  const color = getSubjectColor(data, q.subjectId);
  const leftLabel =
    activeCtx.daysLeft === 0
      ? '今天考'
      : activeCtx.daysLeft === 1
        ? '明天考'
        : `還有 ${activeCtx.daysLeft} 天`;

  // Section 1: Scope & Key Traps
  const unitTrapsHtml = activeCtx.units.length
    ? `
      <div class="quiz-scope-units">
        ${activeCtx.units
          .map(
            u => `
            <div class="quiz-unit-chip">
              <div class="quiz-unit-chip-head">
                <span class="code-badge mono">${escapeHtml(u.code)}</span>
                <span style="font-weight:700;color:var(--ink);">${escapeHtml(u.title)}</span>
              </div>
              <div class="quiz-unit-chip-trap"><strong>常考陷阱：</strong>${escapeHtml(u.traps)}</div>
            </div>
          `
          )
          .join('')}
      </div>
    `
    : '';

  // Section 2: Readiness & Completed Work
  const unitProgressPillsHtml = activeCtx.units.length
    ? activeCtx.units
        .map(u => {
          const pct = unitPct(u);
          return `
            <div class="quiz-readiness-unit">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="code-badge mono">${escapeHtml(u.code)}</span>
                <span style="font-weight:700;">${escapeHtml(u.title.split('（')[0])}</span>
              </div>
              <div class="stage-inline">
                <span class="stage-tag ${u.stages?.concept ? 'done' : ''}">${u.stages?.concept ? '✓ ' : ''}觀念</span>
                <span class="stage-tag ${u.stages?.practice ? 'done' : ''}">${u.stages?.practice ? '✓ ' : ''}實作</span>
                <span class="stage-tag ${u.stages?.explain ? 'done' : ''}">${u.stages?.explain ? '✓ ' : ''}錯題</span>
                <span class="mono" style="font-weight:800;color:${color};margin-left:4px;">${pct}%</span>
              </div>
            </div>
          `;
        })
        .join('')
    : '';

  const doneTasksHtml = activeCtx.doneTasks.length
    ? `
      <div class="quiz-done-list">
        ${activeCtx.doneTasks
          .map(
            t => `
            <div class="quiz-done-item">
              <div class="quiz-done-head">
                <span class="win-dot">✓</span>
                <span class="mono" style="font-size:13px;color:var(--ink-muted);">${escapeHtml(t.date.slice(5).replace('-', '/'))}</span>
                <strong>${escapeHtml(t.title)}</strong>
              </div>
              ${t.feedback ? `<div class="quiz-done-fb">${escapeHtml(t.feedback)}</div>` : ''}
            </div>
          `
          )
          .join('')}
      </div>
    `
    : `<div class="quiz-empty-hint">這場週考目前還沒有已驗收的練習紀錄，從下方「還缺什麼」開始動手。</div>`;

  // Section 3: What's Still Missing
  const missingTasksHtml = activeCtx.missingTasks.length
    ? activeCtx.missingTasks
        .map(t => {
          const isToday = t.effectiveDate === todayStr;
          const tColor = getSubjectColor(data, t.subjectId);
          return `
            <div class="review-item ${isToday ? 'is-today-highlight' : ''}" style="--row-accent:${tColor};">
              <div class="review-item-head" style="align-items:center;">
                <div style="min-width:0;flex:1;">
                  <div class="row-meta">
                    ${isToday ? '<span class="today-tag">今天要寫</span>' : `<span class="mono reason-text">預排 ${escapeHtml((t.effectiveDate || t.date).slice(5).replace('-', '/'))} (${escapeHtml(t.effectiveWeekday || t.weekday)})</span>`}
                    ${t.unitCode ? `<span class="code-badge mono">${escapeHtml(t.unitCode)}</span>` : ''}
                  </div>
                  <div class="row-title" style="font-size:16.5px;">${escapeHtml(t.title)}</div>
                  <div class="row-desc" style="font-size:15px;">${formatInlineMd(t.pages)}</div>
                </div>
                <div class="row-actions">
                  ${
                    t.examDocUrl
                      ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer} 列印考卷</a>`
                      : ''
                  }
                  <button type="button" class="btn ${isToday ? 'btn-primary' : 'btn-subtle'} btn-sm"
                    data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                    ${ICONS.camera} 傳照片驗收
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join('')
    : `<div class="panel-body" style="color:var(--primary-hover);font-weight:600;">這場週考排定的講義與練習進度都做完了！考前把下面「之前習題沒準備好」再看一遍就穩了。</div>`;

  // Section 4: Past Exercises Not Ready Yet (Graded errors/omissions + Red-pen weaknesses)
  const pastExerciseItemsHtml = [...activeCtx.pastIssues, ...activeCtx.extraSubIssues]
    .map(item => {
      const itemTitle = item.title || item.target || '先前作業';
      const itemDate = (item.date || item.uploadedAt || '').slice(5, 10).replace('-', '/');
      const itemId = item.id || '';
      return `
        <div class="review-item" style="--row-accent:${color};">
          <div class="review-item-head" style="align-items:center;">
            <div class="row-meta" style="margin-bottom:0;">
              <span class="drawer-badge has-note">先前作業待補訂正</span>
              <span class="mono" style="font-weight:700;color:var(--ink);">${escapeHtml(itemDate)}</span>
              <span style="font-weight:700;color:var(--ink);">${escapeHtml(itemTitle)}</span>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-subtle btn-sm"
                data-upload-preset="${escapeHtml(q.subjectId)}|correction|${escapeHtml(itemId)} 紅筆觀念訂正補拍">
                ${ICONS.camera} 拍訂正
              </button>
            </div>
          </div>
          ${renderDualReviewHtml(item.feedback, item.conceptCorrection)}
        </div>
      `;
    })
    .join('');

  const weaknessItemsHtml = activeCtx.weaknesses
    .map(
      w => `
        <div class="quiz-weak-row" style="--row-accent:${color};">
          <div style="min-width:0;flex:1;">
            <div class="row-meta" style="margin-bottom:4px;">
              <span class="code-badge mono">${escapeHtml(w.id)}</span>
              <span class="reason-text">來源：${escapeHtml(w.evidence)}</span>
            </div>
            <div style="font-size:16px;font-weight:700;color:var(--ink);margin-bottom:5px;">${escapeHtml(w.unit)}</div>
            <div style="font-size:14.8px;color:var(--ink-body);line-height:1.6;"><strong>下次這樣改：</strong>${formatInlineMd(w.tip)}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-subtle btn-sm"
              data-upload-preset="${escapeHtml(w.subjectId)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">
              ${ICONS.camera} 傳訂正
            </button>
          </div>
        </div>
      `
    )
    .join('');

  const hasAnyPastGap = Boolean(pastExerciseItemsHtml || weaknessItemsHtml);

  return `
    <div class="desktop-split-quiz">
      <aside class="desktop-col-stack" aria-label="近期週考清單">
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">近期週考清單</div>
              <div class="panel-sub">點一場週考，看範圍、還缺什麼與舊錯題。</div>
            </div>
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

      <div class="desktop-col-stack" aria-label="選定週考備戰工作區">
        <!-- 1. 這次週考的範圍是什麼？ -->
        <section class="panel">
          <div class="panel-head" style="border-top:3.5px solid ${color};">
            <div>
              <div class="row-meta" style="margin-bottom:6px;">
                <span class="subj-tag" style="font-size:15.5px;">
                  <span class="subj-dot" style="--dot-color:${color};"></span>
                  ${escapeHtml(q.subject)}週考
                </span>
                <span class="mono" style="font-weight:700;color:var(--ink);">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)})</span>
                <span class="${activeCtx.daysLeft <= 6 ? 'reason-urgent' : 'reason-text'} mono">${escapeHtml(leftLabel)} · 第${escapeHtml(q.week)}週</span>
              </div>
              <div class="panel-title" style="font-size:21px;">範圍：${escapeHtml(q.scope)}</div>
            </div>
            <div class="quiz-readiness-badge tone-${readinessTone(activeCtx.readinessPct)} mono">
              準備度 ${activeCtx.readinessPct}%
            </div>
          </div>

          <div class="panel-body">
            <div class="quiz-prep-callout">
              <div class="quiz-prep-callout-label">考前抓重點</div>
              <div style="font-size:15.5px;color:var(--ink-body);line-height:1.62;">${formatInlineMd(q.prep)}</div>
            </div>
            ${unitTrapsHtml}
          </div>
        </section>

        <!-- 2. 我現在準備得如何？ -->
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">我現在準備得如何？</div>
              <div class="panel-sub">已做完 ${activeCtx.doneTasks.length} / ${activeCtx.tasks.length} 項排定練習${activeCtx.units.length ? `，對應 ${activeCtx.units.length} 個課本單元` : ''}。</div>
            </div>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="progress-track" style="flex:1;">
                <div class="progress-fill tone-${readinessTone(activeCtx.readinessPct)}" style="width:${activeCtx.readinessPct}%;"></div>
              </div>
              <span class="mono" style="font-size:16px;font-weight:800;color:var(--ink);">${activeCtx.readinessPct}%</span>
            </div>
            ${unitProgressPillsHtml}
            ${doneTasksHtml}
          </div>
        </section>

        <!-- 3. 還有什麼缺的沒做？ -->
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">還有什麼缺的沒做？（剩 ${activeCtx.missingTasks.length} 項）</div>
              <div class="panel-sub">照日期寫完指定頁碼或練習卷，寫完直接拍上來就能把準備度往上推。</div>
            </div>
          </div>
          <div>${missingTasksHtml}</div>
        </section>

        <!-- 4. 之前寫的習題有哪些沒準備好？ -->
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">之前寫的習題有哪些沒準備好？</div>
              <div class="panel-sub">把這科先前作業抓出的錯題漏題，以及過去考卷的紅筆弱點集中在這裡，考前逐一清掉。</div>
            </div>
          </div>
          <div>
            ${
              hasAnyPastGap
                ? `${pastExerciseItemsHtml}${weaknessItemsHtml}`
                : `<div class="panel-body" style="color:var(--primary-hover);font-weight:600;">這場週考目前沒有未清的舊習題錯題，維持現在的手感就好。</div>`
            }
          </div>
        </section>
      </div>
    </div>
  `;
}
