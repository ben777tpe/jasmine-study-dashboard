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
  buildSevenDayTrack
} from '../utils.js?v=8.2';

function daysBetween(fromStr, toStr) {
  const a = parseDateLocal(fromStr);
  const b = parseDateLocal(toStr);
  return Math.round((b - a) / 86400000);
}

function hasErrorToFix(correctionText) {
  const txt = String(correctionText || '').trim();
  if (!txt || /^接下來加強重點[：:]/.test(txt)) return false;
  return /(?:^\s*1\.|誤選|選成|還空著|待訂正|寫錯)/.test(txt);
}

export function renderDualReviewHtml(feedback, conceptCorrection) {
  if (!feedback && !conceptCorrection) return '';
  const needsFix = hasErrorToFix(conceptCorrection);
  const rightClass = needsFix ? 'fix' : 'next';
  const rightLabel = needsFix ? '觀念訂正 ＆ 加強重點' : '接下來加強重點';
  const bothExist = Boolean(feedback && conceptCorrection);
  const cleanedFeedback = String(feedback || '').replace(/^老師評語[：:]\s*/, '');
  const cleanedCorrection = needsFix
    ? String(conceptCorrection || '')
    : String(conceptCorrection || '').replace(/^接下來加強重點[：:]\s*/, '');

  return `
    <div class="review-dual-grid ${bothExist ? '' : 'single-col'}" style="margin-top:12px;">
      ${
        cleanedFeedback
          ? `<div class="review-box praise">
              <div class="review-box-label">老師評語</div>
              <div class="review-box-body">${formatInlineMd(cleanedFeedback)}</div>
            </div>`
          : ''
      }
      ${
        cleanedCorrection
          ? `<div class="review-box ${rightClass}">
              <div class="review-box-label">${rightLabel}</div>
              <div class="review-box-body">${formatInlineMd(cleanedCorrection)}</div>
            </div>`
          : ''
      }
    </div>
  `;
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
                        <div class="review-item-head">
                          <div class="row-meta" style="margin-bottom:0;">
                            <span class="subj-tag">
                              <span class="subj-dot" style="--dot-color:${color};"></span>
                              ${escapeHtml(t.subject)} · ${escapeHtml(t.date.slice(5).replace('-', '/'))} 作業
                            </span>
                            <span class="reason-text">${escapeHtml(t.title)}</span>
                          </div>
                          <div class="row-actions">
                            ${statusBadgeHtml('verified')}
                            ${
                              needsFix
                                ? `<button type="button" class="btn btn-subtle btn-sm"
                                    data-upload-preset="${escapeHtml(t.subjectId)}|correction|${escapeHtml(t.id)} 紅筆觀念訂正補拍">
                                    ${ICONS.camera} 拍訂正
                                  </button>`
                                : ''
                            }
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
            <div class="action-row" style="padding:0;border:none;">
              <div>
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
                ${statusBadgeHtml(effStatus)}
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
                        <span class="reason-text mono">共 ${(u.files || []).length} 份檔案 · 已納入紀錄</span>
                      </div>
                      <div class="row-title" style="margin-bottom:0;">${escapeHtml(u.target)}</div>
                      ${u.note ? `<div class="row-desc" style="margin-top:4px;">備註：${escapeHtml(u.note)}</div>` : ''}
                    </div>
                    <div class="row-actions">
                      ${statusBadgeHtml('verified')}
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
                    <div class="row-actions">
                      ${statusBadgeHtml(effSt)}
                    </div>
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
                  <div class="row-actions">
                    ${statusBadgeHtml(l.status === 'verified' ? 'verified' : 'pending')}
                  </div>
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

  const quizzesSectionHtml = allQuizzes.length
    ? `
      <section class="panel" aria-label="週考範圍與考前準備">
        <div class="panel-head">
          <div>
            <div class="panel-title">學校週考範圍 ＆ 考前準備</div>
            <div class="panel-sub">固定考程：週一國文・週二社會・週三英語・週四數學・週五理化。每場已提前拆入每日課表準備。</div>
          </div>
          ${
            allQuizzes.length > nearQuizzes.length || state.showAllQuizzes
              ? `<button type="button" class="btn btn-subtle btn-sm" id="btnToggleAllQuizzes">
                  ${state.showAllQuizzes ? '只看近兩週週考' : `查看至期末考全部 (${allQuizzes.length} 場)`}
                </button>`
              : ''
          }
        </div>
        <div style="overflow-x:auto;">
          <table class="schedule-table">
            <thead>
              <tr>
                <th>考試日期</th>
                <th>科目與範圍</th>
                <th>怎麼準備（具體重點）</th>
                <th>排入課表日</th>
              </tr>
            </thead>
            <tbody>
              ${nearQuizzes
                .map(q => {
                  const dLeft = daysBetween(todayStr, q.date);
                  const leftLabel = dLeft === 0 ? '今天考' : dLeft === 1 ? '明天考' : `${dLeft} 天後`;
                  const isSoon = dLeft <= 6;
                  const color = getSubjectColor(data, q.subjectId);
                  return `
                    <tr>
                      <td class="mono" style="white-space:nowrap;">
                        <div style="font-weight:700;">${escapeHtml(q.date.slice(5).replace('-', '/'))} (${escapeHtml(q.weekday)})</div>
                        <div style="margin-top:3px;">
                          <span class="${isSoon ? 'reason-urgent' : 'reason-text'}">${escapeHtml(leftLabel)} · 第${escapeHtml(q.week)}週</span>
                        </div>
                      </td>
                      <td style="min-width:170px;">
                        <span class="subj-tag">
                          <span class="subj-dot" style="--dot-color:${color};"></span>
                          ${escapeHtml(q.subject)}
                        </span>
                        <div style="font-weight:700;color:var(--ink);margin-top:3px;">${escapeHtml(q.scope)}</div>
                      </td>
                      <td style="font-size:15px;color:var(--ink-body);line-height:1.58;">
                        ${formatInlineMd(q.prep)}
                      </td>
                      <td class="mono" style="font-size:13.5px;color:var(--primary-hover);font-weight:600;white-space:nowrap;">
                        ${escapeHtml(q.prepDays)}
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    `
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
            <div class="panel-sub">點任一天可查看當天紀錄或預排項目；當天沒驗收的任務會自動順延，不會漏掉。</div>
          </div>
          <div class="mono" style="font-size:14.5px;font-weight:700;color:var(--primary);">
            今日完成 ${doneTodayCount} / ${allToday.length}
          </div>
        </div>
        <div class="panel-body">
          <div class="week-strip">${stripHtml}</div>
        </div>
      </section>

      ${prevReviewDrawerHtml}

      ${pastDayDetailHtml}

      <section class="panel" aria-label="今日課表">
        <div class="panel-head">
          <div>
            <div class="panel-title">今天要寫的進度（${escapeHtml(todayStr.slice(5).replace('-', '/'))} 星期${escapeHtml(getWeekdayLabel(todayStr))}）</div>
            <div class="panel-sub">寫完指定頁碼、對完答案訂正後，點右邊傳照片就算過關；也可以先印出紙本任務單放書桌上寫。</div>
          </div>
          <a class="btn btn-subtle btn-sm" href="./print-today.html?date=${escapeHtml(todayStr)}">
            ${ICONS.printer} 列印今日任務單
          </a>
        </div>
        <div>${todayRowsHtml}</div>
      </section>

      ${extraTodayHtml}

      ${quizzesSectionHtml}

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
  `;
}
