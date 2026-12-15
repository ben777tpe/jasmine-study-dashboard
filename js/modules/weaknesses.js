import { ICONS, escapeHtml, formatInlineMd, getSubjectColor } from '../utils.js?v=12.23';

export function renderWeaknessesModule(data, state) {
  const filter = state.weaknessFilter || 'all';
  const catFilter = state.weaknessCategory || 'all';
  const allWeaks = Array.isArray(data.weaknesses) ? data.weaknesses : [];
  const rootPatterns = Array.isArray(data.rootPatterns) ? data.rootPatterns : [];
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

  const weeklyReportHtml =
    report && (report.summary || (report.findings && report.findings.length))
      ? `
      <section class="panel" aria-label="本週上傳作業弱點彙整">
        <div class="panel-head">
          <div class="panel-title">本週上傳作業弱點彙整</div>
          <a class="btn btn-primary btn-sm" href="./print-weakness.html?subject=${escapeHtml(filter)}" target="_blank" rel="noopener">
            ${ICONS.printer} 列印觀念整理 ＆ 加強題
          </a>
        </div>
        <div class="panel-body">
          <div class="review-dual-grid">
            <div style="display:flex;flex-direction:column;gap:14px;">
              ${
                report.summary
                  ? `<div class="review-box praise" style="flex:1;padding:16px 18px;">
                      <div class="review-box-label" style="font-size:14.5px;">本週做穩的部分</div>
                      <div class="review-box-body" style="font-size:16.5px;">${formatInlineMd(report.summary)}</div>
                    </div>`
                  : ''
              }
              ${
                report.nextFocus
                  ? `<div class="review-box next" style="flex:1;padding:16px 18px;">
                      <div class="review-box-label" style="font-size:14.5px;">接下來補強方向</div>
                      <div class="review-box-body" style="font-size:16.5px;">${formatInlineMd(report.nextFocus)}</div>
                    </div>`
                  : ''
              }
            </div>
            ${
              Array.isArray(report.findings) && report.findings.length
                ? `<div class="review-box fix" style="padding:16px 18px;">
                    <div class="review-box-label" style="font-size:14.5px;">本週抓出的新盲點</div>
                    <div style="display:flex;flex-direction:column;gap:10px;">
                      ${report.findings.map(f => `<div class="review-box-body" style="font-size:16.5px;">• ${formatInlineMd(f)}</div>`).join('')}
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>
      </section>
    `
      : '';

  const rootPatternsHtml = rootPatterns.length
    ? `
      <section class="panel" aria-label="核心易錯習慣">
        <div class="panel-head">
          <div class="panel-title">核心易錯習慣</div>
        </div>
        <div class="root-pattern-grid">
          ${rootPatterns
            .map(
              r => `
              <div class="root-pattern-card" style="padding:18px 20px;gap:11px;">
                <div class="row-meta" style="margin-bottom:2px;">
                  <span class="code-badge mono">${escapeHtml(r.id)}</span>
                  <span class="reason-text" style="font-size:14.5px;">${escapeHtml(r.subjects)}</span>
                </div>
                <div class="root-pattern-title" style="font-size:17.5px;">${escapeHtml(r.title)}</div>
                <div class="root-pattern-row" style="font-size:16px;">${formatInlineMd(r.habitFix)}</div>
                <div class="root-pattern-progress" style="font-size:15px;">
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

  const svgBust = encodeURIComponent(data.meta?.updatedAt || data.meta?.lastUpdated || '12.3');
  const weakRowsHtml = filteredWeaks
    .map(w => {
      const color = getSubjectColor(data, w.subjectId);
      const isResolved = w.status === 'resolved';
      const catLabel = w.category === 'habit' ? '解題習慣' : '核心觀念';
      return `
        <div class="weak-pair-row ${isResolved ? 'resolved' : ''}" style="--row-accent:${isResolved ? 'var(--primary)' : color};">
          <div>
            <div class="row-meta" style="margin-bottom:4px;">
              <span class="subj-tag" style="font-size:15.5px;">
                <span class="subj-dot" style="--dot-color:${color};"></span>
                ${escapeHtml(w.subject)}
              </span>
              <span class="drawer-badge ${w.category === 'habit' ? 'has-note' : ''}">${catLabel}</span>
            </div>
            <div class="weak-problem-title" style="font-size:18px;">${escapeHtml(w.unit)}</div>
          </div>

          <div>
            <div class="weak-fix-text" style="font-size:16.5px;">${formatInlineMd(w.tip)}</div>
            ${
              w.progressNote
                ? `<div class="weak-progress-note" style="font-size:15px;"><span class="win-dot">✓</span> ${escapeHtml(w.progressNote)}</div>`
                : ''
            }
          </div>

          <div style="display:flex;justify-content:flex-end;">
            ${
              isResolved
                ? '<span class="status-label status-verified">✓ 已結案</span>'
                : `<a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(w.subjectId)}&id=${escapeHtml(w.id)}" target="_blank" rel="noopener">
                    ${ICONS.printer} 列印圖解卡
                  </a>`
            }
          </div>
          ${
            !isResolved && w.diagram
              ? `<div class="weak-diagram-box">
                  <a href="./${escapeHtml(w.diagram)}?v=${svgBust}" target="_blank" rel="noopener" title="點圖放大檢視">
                    <img class="weak-diagram-img" src="./${escapeHtml(w.diagram)}?v=${svgBust}" alt="${escapeHtml(w.unit)} 觀念圖解" loading="lazy" />
                  </a>
                </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  return `
    <div class="module-stack">
      ${weeklyReportHtml}

      ${rootPatternsHtml}

      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <div class="filter-bar" role="group" aria-label="依科目篩選弱點">${filterHtml}</div>
        <div class="filter-bar" role="group" aria-label="依類型篩選">
          <button type="button" class="filter-pill ${catFilter === 'all' ? 'active' : ''}" data-weak-cat="all">全部</button>
          <button type="button" class="filter-pill ${catFilter === 'habit' ? 'active' : ''}" data-weak-cat="habit">解題習慣</button>
          <button type="button" class="filter-pill ${catFilter === 'concept' ? 'active' : ''}" data-weak-cat="concept">核心觀念</button>
        </div>
      </div>

      <section class="panel" aria-label="弱點補強清單">
        <div class="panel-head">
          <div class="panel-title">各科弱點與補強方法</div>
          <a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(filter)}" target="_blank" rel="noopener">
            ${ICONS.printer} 列印目前篩選清單
          </a>
        </div>
        <div>${weakRowsHtml}</div>
      </section>
    </div>
  `;
}
