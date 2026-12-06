import {
  ICONS,
  escapeHtml,
  formatInlineMd,
  parseDateLocal,
  getTodayStr,
  getWeekdayLabel,
  getLocalUploads,
  allSubmissionsMerged,
  getSubjectColor,
  statusBadgeHtml,
  computeRollingTasks,
  taskEffectiveStatus,
  buildSevenDayTrack,
  daysBetween,
  hasErrorToFix,
  renderDualReviewHtml,
  buildQuizContext,
  unitPct
} from '../utils.js?v=10.0';

function readinessTone(pct) {
  if (pct >= 75) return 'good';
  if (pct >= 35) return 'mid';
  return 'low';
}

export function renderScheduleModule(data, state) {
  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const trackDays = buildSevenDayTrack(data, rolling, localUploads);

  const remoteSubs = data.submissions || [];
  const allToday = rolling
    .filter(t => t.effectiveDate === todayStr)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const futureTasks = rolling.filter(
    t => t.effectiveDate > todayStr && taskEffectiveStatus(t, localUploads, remoteSubs) !== 'verified'
  );

  const allQuizzes = (data.weeklyQuizzes || []).filter(q => q.date >= todayStr);
  const nearQuizzes = state.showAllQuizzes
    ? allQuizzes
    : allQuizzes.filter(q => daysBetween(todayStr, q.date) <= 13);

  const doneTodayCount = allToday.filter(
    t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified'
  ).length;

  const selectedDate = state.selectedTrackDate || todayStr;
  const pastDayTasks =
    selectedDate < todayStr
      ? rolling.filter(t => t.effectiveDate === selectedDate || t.date === selectedDate)
      : [];
  const pastDayLogs =
    selectedDate < todayStr ? (data.dailyLogs || []).filter(l => l.date === selectedDate) : [];

  const allMergedSubs = allSubmissionsMerged(data);
  const todayTaskIds = allToday.map(t => t.id);
  const extraTodayUploads = allMergedSubs.filter(u => {
    if (u.date !== todayStr) return false;
    if (u.isCustomExtra) return true;
    const tgt = String(u.target || '');
    return !todayTaskIds.some(tid => tid && tgt.includes(tid));
  });

  // 前次（近 2 天內）已批改作業：預設收合成一條乾淨抽屜，點開呈左右並排雙框
  const prevReviewedTasks = (data.dailyTasks || []).filter(t => {
    if (!t.feedback && !t.conceptCorrection) return false;
    const diff = daysBetween(t.date, todayStr);
    return diff >= 1 && diff <= 2;
  });
  const fixCount = prevReviewedTasks.filter(t => hasErrorToFix(t.conceptCorrection)).length;

  const stripHtml = trackDays
    .map(
      d => `
      <button type="button"
        class="day-cell ${d.isToday ? 'is-today' : ''} ${d.allDone ? 'all-done' : ''} ${selectedDate === d.date ? 'is-selected' : ''}"
        data-select-day="${escapeHtml(d.date)}">
        <div class="day-top">
          <span class="mono">${escapeHtml(d.shortDate)} (${escapeHtml(d.weekday)})</span>
          ${d.isToday ? '<span>今天</span>' : ''}
        </div>
        <div class="day-state mono">${escapeHtml(d.stateText)}</div>
        ${
          d.quizTag
            ? `<div style="margin-top:4px;font-size:12px;font-weight:700;color:var(--alert);line-height:1.3;">${escapeHtml(d.quizTag)}</div>`
            : ''
        }
      </button>
    `
    )
    .join('');

  const prevReviewDrawerHtml = prevReviewedTasks.length
    ? `
      <section class="drawer-bar" aria-label="前次作業批改講評抽屜">
        <button type="button" class="drawer-trigger" id="btnTogglePrevReview" aria-expanded="${Boolean(state.prevReviewOpen)}">
          <div class="drawer-trigger-left">
            <span class="drawer-badge ${fixCount ? 'has-note' : ''}">
              ${fixCount ? `${fixCount} 科有觀念待訂正` : '全數批改完成'}
            </span>
            <span class="drawer-title-text">前次作業老師講評（共 ${prevReviewedTasks.length} 科）</span>
            <span class="drawer-sub-text">
              ${prevReviewedTasks.map(t => t.subject).join('・')}
            </span>
          </div>
          <span class="drawer-chevron">${state.prevReviewOpen ? '收合講評 ▴' : '展開查看 ▾'}</span>
        </button>

        ${
          state.prevReviewOpen
            ? `<div class="drawer-content">
                ${prevReviewedTasks
                  .map(t => {
                    const color = getSubjectColor(data, t.subjectId);
                    const needsFix = hasErrorToFix(t.conceptCorrection);
                    return `
                      <div class="review-item" style="--row-accent:${color};">
                        <div class="review-item-head" style="align-items:center;">
                          <div class="row-meta" style="margin-bottom:0;">
                            <span class="subj-tag">
                              <span class="subj-dot" style="--dot-color:${color};"></span>
                              ${escapeHtml(t.subject)} · ${escapeHtml(t.date.slice(5).replace('-', '/'))} 作業
                            </span>
                            <span class="reason-text">${escapeHtml(t.title)}</span>
                          </div>
                          ${
                            needsFix
                              ? `<div class="row-actions">
                                  <button type="button" class="btn btn-subtle btn-sm"
                                    data-upload-preset="${escapeHtml(t.subjectId)}|correction|${escapeHtml(t.id)} 紅筆觀念訂正補拍">
                                    ${ICONS.camera} 拍訂正
                                  </button>
                                </div>`
                              : ''
                          }
                        </div>
                        ${renderDualReviewHtml(t.feedback, t.conceptCorrection)}
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : ''
        }
      </section>
    `
    : '';

  const todayRowsHtml = allToday.length
    ? allToday
        .map(t => {
          const effStatus = taskEffectiveStatus(t, localUploads, remoteSubs);
          const isOk = effStatus === 'verified';
          const color = getSubjectColor(data, t.subjectId);
          const reasonText = t.scheduleNote || t.reason || '';
          const hasReview = Boolean(t.feedback || t.conceptCorrection);

          return `
          <div class="review-item ${isOk ? 'is-done' : ''}" style="--row-accent:${color};">
            <div class="review-item-head" style="align-items:center;">
              <div style="min-width:0;flex:1;">
                <div class="row-meta">
                  <span class="subj-tag">
                    <span class="subj-dot" style="--dot-color:${color};"></span>
                    ${escapeHtml(t.subject)}${t.unitCode ? ` · ${escapeHtml(t.unitCode)}` : ''}
                  </span>
                  ${
                    t.quizUrgent && !isOk
                      ? `<span class="reason-urgent">${escapeHtml(reasonText)}</span>`
                      : reasonText
                        ? `<span class="reason-text">${escapeHtml(reasonText)}</span>`
                        : ''
                  }
                </div>
                <div class="row-title">${escapeHtml(t.title)}</div>
                <div class="row-desc">${formatInlineMd(t.pages)}</div>
              </div>
              <div class="row-actions">
                ${isOk ? statusBadgeHtml('verified') : ''}
                ${
                  t.examDocUrl
                    ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer} 列印考卷</a>`
                    : ''
                }
                <button type="button" class="btn ${isOk ? 'btn-subtle' : 'btn-primary'} btn-sm"
                  data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                  ${ICONS.camera} ${isOk ? '補傳照片' : '傳照片驗收'}
                </button>
              </div>
            </div>
            ${hasReview ? renderDualReviewHtml(t.feedback, t.conceptCorrection) : ''}
          </div>
        `;
        })
        .join('')
    : `
      <div class="panel-body" style="color:var(--primary-hover);font-weight:600;">
        今天的課表項目都做完了。可以往下看近期週考準備，或切到「弱點與改法」挑一題複習。
      </div>
    `;

  const extraTodayHtml = extraTodayUploads.length
    ? `
      <section class="panel" aria-label="今日其他上傳紀錄">
        <div class="panel-head">
          <div>
            <div class="panel-title">今日額外上傳紀錄（考卷／習作／自主練習）</div>
            <div class="panel-sub">課表以外主動傳上來的檔案都會記錄在這裡，並自動備份至 Google Drive 與納入每週弱點報告。</div>
          </div>
        </div>
        <div>
          ${extraTodayUploads
            .map(u => {
              const color = getSubjectColor(data, u.subjectId);
              return `
                <div class="review-item" style="--row-accent:${color};">
                  <div class="review-item-head">
                    <div>
                      <div class="row-meta" style="margin-bottom:4px;">
                        <span class="subj-tag">
                          <span class="subj-dot" style="--dot-color:${color};"></span>
                          ${escapeHtml(u.subjectName || u.subjectId)}
                        </span>
                        <span class="reason-text mono">共 ${(u.files || []).length} 份檔案</span>
                      </div>
                      <div class="row-title" style="margin-bottom:0;">${escapeHtml(u.target)}</div>
                      ${u.note ? `<div class="row-desc" style="margin-top:4px;">備註：${escapeHtml(u.note)}</div>` : ''}
                    </div>
                  </div>
                  ${renderDualReviewHtml(u.feedback, u.conceptCorrection)}
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  const pastDayDetailHtml =
    selectedDate < todayStr
      ? `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">${escapeHtml(selectedDate.slice(5).replace('-', '/'))} (${escapeHtml(getWeekdayLabel(selectedDate))}) 作業批改與聯絡簿紀錄</div>
          <button type="button" class="btn btn-subtle btn-sm" data-select-day="${escapeHtml(todayStr)}">回到今天</button>
        </div>
        <div>
          ${pastDayTasks
            .map(t => {
              const effSt = taskEffectiveStatus(t, localUploads, remoteSubs);
              const color = getSubjectColor(data, t.subjectId);
              return `
                <div class="review-item" style="--row-accent:${color};">
                  <div class="review-item-head">
                    <div>
                      <div class="row-meta" style="margin-bottom:4px;">
                        <span class="subj-tag">
                          <span class="subj-dot" style="--dot-color:${color};"></span>
                          ${escapeHtml(t.subject)}${t.unitCode ? ` · ${escapeHtml(t.unitCode)}` : ''}
                        </span>
                      </div>
                      <div class="row-title" style="margin-bottom:2px;">${escapeHtml(t.title)}</div>
                      <div class="row-desc">${formatInlineMd(t.pages)}</div>
                    </div>
                    ${
                      effSt !== 'verified'
                        ? `<div class="row-actions"><span class="status-label status-pending">已順延至今日課表</span></div>`
                        : ''
                    }
                  </div>
                  ${renderDualReviewHtml(t.feedback, t.conceptCorrection)}
                </div>
              `;
            })
            .join('')}
          ${
            pastDayLogs.length
              ? pastDayLogs
                  .map(
                    l => `
                <div class="action-row" style="--row-accent:${getSubjectColor(data, l.subjectId)};">
                  <div>
                    <div class="row-meta">
                      <span class="subj-tag">
                        <span class="subj-dot" style="--dot-color:${getSubjectColor(data, l.subjectId)};"></span>
                        ${escapeHtml(l.subject)} · 聯絡簿
                      </span>
                      ${l.quiz ? `<span class="reason-urgent">預告小考：${escapeHtml(l.quiz)}</span>` : ''}
                    </div>
                    <div class="row-title">${escapeHtml(l.content)}</div>
                  </div>
                  ${l.status === 'verified' ? `<div class="row-actions">${statusBadgeHtml('verified')}</div>` : ''}
                </div>
              `
                  )
                  .join('')
              : pastDayTasks.length
                ? ''
                : '<div class="panel-body" style="color:var(--ink-muted);">這天沒有紀錄。</div>'
          }
        </div>
      </div>
    `
      : '';

  const allQuizContexts = allQuizzes.map(q => buildQuizContext(data, q, rolling, localUploads));
  const visibleQuizContexts = state.showAllQuizzes
    ? allQuizContexts
    : allQuizContexts.filter(c => c.daysLeft <= 13);
  const quizPillsList = visibleQuizContexts.length ? visibleQuizContexts : allQuizContexts;
  const defaultQuizCtx =
    quizPillsList.find(c => c.hasTodayTask && !c.isCompositionOnly) ||
    quizPillsList.find(c => c.hasTodayTask) ||
    quizPillsList[0] ||
    null;
  const activeQuizCtx =
    allQuizContexts.find(c => c.quiz.id === state.selectedQuizId) || defaultQuizCtx;

  const quizzesSectionHtml = activeQuizCtx
    ? (() => {
        const q = activeQuizCtx.quiz;
        const qColor = getSubjectColor(data, q.subjectId);
        const leftLabel =
          activeQuizCtx.daysLeft === 0
            ? '今天考'
            : activeQuizCtx.daysLeft === 1
              ? '明天考'
              : `還有 ${activeQuizCtx.daysLeft} 天`;
        const hotList = Array.isArray(q.hotQuestions) ? q.hotQuestions : [];
        const pastIssuesAll = [...activeQuizCtx.pastIssues, ...activeQuizCtx.extraSubIssues];

        return `
      <section class="panel" aria-label="週考備戰與考前抓題">
        <div class="panel-head">
          <div>
            <div class="panel-title">週考備戰 ＆ 考前抓題</div>
            <div class="panel-sub">點任一場週考，看範圍、重點抓題、已做哪些、還缺什麼與舊習題盲點。</div>
          </div>
          ${
            allQuizContexts.length > visibleQuizContexts.length || state.showAllQuizzes
              ? `<button type="button" class="btn btn-subtle btn-sm" id="btnToggleAllQuizzes">
                  ${state.showAllQuizzes ? '只看近兩週' : `全部 (${allQuizContexts.length} 場)`}
                </button>`
              : ''
          }
        </div>

        <div class="quiz-pill-strip" role="tablist" aria-label="選擇近期週考">
          ${quizPillsList
            .map(ctx => {
              const item = ctx.quiz;
              const c = getSubjectColor(data, item.subjectId);
              const isAct = item.id === q.id;
              return `
                <button type="button"
                  class="quiz-chip-btn ${isAct ? 'is-active' : ''}"
                  style="--row-accent:${c};"
                  data-select-quiz="${escapeHtml(item.id)}">
                  <div class="quiz-chip-top">
                    <span class="mono" style="font-weight:700;">${escapeHtml(item.date.slice(5).replace('-', '/'))} (${escapeHtml(item.weekday)})</span>
                    <span class="mono quiz-chip-pct tone-${readinessTone(ctx.readinessPct)}">${ctx.readinessPct}%</span>
                  </div>
                  <div class="quiz-chip-name">
                    <span class="subj-dot" style="--dot-color:${c};"></span>
                    <span>${escapeHtml(item.subject)}・${escapeHtml(item.scope.slice(0, 12))}${item.scope.length > 12 ? '…' : ''}</span>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="quiz-workspace-body">
          <!-- 1. 範圍與準備度 -->
          <div class="quiz-ws-header" style="--row-accent:${qColor};">
            <div>
              <div class="row-meta" style="margin-bottom:4px;">
                <span class="subj-tag">
                  <span class="subj-dot" style="--dot-color:${qColor};"></span>
                  ${escapeHtml(q.subject)}週考
                </span>
                <span class="mono" style="font-weight:700;color:var(--ink);">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)})</span>
                <span class="${activeQuizCtx.daysLeft <= 6 ? 'reason-urgent' : 'reason-text'} mono">${escapeHtml(leftLabel)} · 第${escapeHtml(q.week)}週</span>
              </div>
              <div style="font-size:18.5px;font-weight:800;color:var(--ink);">範圍：${escapeHtml(q.scope)}</div>
            </div>
            <div class="quiz-readiness-badge tone-${readinessTone(activeQuizCtx.readinessPct)} mono">
              準備度 ${activeQuizCtx.readinessPct}%
            </div>
          </div>

          <div class="progress-track" style="margin:10px 0 16px;">
            <div class="progress-fill tone-${readinessTone(activeQuizCtx.readinessPct)}" style="width:${activeQuizCtx.readinessPct}%;"></div>
          </div>

          <!-- 2. 考前重點提示 ＆ 可能抓題 -->
          <div class="quiz-ws-block is-hot">
            <div class="quiz-ws-block-title">考前重點提示 ＆ 可能抓題</div>
            <div style="font-size:14.8px;color:var(--ink-body);line-height:1.58;margin-bottom:${hotList.length ? '10px' : '0'};">
              ${formatInlineMd(q.prep)}
            </div>
            ${
              hotList.length
                ? `<ul class="hot-q-list">
                    ${hotList.map(h => `<li>${formatInlineMd(h)}</li>`).join('')}
                  </ul>`
                : ''
            }
          </div>

          <!-- 3. 我準備到哪 ＆ 還缺什麼 -->
          <div class="quiz-ws-dual">
            <div class="quiz-ws-block">
              <div class="quiz-ws-block-title">我已經做完（${activeQuizCtx.doneTasks.length} / ${activeQuizCtx.tasks.length} 項）</div>
              ${
                activeQuizCtx.units.length
                  ? activeQuizCtx.units
                      .map(
                        u => `
                      <div class="quiz-mini-unit">
                        <span class="code-badge mono">${escapeHtml(u.code)}</span>
                        <div class="stage-inline">
                          <span class="stage-tag ${u.stages?.concept ? 'done' : ''}">${u.stages?.concept ? '✓ ' : ''}觀念</span>
                          <span class="stage-tag ${u.stages?.practice ? 'done' : ''}">${u.stages?.practice ? '✓ ' : ''}實作</span>
                          <span class="stage-tag ${u.stages?.explain ? 'done' : ''}">${u.stages?.explain ? '✓ ' : ''}錯題</span>
                        </div>
                        <span class="mono" style="font-weight:800;color:${qColor};margin-left:auto;">${unitPct(u)}%</span>
                      </div>
                    `
                      )
                      .join('')
                  : ''
              }
              ${
                activeQuizCtx.doneTasks.length
                  ? activeQuizCtx.doneTasks
                      .map(
                        t => `
                      <div class="quiz-mini-done">
                        <div><span class="win-dot">✓</span> <span class="mono" style="font-size:12.5px;color:var(--ink-muted);">${escapeHtml(t.date.slice(5).replace('-', '/'))}</span> <strong>${escapeHtml(t.title)}</strong></div>
                        ${t.feedback ? `<div style="font-size:13.5px;color:var(--ink-body);margin-top:3px;">${escapeHtml(t.feedback)}</div>` : ''}
                      </div>
                    `
                      )
                      .join('')
                  : `<div style="font-size:14px;color:var(--ink-muted);">這場週考尚未有已驗收練習，從右邊「還缺什麼」開始。</div>`
              }
            </div>

            <div class="quiz-ws-block">
              <div class="quiz-ws-block-title">還缺什麼沒做（剩 ${activeQuizCtx.missingTasks.length} 項）</div>
              ${
                activeQuizCtx.missingTasks.length
                  ? activeQuizCtx.missingTasks
                      .map(t => {
                        const isToday = t.effectiveDate === todayStr;
                        return `
                          <div class="quiz-mini-missing">
                            <div style="min-width:0;flex:1;">
                              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                                ${isToday ? '<span class="today-tag">今天要寫</span>' : `<span class="mono" style="font-size:12.5px;color:var(--ink-muted);font-weight:700;">${escapeHtml((t.effectiveDate || t.date).slice(5).replace('-', '/'))} (${escapeHtml(t.effectiveWeekday || t.weekday)})</span>`}
                                <strong style="font-size:14.5px;color:var(--ink);">${escapeHtml(t.title)}</strong>
                              </div>
                              <div style="font-size:13.5px;color:var(--ink-muted);line-height:1.45;">${formatInlineMd(t.pages)}</div>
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
                  : `<div style="font-size:14px;color:var(--primary-hover);font-weight:600;">排定練習都完成了！</div>`
              }
            </div>
          </div>

          <!-- 4. 之前寫的習題有哪些沒準備好？ -->
          <div class="quiz-ws-block is-fix">
            <div class="quiz-ws-block-title">之前寫的習題有哪些沒準備好？</div>
            ${
              pastIssuesAll.length || activeQuizCtx.weaknesses.length
                ? `
                  ${pastIssuesAll
                    .map(item => {
                      const itemTitle = item.title || item.target || '先前作業';
                      const itemDate = (item.date || item.uploadedAt || '').slice(5, 10).replace('-', '/');
                      return `
                        <div class="quiz-past-issue-card">
                          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
                            <div style="font-size:14.5px;font-weight:700;color:var(--ink);">
                              <span class="drawer-badge has-note" style="margin-right:6px;">先前作業待補</span>
                              ${escapeHtml(itemDate)} ${escapeHtml(itemTitle)}
                            </div>
                            <button type="button" class="btn btn-subtle btn-sm"
                              data-upload-preset="${escapeHtml(q.subjectId)}|correction|${escapeHtml(item.id || '')} 紅筆觀念訂正補拍">
                              ${ICONS.camera} 拍訂正
                            </button>
                          </div>
                          <div style="font-size:14px;color:var(--ink-body);line-height:1.58;white-space:pre-line;">${formatInlineMd(item.conceptCorrection)}</div>
                        </div>
                      `;
                    })
                    .join('')}
                  ${activeQuizCtx.weaknesses
                    .map(
                      w => `
                      <div class="quiz-past-weak-item">
                        <div style="min-width:0;flex:1;">
                          <div style="font-size:14.5px;font-weight:700;color:var(--ink);margin-bottom:3px;">
                            <span class="code-badge mono" style="margin-right:6px;">${escapeHtml(w.id)}</span>${escapeHtml(w.unit)}
                          </div>
                          <div style="font-size:13.8px;color:var(--ink-body);line-height:1.52;">${formatInlineMd(w.tip)}</div>
                        </div>
                        <button type="button" class="btn btn-subtle btn-sm"
                          data-upload-preset="${escapeHtml(w.subjectId)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">
                          ${ICONS.camera} 傳訂正
                        </button>
                      </div>
                    `
                    )
                    .join('')}
                `
                : `<div style="font-size:14.2px;color:var(--primary-hover);font-weight:600;">這場週考目前沒有未清的舊習題錯題，維持現在的手感就好。</div>`
            }
          </div>
        </div>
      </section>
    `;
      })()
    : '';

  const futureRowsHtml = futureTasks
    .map(t => {
      const color = getSubjectColor(data, t.subjectId);
      const isHighlighted = selectedDate === t.effectiveDate;
      return `
        <tr class="${isHighlighted ? 'highlight-day' : ''}" data-day-row="${escapeHtml(t.effectiveDate)}">
          <td class="mono" style="white-space:nowrap;font-weight:600;">
            ${escapeHtml(t.effectiveDate.slice(5).replace('-', '/'))} (${escapeHtml(t.effectiveWeekday)})
          </td>
          <td style="white-space:nowrap;">
            <span class="subj-tag">
              <span class="subj-dot" style="--dot-color:${color};"></span>
              ${escapeHtml(t.subject)}
            </span>
          </td>
          <td>
            <div style="font-weight:700;color:var(--ink);margin-bottom:2px;">${escapeHtml(t.title)}</div>
            <div style="font-size:14.5px;color:var(--ink-body);">${formatInlineMd(t.pages)}</div>
          </td>
          <td style="font-size:14px;color:var(--ink-muted);max-width:210px;">
            ${escapeHtml(t.reason || t.scheduleNote || '')}
          </td>
          <td style="text-align:right;white-space:nowrap;">
            ${
              t.examDocUrl
                ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer} 列印</a>`
                : `<button type="button" class="btn btn-subtle btn-sm" data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.title)}">提前交</button>`
            }
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="module-stack">
      <section class="panel" aria-label="每日課表執行軌跡">
        <div class="panel-head">
          <div>
            <div class="panel-title">每日課表執行軌跡</div>
            <div class="panel-sub">點任一天可查看當天紀錄或預排項目；當天沒完成的任務會自動順延，不會漏掉。</div>
          </div>
        </div>
        <div class="panel-body">
          <div class="week-strip">${stripHtml}</div>
        </div>
      </section>

      ${prevReviewDrawerHtml}

      ${pastDayDetailHtml}

      <div class="${quizzesSectionHtml ? 'desktop-split-schedule' : 'module-stack'}">
        <div class="desktop-col-stack">
          <section class="panel" aria-label="今日課表">
            <div class="panel-head">
              <div>
                <div class="panel-title">今天要寫的進度（${escapeHtml(todayStr.slice(5).replace('-', '/'))} 星期${escapeHtml(getWeekdayLabel(todayStr))}）</div>
                <div class="panel-sub">寫完指定頁碼、對完答案訂正後，點右邊傳照片就算完成。</div>
              </div>
            </div>
            <div>${todayRowsHtml}</div>
          </section>

          ${extraTodayHtml}

          ${
            futureTasks.length
              ? `
            <section class="panel" id="upcomingSchedulePanel" aria-label="接下來預排課表">
              <div class="panel-head">
                <div>
                  <div class="panel-title">接下來預排課表（共 ${futureTasks.length} 項）</div>
                  <div class="panel-sub">已對齊每週週考時間，提前 2～5 天把範圍拆進每天的頁碼。</div>
                </div>
              </div>
              <div style="overflow-x:auto;">
                <table class="schedule-table">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>科目</th>
                      <th>任務與講義頁碼</th>
                      <th>對應週考／目標</th>
                      <th style="text-align:right;">操作</th>
                    </tr>
                  </thead>
                  <tbody>${futureRowsHtml}</tbody>
                </table>
              </div>
            </section>
          `
              : ''
          }
        </div>

        ${quizzesSectionHtml ? `<div class="desktop-col-stack">${quizzesSectionHtml}</div>` : ''}
      </div>
    </div>
  `;
}
