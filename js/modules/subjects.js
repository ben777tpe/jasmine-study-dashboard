import {
  ICONS,
  escapeHtml,
  getLocalUploads,
  allSubmissionsMerged,
  computeRollingTasks,
  computeExamReadiness,
  unitPct,
  renderDualReviewHtml
} from '../utils.js?v=12.24';

function scoreToPct(score) {
  return Math.max(4, Math.min(100, ((Number(score) - 60) / 40) * 100));
}

export function renderSubjectsModule(data, state) {
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const exam = computeExamReadiness(data, rolling, localUploads);
  const allUploads = allSubmissionsMerged(data);

  const selectedId =
    state.selectedSubjectId || (exam.subjectCards[0] && exam.subjectCards[0].id) || 'science';
  const currentSubj =
    exam.subjectCards.find(s => s.id === selectedId) || exam.subjectCards[0];
  const historyTab = state.historyTab || 'units';

  const overallBarPct = scoreToPct(exam.predictedAvg);
  const overallBasePct = scoreToPct(exam.baselineAvg);
  const overallTargetPct = scoreToPct(exam.top3TargetAvg);

  const heroMeterHtml = `
    <section class="meter-hero-card" aria-label="三段整體分數水位">
      <div class="meter-hero-cols">
        <div class="meter-hero-cell">
          <div class="meter-hero-label">二段基準平均</div>
          <div class="meter-hero-val mono">${exam.baselineAvg.toFixed(1)}</div>
        </div>
        <div class="meter-hero-cell is-mid">
          <div class="meter-hero-label" style="color:${exam.gainAvgSoFar < 0 ? 'var(--alert)' : 'var(--primary)'};">
            目前三段推估平均${exam.gainAvgSoFar !== 0 ? `（${exam.gainAvgSoFar > 0 ? '+' : ''}${exam.gainAvgSoFar.toFixed(1)} 分）` : ''}
          </div>
          <div class="meter-hero-val mono" style="${exam.gainAvgSoFar < 0 ? 'color:var(--alert);' : ''}">${exam.predictedAvg.toFixed(1)}</div>
        </div>
        <div class="meter-hero-cell">
          <div class="meter-hero-label">目標：班排前 5（加權約 90｜各科踩穩頂標）</div>
          <div class="meter-hero-val mono">${exam.top3TargetAvg.toFixed(1)} <span style="font-size:17px;font-weight:700;color:var(--ink-muted);">（還差 +${exam.gapToTop3.toFixed(1)}）</span></div>
        </div>
      </div>

      <div class="meter-scale-track">
        <div class="meter-scale-base" style="width:${overallBasePct}%;background:var(--primary);"></div>
        <div class="meter-scale-fill" style="width:${overallBarPct}%;"></div>
        <div class="meter-target-flag" style="left:${overallTargetPct}%;" title="目標 ${exam.top3TargetAvg}"></div>
      </div>
      <div class="meter-scale-labels mono">
        <span>二段 ${exam.baselineAvg.toFixed(1)}</span>
        <span style="color:var(--primary);">推估 ${exam.predictedAvg.toFixed(1)}</span>
        <span>頂標 ${exam.topBenchmarkAvg.toFixed(1)}</span>
        <span>前 5 目標 ${exam.top3TargetAvg.toFixed(1)}</span>
      </div>
    </section>
  `;

  const meterRowsHtml = exam.subjectCards
    .map(s => {
      const isSelected = s.id === currentSubj.id;
      const baseP = scoreToPct(s.prevScore);
      const estP = scoreToPct(s.estimatedScore);
      const tgtP = scoreToPct(s.targetScore);
      const barColor = s.isNegative ? 'var(--alert)' : s.accent;
      return `
        <button type="button"
          class="subj-meter-row ${s.isNegative ? 'is-warning' : ''} ${isSelected ? 'is-active' : ''}"
          style="--row-accent:${barColor};"
          data-select-subject="${escapeHtml(s.id)}">
          <div class="subj-meter-top">
            <div class="subj-tag" style="font-size:17.5px;">
              <span class="subj-dot" style="--dot-color:${barColor};"></span>
              <span>${escapeHtml(s.name)}</span>
              <span class="code-badge mono">×${s.weight}</span>
              ${
                s.isNegative
                  ? `<span class="loss-pill mono">${s.gainSoFar.toFixed(1)} 分・需優先補救</span>`
                  : s.gainSoFar > 0
                    ? `<span class="gain-pill mono">+${s.gainSoFar.toFixed(1)} 分</span>`
                    : ''
              }
            </div>
            <div class="mono" style="font-size:15.5px;font-weight:700;color:var(--ink);">
              <span style="color:var(--ink-muted);">二段 ${s.prevScore} ➔</span>
              <span style="color:${barColor};"> 推估 ${s.estimatedScore.toFixed(1)}</span>
              <span style="color:var(--ink-muted);"> / 目標 ${s.targetScore}（差 ${s.remainingGap.toFixed(1)}）</span>
            </div>
          </div>

          <div class="meter-scale-track" style="height:11px;margin-top:11px;">
            <div class="meter-scale-base" style="width:${baseP}%;background:${barColor};"></div>
            <div class="meter-scale-fill" style="width:${estP}%;background:${barColor};"></div>
            <div class="meter-target-flag" style="left:${tgtP}%;" title="目標 ${s.targetScore}"></div>
          </div>

          ${
            s.penaltyReasons && s.penaltyReasons.length
              ? `<div class="penalty-reason-line">扣分原因：${escapeHtml(s.penaltyReasons.join('；'))}</div>`
              : ''
          }

          <div class="subj-meter-foot">
            <span>${escapeHtml(s.oneLineFocus)}</span>
            <span class="mono" style="font-weight:700;color:${barColor};">進度 ${s.pct}%</span>
          </div>
        </button>
      `;
    })
    .join('');

  const svgBust = encodeURIComponent(data.meta?.updatedAt || data.meta?.lastUpdated || '12.3');
  const subjActiveDiagrams = (data.weaknesses || []).filter(
    w => w.subjectId === currentSubj.id && w.status !== 'resolved' && w.diagram
  );
  const subjDiagramsHtml = subjActiveDiagrams.length
    ? `
      <div class="subj-svg-strip">
        ${subjActiveDiagrams
          .map(
            d => `
            <div class="inline-svg-card">
              <div class="inline-svg-card-head">
                <strong>${escapeHtml(d.unit)}</strong>
                <a class="techo-diagram-link" href="./${escapeHtml(d.diagram)}?v=${svgBust}" target="_blank" rel="noopener">放大檢視 ↗</a>
              </div>
              <a href="./${escapeHtml(d.diagram)}?v=${svgBust}" target="_blank" rel="noopener">
                <img class="weak-diagram-img" src="./${escapeHtml(d.diagram)}?v=${svgBust}" alt="${escapeHtml(d.unit)} 觀念圖解" loading="lazy" />
              </a>
            </div>
          `
          )
          .join('')}
      </div>
    `
    : '';

  const unitsHtml = currentSubj.units.length
    ? currentSubj.units
        .map(u => {
          const pct = unitPct(u);
          return `
            <div class="unit-row">
              <div class="unit-top">
                <div class="unit-heading">
                  <span class="code-badge mono">${escapeHtml(u.code)}</span>
                  <span class="unit-name">${escapeHtml(u.title)}</span>
                </div>
                <div class="row-actions">
                  <div class="stage-inline">
                    <span class="stage-tag ${u.stages?.concept ? 'done' : ''}">${u.stages?.concept ? '✓ ' : ''}觀念</span>
                    <span class="stage-tag ${u.stages?.practice ? 'done' : ''}">${u.stages?.practice ? '✓ ' : ''}實作</span>
                    <span class="stage-tag ${u.stages?.explain ? 'done' : ''}">${u.stages?.explain ? '✓ ' : ''}錯題</span>
                  </div>
                  <span class="mono" style="font-weight:800;min-width:44px;text-align:right;color:${currentSubj.accent};">${pct}%</span>
                </div>
              </div>
              <div class="unit-notes-grid">
                <div class="unit-note-box" style="font-size:15.5px;">
                  <div class="note-box-label">重點</div>
                  <div>${escapeHtml(u.concepts)}</div>
                </div>
                <div class="unit-note-box trap" style="font-size:15.5px;">
                  <div class="note-box-label">陷阱</div>
                  <div>${escapeHtml(u.traps)}</div>
                </div>
              </div>
              <div class="unit-evidence-bar" style="font-size:14.5px;">${escapeHtml(u.evidence)}</div>
            </div>
          `;
        })
        .join('')
    : '<div class="panel-body" style="color:var(--ink-muted);">目前尚未建立此科單元明細。</div>';

  const subjUploads = allUploads.filter(item => item.subjectId === currentSubj.id);
  const historyHtml = `
    ${
      subjUploads.length
        ? subjUploads
            .map(
              item => `
            <div class="review-item" style="--row-accent:${currentSubj.accent};">
              <div class="review-item-head">
                <div>
                  <div class="row-meta" style="margin-bottom:4px;">
                    <span class="reason-text mono">${escapeHtml((item.uploadedAt || item.date || '').replace('T', ' ').slice(0, 16))}</span>
                  </div>
                  <div class="row-title" style="margin-bottom:0;">${escapeHtml(item.target)}</div>
                </div>
              </div>
              ${renderDualReviewHtml(item.feedback, item.conceptCorrection)}
            </div>
          `
            )
            .join('')
        : '<div class="panel-body" style="color:var(--ink-muted);font-size:16px;">這科還沒有已上傳的批改紀錄。</div>'
    }
    ${
      currentSubj.logs.length
        ? currentSubj.logs
            .map(
              l => `
            <div class="action-row" style="--row-accent:${currentSubj.accent};">
              <div>
                <div class="row-meta">
                  <span class="mono" style="font-weight:700;">${escapeHtml(l.date.slice(5).replace('-', '/'))} (${escapeHtml(l.weekday)})</span>
                  ${l.quiz ? `<span class="reason-urgent">測驗：${escapeHtml(l.quiz)}</span>` : ''}
                </div>
                <div class="row-title" style="margin-bottom:0;font-size:16.5px;">${escapeHtml(l.content)}</div>
              </div>
            </div>
          `
            )
            .join('')
        : ''
    }
  `;

  return `
    <div class="module-stack">
      ${heroMeterHtml}

      <div class="desktop-split-exam">
        <section class="panel" aria-label="七科分數水位列表">
          <div class="panel-head">
            <div class="panel-title">七科預測水位</div>
          </div>
          <div>${meterRowsHtml}</div>
        </section>

        <section class="panel" aria-label="${escapeHtml(currentSubj.name)}單元明細">
          <div class="panel-head" style="border-top:4px solid ${currentSubj.accent};">
            <div class="panel-title">
              ${escapeHtml(currentSubj.name)}
              <span class="mono" style="font-size:15.5px;color:${currentSubj.accent};margin-left:8px;">
                推估 ${currentSubj.estimatedScore.toFixed(1)} / 目標 ${currentSubj.targetScore}
              </span>
            </div>
            <div class="row-actions">
              ${
                currentSubj.nextQuiz
                  ? `<button type="button" class="btn btn-subtle btn-sm" data-open-quiz="${escapeHtml(currentSubj.nextQuiz.id)}">看下次週考 →</button>`
                  : ''
              }
              <a class="btn btn-subtle btn-sm" href="./print-weakness.html?subject=${escapeHtml(currentSubj.id)}" target="_blank" rel="noopener">
                ${ICONS.printer} 列印本科弱點
              </a>
            </div>
          </div>

          <div class="subtab-bar">
            <button type="button" class="filter-pill ${historyTab === 'units' ? 'active' : ''}" data-history-tab="units">
              單元進度 (${currentSubj.doneUnits}/${currentSubj.units.length})
            </button>
            <button type="button" class="filter-pill ${historyTab === 'uploads' ? 'active' : ''}" data-history-tab="uploads">
              已交批改與聯絡簿 (${subjUploads.length})
            </button>
          </div>

          <div>${historyTab === 'units' ? `${subjDiagramsHtml}${unitsHtml}` : historyHtml}</div>
        </section>
      </div>
    </div>
  `;
}
