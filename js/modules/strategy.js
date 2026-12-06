import {
  escapeHtml,
  formatInlineMd,
  getSubjectColor,
  getLocalUploads,
  allSubmissionsMerged,
  computeRollingTasks,
  computeExamReadiness
} from '../utils.js?v=10.0';

export function renderStrategyModule(data) {
  const st = data.strategy || {};
  const milestones = Array.isArray(st.milestones) ? st.milestones : [];
  const allocations = Array.isArray(st.allocations) ? st.allocations : [];
  const gaps = Array.isArray(st.subjectGaps) ? st.subjectGaps : [];

  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const exam = computeExamReadiness(data, rolling, localUploads);
  const allSubs = allSubmissionsMerged(data);
  const topGapSubjects = [...exam.subjectCards]
    .sort((a, b) => b.scoreGap * b.weight - a.scoreGap * a.weight)
    .slice(0, 3);
  const recentWins = allSubs.filter(s => s.feedback).slice(0, 3);

  const heroHtml = `
    <section class="exam-hero-grid" aria-label="段考總進度核心指標">
      <div class="hero-card">
        <div class="hero-card-label">目前進度走到哪</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">${exam.overallPct}%</span>
          <span class="hero-card-unit">三段全範圍</span>
        </div>
        <div class="progress-track" style="margin:10px 0 12px;">
          <div class="progress-fill" style="width:${exam.overallPct}%;"></div>
        </div>
        <div class="hero-card-detail">
          已完成 <strong>${exam.doneUnits}</strong> 單元、進行中 <strong>${exam.inProgressUnits}</strong> 單元，還有 <strong>${exam.notStartedUnits}</strong> 單元未開始（共 ${exam.totalUnits} 單元）。
        </div>
      </div>

      <div class="hero-card">
        <div class="hero-card-label">離段考目標還差多少</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">+${exam.gapToTop3.toFixed(1)}</span>
          <span class="hero-card-unit">分（二段 ${exam.baselineAvg.toFixed(1)} ➔ 目標 ${exam.top3TargetAvg.toFixed(0)}）</span>
        </div>
        <div class="hero-gap-bar">
          <span>先跨過頂標 ${exam.topBenchmarkAvg.toFixed(1)} 只差 <strong>+${exam.gapToTopBenchmark.toFixed(1)} 分</strong></span>
        </div>
        <div class="hero-card-detail">
          主要從這三科追回：${topGapSubjects
            .map(s => `<strong>${escapeHtml(s.name)}</strong> (+${s.scoreGap})`)
            .join('、')}。
        </div>
      </div>

      <div class="hero-card is-progress">
        <div class="hero-card-label">我最近的進步程度</div>
        <div class="hero-card-main">
          <span class="hero-big-num mono">${exam.doneTasksCount}</span>
          <span class="hero-card-unit">項進度過關 ／ 已批改 ${exam.gradedSubsCount} 份作答</span>
        </div>
        <div class="hero-win-list">
          ${
            recentWins.length
              ? recentWins
                  .map(
                    w => `<div class="hero-win-item">
                      <span class="win-dot">✓</span>
                      <span><strong>${escapeHtml(w.subjectName || w.subjectId)}</strong>：${escapeHtml(w.feedback)}</span>
                    </div>`
                  )
                  .join('')
              : `<div class="hero-card-detail">上傳講義或考卷作答後，這裡會累積你的每一次進步紀錄。</div>`
          }
        </div>
      </div>
    </section>
  `;

  const milestoneHtml = milestones
    .map(
      (m, idx) => `
      <div class="milestone-box ${idx === milestones.length - 1 ? 'target' : ''}">
        <div class="milestone-label">${escapeHtml(m.label)}</div>
        <div class="milestone-val mono">${escapeHtml(m.value)}</div>
        <div class="milestone-note">${escapeHtml(m.note)}</div>
      </div>
    `
    )
    .join('');

  const allocRowsHtml = allocations
    .map(a => {
      const pctNum = parseInt(String(a.share || '0').replace(/[^0-9]/g, ''), 10) || 10;
      return `
        <div class="alloc-row">
          <div>
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:15.5px;">
              <span>${escapeHtml(a.label)}</span>
              <span class="mono" style="color:var(--primary);">${escapeHtml(a.share)}</span>
            </div>
            <div class="alloc-bar-track">
              <div class="alloc-bar-fill" style="width:${Math.min(100, pctNum * 2)}%;"></div>
            </div>
          </div>
          <div style="font-size:15.5px;color:var(--ink-body);line-height:1.6;">
            ${formatInlineMd(a.reason)}
          </div>
          <div class="mono" style="text-align:right;font-weight:700;color:var(--primary-hover);font-size:15.5px;">
            ${escapeHtml(a.gain)}
          </div>
        </div>
      `;
    })
    .join('');

  const gapRowsHtml = gaps
    .map(g => {
      const color = getSubjectColor(data, g.subjectId);
      const dropText = g.drop < 0 ? `段考比週考少 ${Math.abs(g.drop)} 分` : `比週考高 ${g.drop} 分`;
      return `
        <tr>
          <td style="white-space:nowrap;">
            <span class="subj-tag">
              <span class="subj-dot" style="--dot-color:${color};"></span>
              ${escapeHtml(g.subject)}
            </span>
            <span class="mono" style="font-size:13px;color:var(--ink-muted);margin-left:4px;">×${g.weight}</span>
          </td>
          <td class="mono" style="white-space:nowrap;">
            <div style="font-weight:700;">二段 ${g.exam2} ➔ 目標 ${g.target}</div>
            <div style="font-size:13px;color:var(--ink-muted);">平時週考 ${g.weeklyAvg}（${dropText}）</div>
          </td>
          <td>
            <div style="font-size:15px;color:var(--ink);margin-bottom:4px;"><strong>卡在哪：</strong>${escapeHtml(g.diagnosis)}</div>
            <div style="font-size:15px;color:var(--primary-hover);"><strong>怎麼救：</strong>${escapeHtml(g.action)}</div>
          </td>
          <td style="text-align:right;white-space:nowrap;">
            <div class="mono" style="font-weight:700;color:var(--primary);margin-bottom:6px;">${escapeHtml(g.weightedGain)}</div>
            ${
              g.subjectId
                ? `<button type="button" class="btn btn-subtle btn-sm" data-jump-weakness="${escapeHtml(g.subjectId)}">看弱點</button>`
                : ''
            }
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="module-stack">
      ${heroHtml}

      <div class="desktop-split-strategy">
        <section class="panel" aria-label="三段提分總方向">
          <div class="panel-head">
            <div class="panel-title">${escapeHtml(st.headline || '三段提分策略')}</div>
          </div>
          <div class="panel-body">
            <div class="milestone-grid">${milestoneHtml}</div>
            <p class="strategy-prose">${formatInlineMd(st.coreInsight || '')}</p>
            ${st.latestNote ? `<div class="strategy-note-bar">${formatInlineMd(st.latestNote)}</div>` : ''}
          </div>
        </section>

        <section class="panel" aria-label="讀書時間分配">
          <div class="panel-head">
            <div>
              <div class="panel-title">這階段讀書時間怎麼分</div>
              <div class="panel-sub">按「科目權數 × 可追回分數」決定先後順序，不平均撒網。</div>
            </div>
          </div>
          <div>${allocRowsHtml}</div>
        </section>
      </div>

      <section class="panel" aria-label="七科分數落差與做法">
        <div class="panel-head">
          <div>
            <div class="panel-title">七科「平時週考 vs 二段段考」落差與拿分重點</div>
            <div class="panel-sub">全校 353 人，總加權平均跨過 87.2 就能進頂標，推進到 90 分就能站穩班排前 3。</div>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table class="schedule-table">
            <thead>
              <tr>
                <th>科目（權數）</th>
                <th>分數目標</th>
                <th>掉分原因與這次做法</th>
                <th style="text-align:right;">加權進帳</th>
              </tr>
            </thead>
            <tbody>${gapRowsHtml}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}
