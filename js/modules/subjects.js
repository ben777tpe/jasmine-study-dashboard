import {
  ICONS,
  escapeHtml,
  getSubjectColor,
  unitPct,
  subjectStats,
  statusBadgeHtml,
  allSubmissionsMerged,
  renderDualReviewHtml,
  getTodayStr
} from '../utils.js?v=10.0';

export function renderSubjectsModule(data, state) {
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const selectedId = state.selectedSubjectId || (subjects[0] && subjects[0].id) || 'science';
  const currentSubj = subjects.find(s => s.id === selectedId) || subjects[0];
  const stats = subjectStats(data, currentSubj.id);
  const historyTab = state.historyTab || 'logs';
  const allUploads = allSubmissionsMerged(data);
  const todayStr = getTodayStr();
  const nextSubjQuiz = (data.weeklyQuizzes || []).find(
    q => q.date >= todayStr && q.subjectId === currentSubj.id && q.subject !== '期末考'
  );

  const tabsHtml = subjects
    .map(s => {
      const st = subjectStats(data, s.id);
      const isActive = s.id === currentSubj.id;
      return `
        <button type="button"
          class="subj-tab-btn ${isActive ? 'active' : ''}"
          style="--subj-color:${s.accent};"
          data-select-subject="${escapeHtml(s.id)}">
          <div class="subj-tab-name">
            <span>${escapeHtml(s.name)}</span>
            <span class="mono" style="font-size:13px;color:${s.accent};">${st.pct}%</span>
          </div>
          <div class="subj-tab-sub mono">${s.prevScore} ➔ ${s.targetScore}</div>
        </button>
      `;
    })
    .join('');

  const unitsHtml = stats.units.length
    ? stats.units
        .map(u => {
          const pct = unitPct(u);
          return `
            <div class="unit-row">
              <div class="unit-top">
                <div class="unit-heading">
                  <span class="code-badge mono">${escapeHtml(u.code)}</span>
                  <span class="unit-name">${escapeHtml(u.title)}</span>
                  <span class="reason-text">（${escapeHtml(u.schoolStatus)} · 排程 ${escapeHtml(u.schedule)}）</span>
                </div>
                <div class="row-actions">
                  <div class="stage-inline">
                    <span class="stage-tag ${u.stages.concept ? 'done' : ''}">${u.stages.concept ? '✓ ' : ''}觀念 30%</span>
                    <span class="stage-tag ${u.stages.practice ? 'done' : ''}">${u.stages.practice ? '✓ ' : ''}實作 40%</span>
                    <span class="stage-tag ${u.stages.explain ? 'done' : ''}">${u.stages.explain ? '✓ ' : ''}錯題 30%</span>
                  </div>
                  <span class="mono" style="font-weight:800;min-width:42px;text-align:right;color:${currentSubj.accent};">${pct}%</span>
                  <button type="button" class="btn btn-subtle btn-sm"
                    data-upload-preset="${escapeHtml(currentSubj.id)}|homework|${escapeHtml(u.id)} ${escapeHtml(u.code)} ${escapeHtml(u.title)}">
                    ${ICONS.camera} 傳作答
                  </button>
                </div>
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

              <div class="unit-evidence-bar">目前紀錄：${escapeHtml(u.evidence)}</div>
            </div>
          `;
        })
        .join('')
    : '<div class="panel-body" style="color:var(--ink-muted);">目前尚未建立此科單元明細。</div>';

  const historyBodyHtml =
    historyTab === 'logs'
      ? stats.logs.length
        ? stats.logs
            .map(
              l => `
            <div class="action-row" style="--row-accent:${currentSubj.accent};">
              <div>
                <div class="row-meta">
                  <span class="mono" style="font-weight:700;">${escapeHtml(l.date.slice(5).replace('-', '/'))} (${escapeHtml(l.weekday)})</span>
                  ${l.quiz ? `<span class="reason-urgent">測驗：${escapeHtml(l.quiz)}</span>` : ''}
                </div>
                <div class="row-title">${escapeHtml(l.content)}</div>
              </div>
              <div class="row-actions">
                ${l.status === 'verified' ? statusBadgeHtml('verified') : ''}
                <button type="button" class="btn btn-subtle btn-sm"
                  data-upload-preset="${escapeHtml(currentSubj.id)}|exam|${escapeHtml(l.date)} ${escapeHtml(l.quiz || l.content)}">
                  ${ICONS.camera} 傳考卷
                </button>
              </div>
            </div>
          `
            )
            .join('')
        : '<div class="panel-body" style="color:var(--ink-muted);">這科最近還沒有聯絡簿作業紀錄。</div>'
      : allUploads.length
        ? allUploads
            .map(item => {
              const itemColor = getSubjectColor(data, item.subjectId);
              return `
            <div class="review-item" style="--row-accent:${itemColor};">
              <div class="review-item-head">
                <div>
                  <div class="row-meta" style="margin-bottom:4px;">
                    <span class="subj-tag">
                      <span class="subj-dot" style="--dot-color:${itemColor};"></span>
                      ${escapeHtml(item.subjectName || item.subjectId)}
                    </span>
                    <span class="reason-text mono">${escapeHtml((item.uploadedAt || item.date || '').replace('T', ' ').slice(0, 16))}</span>
                  </div>
                  <div class="row-title" style="margin-bottom:0;">${escapeHtml(item.target)}</div>
                  ${item.note ? `<div class="row-desc" style="margin-top:4px;">備註：${escapeHtml(item.note)}</div>` : ''}
                </div>
                ${item.status === 'retry' ? `<div class="row-actions">${statusBadgeHtml('retry')}</div>` : ''}
              </div>
              ${renderDualReviewHtml(item.feedback, item.conceptCorrection)}
            </div>
          `;
            })
            .join('')
        : '<div class="panel-body" style="color:var(--ink-muted);">目前還沒有傳過作業或考卷照片。</div>';

  return `
    <div class="module-stack">
      <div class="subject-tabs" role="tablist" aria-label="切換科目">${tabsHtml}</div>

      <div class="desktop-split-subjects">
        <section class="panel" aria-label="${escapeHtml(currentSubj.name)}單元進度">
          <div class="panel-head" style="border-top:3px solid ${currentSubj.accent};">
            <div>
              <div class="panel-title">
                ${escapeHtml(currentSubj.name)}（權數 ×${currentSubj.weight}）
                <span class="mono" style="font-size:15px;font-weight:700;color:var(--ink-muted);margin-left:8px;">
                  平時週考 ${currentSubj.weeklyAvg} · 二段 ${currentSubj.prevScore} ➔ 目標 ${currentSubj.targetScore}
                </span>
              </div>
              <div class="panel-sub" style="margin-top:3px;">
                範圍：${escapeHtml(currentSubj.textbook)} ｜ 本週重心：${escapeHtml(currentSubj.oneLineFocus)}
              </div>
            </div>
            <div class="row-actions">
              ${
                nextSubjQuiz
                  ? `<button type="button" class="btn btn-subtle btn-sm" data-open-quiz="${escapeHtml(nextSubjQuiz.id)}">
                      看下次週考 →
                    </button>`
                  : ''
              }
              <button type="button" class="btn btn-subtle btn-sm" data-jump-weakness="${escapeHtml(currentSubj.id)}">
                本科弱點 (${stats.activeWeak.length})
              </button>
              <button type="button" class="btn btn-primary btn-sm"
                data-upload-preset="${escapeHtml(currentSubj.id)}|exam|">
                ${ICONS.camera} 傳${escapeHtml(currentSubj.name)}作答
              </button>
            </div>
          </div>
          <div>${unitsHtml}</div>
        </section>

        <section class="panel" aria-label="聯絡簿與批改紀錄">
          <div class="panel-head">
            <div class="filter-bar">
              <button type="button" class="filter-pill ${historyTab === 'logs' ? 'active' : ''}" data-history-tab="logs">
                ${escapeHtml(currentSubj.name)}聯絡簿 (${stats.logs.length})
              </button>
              <button type="button" class="filter-pill ${historyTab === 'uploads' ? 'active' : ''}" data-history-tab="uploads">
                全部批改紀錄 (${allUploads.length})
              </button>
            </div>
          </div>
          <div class="row-list">${historyBodyHtml}</div>
        </section>
      </div>
    </div>
  `;
}
