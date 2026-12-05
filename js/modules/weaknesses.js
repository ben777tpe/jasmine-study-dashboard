import { ICONS, escapeHtml, formatInlineMd, getSubjectColor, statusBadgeHtml } from '../utils.js?v=8.0';

export function renderWeaknessesModule(data, state) {
  const filter = state.weaknessFilter || 'all';
  const allWeaks = Array.isArray(data.weaknesses) ? data.weaknesses : [];
  const exams = Array.isArray(data.practiceExams) ? data.practiceExams : [];
  const report = data.weeklyReport || null;

  const filterGroups = [
    { id: 'all', label: '全部科目', match: () => true },
    { id: 'science', label: '理化', match: w => w.subjectId === 'science' },
    { id: 'chinese', label: '國文', match: w => w.subjectId === 'chinese' },
    { id: 'english', label: '英語', match: w => w.subjectId === 'english' },
    { id: 'math', label: '數學', match: w => w.subjectId === 'math' },
    {
      id: 'social',
      label: '歷・公・地',
      match: w => ['history', 'civics', 'geography'].includes(w.subjectId)
    }
  ];

  const activeMatcher = (filterGroups.find(g => g.id === filter) || filterGroups[0]).match;
  const filteredWeaks = allWeaks.filter(activeMatcher);
  const matchingExams = exams.filter(ex => filter === 'all' || activeMatcher(ex));

  const weeklyReportHtml =
    report && (report.summary || (report.findings && report.findings.length))
      ? `
      <section class="panel" aria-label="每週弱點分析報告">
        <div class="panel-head">
          <div>
            <div class="panel-title">每週弱點分析與進步報告</div>
            <div class="panel-sub">${escapeHtml(report.weekLabel || '自動彙整本週所有上傳考卷、習作與講義批改結果')}</div>
          </div>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
          ${
            report.summary
              ? `<div style="padding:12px 15px;background:var(--primary-soft);border:1px solid var(--primary-border);border-radius:8px;font-size:15.5px;color:var(--ink);">
                  <strong style="color:var(--primary-hover);">本週完成亮點：</strong>${formatInlineMd(report.summary)}
                </div>`
              : ''
          }
          ${
            Array.isArray(report.findings) && report.findings.length
              ? `<div class="teacher-correction-box" style="margin-top:0;max-width:none;">
                  <div class="teacher-correction-head">✎ 本週上傳作業抓出的觀念修正</div>
                  <div style="display:flex;flex-direction:column;gap:6px;">
                    ${report.findings.map(f => `<div class="teacher-correction-body">• ${formatInlineMd(f)}</div>`).join('')}
                  </div>
                </div>`
              : ''
          }
          ${
            report.nextFocus
              ? `<div style="padding:11px 15px;background:var(--surface-subtle);border-left:3.5px solid var(--primary);border-radius:0 8px 8px 0;font-size:15px;color:var(--ink-body);">
                  <strong style="color:var(--ink);">接下來一週加強重點：</strong>${formatInlineMd(report.nextFocus)}
                </div>`
              : ''
          }
        </div>
      </section>
    `
      : '';

  const filterHtml = filterGroups
    .map(g => {
      const cnt = allWeaks.filter(w => g.match(w) && w.status !== 'resolved').length;
      return `
        <button type="button" class="filter-pill ${filter === g.id ? 'active' : ''}" data-weak-filter="${g.id}">
          ${escapeHtml(g.label)} (${cnt})
        </button>
      `;
    })
    .join('');

  const examsPanelHtml = matchingExams.length
    ? `
      <section class="panel" aria-label="弱點練習卷">
        <div class="panel-head">
          <div>
            <div class="panel-title">可列印弱點練習卷</div>
            <div class="panel-sub">針對錯過的題目換數字加上跨節混合題，印出來計時寫最接近段考手感。</div>
          </div>
        </div>
        <div class="row-list">
          ${matchingExams
            .map(ex => {
              const color = getSubjectColor(data, ex.subjectId);
              return `
                <div class="action-row" style="--row-accent:${color};">
                  <div>
                    <div class="row-meta">
                      <span class="subj-tag">
                        <span class="subj-dot" style="--dot-color:${color};"></span>
                        ${escapeHtml(ex.subject)} · <span class="mono">${escapeHtml(ex.id)}</span>
                      </span>
                      <span class="reason-text mono">${ex.questionCount} 題 ／ 限時 ${ex.durationMin} 分鐘</span>
                    </div>
                    <div class="row-title">${escapeHtml(ex.title)}</div>
                    <div class="row-desc">${escapeHtml(ex.reason)}</div>
                    ${ex.feedback ? `<div class="row-feedback">老師評語：${escapeHtml(ex.feedback)}</div>` : ''}
                  </div>
                  <div class="row-actions">
                    ${statusBadgeHtml(ex.status)}
                    <a class="btn btn-subtle btn-sm" href="${escapeHtml(ex.docUrl)}" target="_blank" rel="noopener">
                      ${ICONS.printer} 開啟列印
                    </a>
                    <button type="button" class="btn btn-primary btn-sm"
                      data-upload-preset="${escapeHtml(ex.subjectId)}|exam|${escapeHtml(ex.id)} ${escapeHtml(ex.title)}">
                      ${ICONS.camera} 寫完批改
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  const weakRowsHtml = filteredWeaks
    .map(w => {
      const color = getSubjectColor(data, w.subjectId);
      const isResolved = w.status === 'resolved';
      return `
        <div class="weak-pair-row ${isResolved ? 'resolved' : ''}" style="--row-accent:${isResolved ? 'var(--primary)' : color};">
          <div>
            <div class="row-meta" style="margin-bottom:2px;">
              <span class="subj-tag">
                <span class="subj-dot" style="--dot-color:${color};"></span>
                ${escapeHtml(w.subject)}
              </span>
              <span class="mono" style="font-size:13px;color:var(--ink-muted);">${escapeHtml(w.id)}</span>
            </div>
            <div class="weak-problem-title">${escapeHtml(w.unit)}</div>
            <div class="weak-evidence">發現來源：${escapeHtml(w.evidence)}</div>
          </div>

          <div>
            <div class="weak-fix-text">${formatInlineMd(w.tip)}</div>
            ${
              w.linkedSchedule
                ? `<button type="button" class="weak-schedule-link" data-go-module="schedule">排入課表：${escapeHtml(w.linkedSchedule)} →</button>`
                : ''
            }
          </div>

          <div style="display:flex;justify-content:flex-end;">
            ${
              isResolved
                ? '<span class="status-label status-verified">✓ OK</span>'
                : `<button type="button" class="btn btn-subtle btn-sm"
                    data-upload-preset="${escapeHtml(w.subjectId)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">
                    ${ICONS.camera} 傳訂正
                  </button>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="module-stack">
      ${weeklyReportHtml}

      <div class="filter-bar" role="group" aria-label="依科目篩選弱點">${filterHtml}</div>

      ${examsPanelHtml}

      <section class="panel" aria-label="弱點與具體改法對照表">
        <div class="panel-head">
          <div>
            <div class="panel-title">常錯弱點 ➔ 具體怎麼改</div>
            <div class="panel-sub">左邊是從考卷紅筆抓出來的失分點，右邊是下次寫題的具體改法；重算全對並傳照片後就會標為 OK。</div>
          </div>
        </div>
        <div class="weak-pair-head">
          <div>常錯的地方（哪裡發現的）</div>
          <div>怎麼改就會對（具體動作與對應課表）</div>
          <div style="text-align:right;">驗收</div>
        </div>
        <div>${weakRowsHtml}</div>
      </section>
    </div>
  `;
}
