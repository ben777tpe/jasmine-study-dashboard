import { ICONS, escapeHtml, formatInlineMd, getSubjectColor, statusBadgeHtml } from '../utils.js?v=10.0';

export function renderWeaknessesModule(data, state) {
  const filter = state.weaknessFilter || 'all';
  const catFilter = state.weaknessCategory || 'all';
  const allWeaks = Array.isArray(data.weaknesses) ? data.weaknesses : [];
  const rootPatterns = Array.isArray(data.rootPatterns) ? data.rootPatterns : [];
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
  const filteredWeaks = allWeaks.filter(w => {
    if (!activeMatcher(w)) return false;
    if (catFilter !== 'all' && (w.category || 'concept') !== catFilter) return false;
    return true;
  });
  const matchingExams = exams.filter(ex => filter === 'all' || activeMatcher(ex));

  const rootPatternsHtml = rootPatterns.length
    ? `
      <section class="panel" aria-label="跨段考根本習慣與核心盲點">
        <div class="panel-head">
          <div>
            <div class="panel-title">從一段、二段與日常作業抓出的根本習慣（共 ${rootPatterns.length} 項）</div>
            <div class="panel-sub">不只看單一次週考小題目，而是從過去大考反覆掉分的習慣著手，從根本改掉就能全科一起進步。</div>
          </div>
        </div>
        <div class="root-pattern-grid">
          ${rootPatterns
            .map(
              r => `
              <div class="root-pattern-card">
                <div class="row-meta" style="margin-bottom:6px;">
                  <span class="code-badge mono">${escapeHtml(r.id)}</span>
                  <span class="reason-text">${escapeHtml(r.subjects)}</span>
                </div>
                <div class="root-pattern-title">${escapeHtml(r.title)}</div>
                <div class="root-pattern-row">
                  <span class="root-label">過去常在哪犯錯</span>
                  <div>${escapeHtml(r.history)}</div>
                </div>
                <div class="root-pattern-row">
                  <span class="root-label is-fix">從根本怎麼改</span>
                  <div>${formatInlineMd(r.habitFix)}</div>
                </div>
                <div class="root-pattern-progress">
                  <span class="win-dot">✓</span>
                  <span>${escapeHtml(r.progress)}</span>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </section>
    `
    : '';

  const weeklyReportHtml =
    report && (report.summary || (report.findings && report.findings.length))
      ? `
      <section class="drawer-bar" aria-label="每週弱點分析報告">
        <button type="button" class="drawer-trigger" id="btnToggleWeeklyReport" aria-expanded="${Boolean(state.weeklyReportOpen)}">
          <div class="drawer-trigger-left">
            <span class="drawer-badge has-note">每週分析報告</span>
            <span class="drawer-title-text">本週上傳作業弱點彙整與加強方向</span>
            <span class="drawer-sub-text">${escapeHtml(report.weekLabel || '')}</span>
          </div>
          <span class="drawer-chevron">${state.weeklyReportOpen ? '收合報告 ▴' : '展開報告 ▾'}</span>
        </button>

        ${
          state.weeklyReportOpen
            ? `<div class="drawer-content" style="padding:18px 22px;">
                <div class="review-dual-grid">
                  <div style="display:flex;flex-direction:column;gap:12px;">
                    ${
                      report.summary
                        ? `<div class="review-box praise" style="flex:1;">
                            <div class="review-box-label">本週完成亮點</div>
                            <div class="review-box-body">${formatInlineMd(report.summary)}</div>
                          </div>`
                        : ''
                    }
                    ${
                      report.nextFocus
                        ? `<div class="review-box next" style="flex:1;">
                            <div class="review-box-label">接下來一週加強重點</div>
                            <div class="review-box-body">${formatInlineMd(report.nextFocus)}</div>
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    Array.isArray(report.findings) && report.findings.length
                      ? `<div class="review-box fix">
                          <div class="review-box-label">從上傳作業抓出的觀念修正</div>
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
        <div class="${matchingExams.length > 1 ? 'exam-grid-2col' : 'row-list'}">
          ${matchingExams
            .map(ex => {
              const color = getSubjectColor(data, ex.subjectId);
              const isDone = ex.status === 'verified';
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
                    ${isDone ? statusBadgeHtml('verified') : ''}
                    <a class="btn btn-subtle btn-sm" href="${escapeHtml(ex.docUrl)}" target="_blank" rel="noopener">
                      ${ICONS.printer} 開啟列印
                    </a>
                    <button type="button" class="btn ${isDone ? 'btn-subtle' : 'btn-primary'} btn-sm"
                      data-upload-preset="${escapeHtml(ex.subjectId)}|exam|${escapeHtml(ex.id)} ${escapeHtml(ex.title)}">
                      ${ICONS.camera} ${isDone ? '重拍' : '寫完批改'}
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
      const catLabel = w.category === 'habit' ? '解題習慣' : '大單元觀念';
      return `
        <div class="weak-pair-row ${isResolved ? 'resolved' : ''}" style="--row-accent:${isResolved ? 'var(--primary)' : color};">
          <div>
            <div class="row-meta" style="margin-bottom:2px;">
              <span class="subj-tag">
                <span class="subj-dot" style="--dot-color:${color};"></span>
                ${escapeHtml(w.subject)}
              </span>
              <span class="code-badge mono">${escapeHtml(w.id)}</span>
              <span class="drawer-badge ${w.category === 'habit' ? 'has-note' : ''}">${catLabel}</span>
            </div>
            <div class="weak-problem-title">${escapeHtml(w.unit)}</div>
            <div class="weak-evidence">發現來源：${escapeHtml(w.evidence)}</div>
          </div>

          <div>
            <div class="weak-fix-text">${formatInlineMd(w.tip)}</div>
            ${
              w.progressNote
                ? `<div class="weak-progress-note"><span class="win-dot">✓</span> ${escapeHtml(w.progressNote)}</div>`
                : ''
            }
            ${
              w.linkedSchedule
                ? `<button type="button" class="weak-schedule-link" data-go-module="schedule">對應課表：${escapeHtml(w.linkedSchedule)} →</button>`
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
      ${rootPatternsHtml}

      ${weeklyReportHtml}

      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <div class="filter-bar" role="group" aria-label="依科目篩選弱點">${filterHtml}</div>
        <div class="filter-bar" role="group" aria-label="依根因類型篩選">
          <button type="button" class="filter-pill ${catFilter === 'all' ? 'active' : ''}" data-weak-cat="all">全部類型</button>
          <button type="button" class="filter-pill ${catFilter === 'habit' ? 'active' : ''}" data-weak-cat="habit">解題習慣</button>
          <button type="button" class="filter-pill ${catFilter === 'concept' ? 'active' : ''}" data-weak-cat="concept">大單元觀念</button>
        </div>
      </div>

      ${examsPanelHtml}

      <section class="panel" aria-label="大單元弱點與根本改法對照表">
        <div class="panel-head">
          <div>
            <div class="panel-title">大單元弱點 ➔ 根本改法與改善追蹤</div>
            <div class="panel-sub">左邊列出過去段考與作業抓出的反覆失分點，右邊對照具體改法與近期改善進度；補傳一段／二段考卷後會持續擴充。</div>
          </div>
        </div>
        <div class="weak-pair-head">
          <div>反覆失分點（來源與類型）</div>
          <div>怎麼從根本改 ＆ 最近改善進度</div>
          <div style="text-align:right;">驗收</div>
        </div>
        <div>${weakRowsHtml}</div>
      </section>
    </div>
  `;
}
