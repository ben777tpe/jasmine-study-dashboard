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
  buildSevenDayTrack,
  daysBetween,
  hasErrorToFix,
  renderDualReviewHtml
} from '../utils.js?v=11.1';

export function renderScheduleModule(data, state) {
  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const trackDays = buildSevenDayTrack(data, rolling, localUploads);
  const remoteSubs = data.submissions || [];

  const selectedDate = state.selectedTrackDate || todayStr;
  const isSelectedToday = selectedDate === todayStr;
  const isSelectedPast = selectedDate < todayStr;
  const selShort = selectedDate.slice(5).replace('-', '/');
  const selWk = getWeekdayLabel(selectedDate);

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

  // Previous 1-2 day teacher review drawer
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
            ? `<div style="margin-top:4px;font-size:13px;font-weight:700;color:var(--alert);line-height:1.3;">${escapeHtml(d.quizTag)}</div>`
            : ''
        }
      </button>
    `
    )
    .join('');

  const prevReviewDrawerHtml = prevReviewedTasks.length
    ? `
      <section class="drawer-bar" aria-label="前次作業老師講評">
        <button type="button" class="drawer-trigger" id="btnTogglePrevReview" aria-expanded="${Boolean(state.prevReviewOpen)}">
          <div class="drawer-trigger-left">
            <span class="drawer-badge ${fixCount ? 'has-note' : ''}">
              ${fixCount ? `${fixCount} 科有觀念待留意` : '全數過關'}
            </span>
            <span class="drawer-title-text">前次作業老師講評（${prevReviewedTasks.map(t => t.subject).join('・')}）</span>
          </div>
          <span class="drawer-chevron">${state.prevReviewOpen ? '收合 ▴' : '展開查看 ▾'}</span>
        </button>

        ${
          state.prevReviewOpen
            ? `<div class="drawer-content">
                ${prevReviewedTasks
                  .map(t => {
                    const color = getSubjectColor(data, t.subjectId);
                    return `
                      <div class="review-item" style="--row-accent:${color};">
                        <div class="review-item-head" style="align-items:center;">
                          <div class="row-meta" style="margin-bottom:0;">
                            <span class="subj-tag">
                              <span class="subj-dot" style="--dot-color:${color};"></span>
                              ${escapeHtml(t.subject)} · ${escapeHtml(t.date.slice(5).replace('-', '/'))}
                            </span>
                            <span class="reason-text">${escapeHtml(t.title)}</span>
                          </div>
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

  const dayHeadingTitle = isSelectedToday
    ? `今天要寫（${selShort} 週${selWk}）`
    : isSelectedPast
      ? `${selShort}（週${selWk}）完成紀錄`
      : `${selShort}（週${selWk}）預排進度`;

  const selectedDayRowsHtml = selectedDayTasks.length
    ? selectedDayTasks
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
                  <span class="subj-tag" style="font-size:15.5px;">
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
                <div class="row-title" style="font-size:18.5px;">${escapeHtml(t.title)}</div>
                <div class="row-desc" style="font-size:16.5px;">${formatInlineMd(t.pages)}</div>
              </div>
              <div class="row-actions">
                ${isOk ? statusBadgeHtml('verified') : ''}
                ${
                  t.examDocUrl
                    ? `<a class="btn btn-subtle btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">${ICONS.printer} 列印練習卷</a>`
                    : ''
                }
                ${
                  !isOk
                    ? `<button type="button" class="btn ${isSelectedToday ? 'btn-primary' : 'btn-subtle'} btn-sm"
                        data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode || '')} ${escapeHtml(t.title)}">
                        ${ICONS.camera} 改完後上傳
                      </button>`
                    : ''
                }
              </div>
            </div>
            ${hasReview ? renderDualReviewHtml(t.feedback, t.conceptCorrection) : ''}
          </div>
        `;
        })
        .join('')
    : `
      <div class="panel-body" style="color:var(--ink-muted);font-size:16.5px;">
        ${isSelectedToday ? '今天的進度都完成了！' : '這天目前沒有排定進度。'}
      </div>
    `;

  const pastLogsHtml = selectedDayLogs.length
    ? selectedDayLogs
        .map(
          l => `
        <div class="action-row" style="--row-accent:${getSubjectColor(data, l.subjectId)};">
          <div>
            <div class="row-meta">
              <span class="subj-tag">
                <span class="subj-dot" style="--dot-color:${getSubjectColor(data, l.subjectId)};"></span>
                ${escapeHtml(l.subject)} · 聯絡簿
              </span>
              ${l.quiz ? `<span class="reason-urgent">小考：${escapeHtml(l.quiz)}</span>` : ''}
            </div>
            <div class="row-title">${escapeHtml(l.content)}</div>
          </div>
        </div>
      `
        )
        .join('')
    : '';

  const extraUploadsHtml = extraSelectedUploads.length
    ? `
      <section class="panel" aria-label="當日其他上傳紀錄">
        <div class="panel-head">
          <div class="panel-title">${selShort} 其他上傳紀錄</div>
        </div>
        <div>
          ${extraSelectedUploads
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

  return `
    <div class="module-stack">
      <section class="panel" aria-label="本週課表">
        <div class="panel-head">
          <div class="panel-title">本週課表</div>
          ${
            !isSelectedToday
              ? `<button type="button" class="btn btn-subtle btn-sm" data-select-day="${escapeHtml(todayStr)}">回到今天</button>`
              : ''
          }
        </div>
        <div class="panel-body">
          <div class="week-strip">${stripHtml}</div>
        </div>
      </section>

      ${prevReviewDrawerHtml}

      <section class="panel" aria-label="選定日期進度">
        <div class="panel-head">
          <div class="panel-title">${escapeHtml(dayHeadingTitle)}</div>
        </div>
        <div>${selectedDayRowsHtml}${pastLogsHtml}</div>
      </section>

      ${extraUploadsHtml}
    </div>
  `;
}
