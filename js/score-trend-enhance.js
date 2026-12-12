const PUBLIC_RAW_BASE = 'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main';

let cachedHistory = null;
let currentMeterView = 'ruler'; // 'ruler' | 'trend'
let userHasPickedSubject = false;
let initialSubjectSynced = false;

document.addEventListener(
  'click',
  ev => {
    if (ev.isTrusted && ev.target && ev.target.closest('[data-select-subject]')) {
      userHasPickedSubject = true;
    }
  },
  true
);

function syncInitialDefaultSubject() {
  if (initialSubjectSynced || userHasPickedSubject) return;
  const firstBtn = document.querySelector('[data-select-subject]');
  if (!firstBtn) return;
  initialSubjectSynced = true;
  const isAlreadyActive =
    firstBtn.classList.contains('is-active') ||
    firstBtn.classList.contains('active') ||
    firstBtn.getAttribute('aria-pressed') === 'true' ||
    firstBtn.getAttribute('aria-selected') === 'true';
  if (!isAlreadyActive) {
    queueMicrotask(() => {
      if (userHasPickedSubject) return;
      const targetBtn = document.querySelector('[data-select-subject]');
      if (
        targetBtn &&
        !targetBtn.classList.contains('is-active') &&
        !targetBtn.classList.contains('active')
      ) {
        targetBtn.click();
      }
    });
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadScoreHistory() {
  if (cachedHistory) return cachedHistory;
  const bust = Date.now();
  for (const url of [
    `${PUBLIC_RAW_BASE}/data/score_history.json?t=${bust}`,
    `./data/score_history.json?t=${bust}`
  ]) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        cachedHistory = await res.json();
        return cachedHistory;
      }
    } catch (_) {}
  }
  return null;
}

function buildTrendHtml(history) {
  const entries = Array.isArray(history?.entries) ? history.entries : [];
  if (!entries.length) {
    return `<div class="trend-empty">尚未累積每日分數紀錄，將於下次同步後顯示走勢圖。</div>`;
  }

  const baselineAvg = Number(history.baselineAvg || 82.39);
  const topBenchmarkAvg = Number(history.topBenchmarkAvg || 87.17);
  const top3TargetAvg = Number(history.top3TargetAvg || 90.0);

  const scores = entries.map(e => Number(e.predictedAvg || baselineAvg));
  const minVal = Math.floor(Math.min(...scores, baselineAvg, 81) - 1);
  const maxVal = Math.ceil(Math.max(...scores, top3TargetAvg, 91) + 1);
  const span = Math.max(1, maxVal - minVal);

  const W = 760;
  const H = 228;
  const padL = 52;
  const padR = 30;
  const padT = 28;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = i => (entries.length === 1 ? padL + plotW / 2 : padL + (i / (entries.length - 1)) * plotW);
  const yOf = val => padT + ((maxVal - val) / span) * plotH;

  const refLines = [
    { val: top3TargetAvg, label: `目標 ${top3TargetAvg.toFixed(1)}`, color: '#1D634C', dash: '5 4' },
    { val: topBenchmarkAvg, label: `頂標 ${topBenchmarkAvg.toFixed(1)}`, color: '#B45309', dash: '4 4' },
    { val: baselineAvg, label: `二段 ${baselineAvg.toFixed(1)}`, color: '#64748B', dash: '3 4' }
  ];

  const refLinesSvg = refLines
    .map(r => {
      const y = yOf(r.val).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${r.color}" stroke-width="1.2" stroke-dasharray="${r.dash}" opacity="0.65" />
        <text x="${padL - 6}" y="${Number(y) + 4}" text-anchor="end" font-size="11" font-weight="700" fill="${r.color}" class="mono">${r.val.toFixed(1)}</text>
        <text x="${W - padR}" y="${Number(y) - 4}" text-anchor="end" font-size="10.5" font-weight="700" fill="${r.color}" opacity="0.9">${escapeHtml(r.label)}</text>
      `;
    })
    .join('');

  const pts = entries.map((e, i) => ({
    x: Number(xOf(i).toFixed(1)),
    y: Number(yOf(Number(e.predictedAvg)).toFixed(1)),
    entry: e,
    idx: i
  }));

  const polylinePoints = pts.map(p => `${p.x},${p.y}`).join(' ');
  const areaPath =
    pts.length > 1
      ? `M ${pts[0].x},${H - padB} L ${pts.map(p => `${p.x},${p.y}`).join(' L ')} L ${pts[pts.length - 1].x},${H - padB} Z`
      : '';

  const nodesSvg = pts
    .map(p => {
      const d = Number(p.entry.delta || 0);
      const fill = d > 0 ? '#1D634C' : d < 0 ? '#B8432E' : '#475569';
      const shortDate = String(p.entry.date || '').slice(5).replace('-', '/');
      const isLast = p.idx === pts.length - 1;
      return `
        <g class="trend-hit-node" data-trend-idx="${p.idx}" tabindex="0" role="button" aria-label="${escapeHtml(shortDate)} 推估 ${Number(p.entry.predictedAvg).toFixed(1)} 分">
          <circle cx="${p.x}" cy="${p.y}" r="18" fill="transparent" />
          ${isLast ? `<circle cx="${p.x}" cy="${p.y}" r="9.5" fill="${fill}" opacity="0.16" />` : ''}
          <circle class="trend-dot" cx="${p.x}" cy="${p.y}" r="${isLast ? 6 : 5}" fill="${fill}" stroke="#FFFFFF" stroke-width="2.2" />
          <text x="${p.x}" y="${p.y - 11}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${fill}" class="mono">${Number(p.entry.predictedAvg).toFixed(1)}</text>
          <text x="${p.x}" y="${H - 10}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#475569" class="mono">${escapeHtml(shortDate)}</text>
        </g>
      `;
    })
    .join('');

  const latest = entries[entries.length - 1];
  const latestDelta = Number(latest?.delta || 0);
  const deltaCls = latestDelta > 0 ? 'is-up' : latestDelta < 0 ? 'is-down' : 'is-flat';
  const deltaTxt =
    latestDelta > 0 ? `▲ +${latestDelta.toFixed(1)}` : latestDelta < 0 ? `▼ ${latestDelta.toFixed(1)}` : '— 0.0';

  return `
    <div class="trend-chart-wrap">
      <div class="trend-summary-bar">
        <div class="trend-summary-left">
          <span class="trend-latest-label">最新推估</span>
          <strong class="trend-latest-val mono">${Number(latest.predictedAvg).toFixed(1)}</strong>
          <span class="trend-delta-pill mono ${deltaCls}">較前一日 ${deltaTxt}</span>
        </div>
        <div class="trend-summary-right">
          <span class="trend-legend-dot is-up"></span>上升
          <span class="trend-legend-dot is-down"></span>回落
          <span class="trend-hover-hint">滑鼠移至圓點查看變化原因</span>
        </div>
      </div>

      <div class="trend-chart-stage" id="trendChartStage">
        <svg class="trend-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="每日三段預測分數走勢折線圖">
          <defs>
            <linearGradient id="trendAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#1D634C" stop-opacity="0.18" />
              <stop offset="100%" stop-color="#1D634C" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#CBD5E1" stroke-width="1" />
          ${refLinesSvg}
          ${areaPath ? `<path d="${areaPath}" fill="url(#trendAreaGrad)" />` : ''}
          ${pts.length > 1 ? `<polyline fill="none" stroke="#1D634C" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" points="${polylinePoints}" />` : ''}
          ${nodesSvg}
        </svg>
        <div class="trend-tooltip" id="trendTooltip" hidden></div>
      </div>
    </div>
  `;
}

function bindTrendTooltip(container, history) {
  const stage = container.querySelector('#trendChartStage');
  const tooltip = container.querySelector('#trendTooltip');
  if (!stage || !tooltip) return;
  const entries = history?.entries || [];

  const showTip = nodeEl => {
    const idx = Number(nodeEl.dataset.trendIdx);
    const entry = entries[idx];
    if (!entry) return;
    const d = Number(entry.delta || 0);
    const dCls = d > 0 ? 'is-up' : d < 0 ? 'is-down' : 'is-flat';
    const dTxt = d > 0 ? `▲ +${d.toFixed(1)}` : d < 0 ? `▼ ${d.toFixed(1)}` : '— 0.0';
    const shortDate = String(entry.date || '').slice(5).replace('-', '/');
    const reasonsHtml = (entry.reasons || [])
      .map(r => {
        const icon = r.type === 'up' ? '▲' : r.type === 'down' ? '▼' : '•';
        const cls = r.type === 'up' ? 'is-up' : r.type === 'down' ? 'is-down' : 'is-neutral';
        return `<li class="trend-tip-reason ${cls}"><span class="trend-tip-icon">${icon}</span><span>${escapeHtml(r.text)}</span></li>`;
      })
      .join('');

    tooltip.innerHTML = `
      <div class="trend-tip-head">
        <span class="mono" style="font-weight:800;">${escapeHtml(shortDate)}${entry.weekday ? `（${escapeHtml(entry.weekday)}）` : ''}</span>
        <span class="trend-tip-score mono">${Number(entry.predictedAvg).toFixed(1)} 分</span>
        <span class="trend-delta-pill mono ${dCls}">${dTxt}</span>
      </div>
      ${entry.summary ? `<div class="trend-tip-summary">${escapeHtml(entry.summary)}</div>` : ''}
      ${reasonsHtml ? `<ul class="trend-tip-list">${reasonsHtml}</ul>` : ''}
    `;
    tooltip.hidden = false;

    const stageRect = stage.getBoundingClientRect();
    const dotEl = nodeEl.querySelector('.trend-dot') || nodeEl;
    const dotRect = dotEl.getBoundingClientRect();
    const tipW = Math.min(330, Math.max(220, stageRect.width - 16));
    let left = dotRect.left - stageRect.left + dotRect.width / 2 - tipW / 2;
    left = Math.max(8, Math.min(stageRect.width - tipW - 8, left));
    const dotY = dotRect.top - stageRect.top;

    tooltip.style.width = `${tipW}px`;
    tooltip.style.left = `${left}px`;
    if (dotY > 125) {
      tooltip.style.top = '';
      tooltip.style.bottom = `${Math.max(8, stageRect.height - dotY + 14)}px`;
    } else {
      tooltip.style.bottom = '';
      tooltip.style.top = `${dotY + 18}px`;
    }
  };

  stage.querySelectorAll('.trend-hit-node').forEach(nodeEl => {
    nodeEl.addEventListener('mouseenter', () => showTip(nodeEl));
    nodeEl.addEventListener('focus', () => showTip(nodeEl));
    nodeEl.addEventListener('click', ev => {
      ev.stopPropagation();
      showTip(nodeEl);
    });
  });

  stage.addEventListener('mouseleave', () => {
    tooltip.hidden = true;
  });

  stage.addEventListener('click', () => {
    tooltip.hidden = true;
  });
}

async function enhanceHeroMeter() {
  const card = document.querySelector('.meter-hero-card');
  if (!card || card.dataset.trendEnhanced === '1') return;
  card.dataset.trendEnhanced = '1';

  const rawHistory = await loadScoreHistory();
  const history = rawHistory ? { ...rawHistory, entries: (rawHistory.entries || []).map(e => ({ ...e })) } : null;
  const entries = history?.entries || [];

  // Lock latest trend node to the exact live predictedAvg rendered on the ruler so both views never diverge
  const liveScoreEl = card.querySelector('.meter-hero-cell.is-mid .meter-hero-val');
  const liveScoreMatch = liveScoreEl ? String(liveScoreEl.textContent || '').match(/\d+(?:\.\d+)?/) : null;
  if (liveScoreMatch && entries.length) {
    const liveVal = Number(Number(liveScoreMatch[0]).toFixed(1));
    const lastEntry = entries[entries.length - 1];
    if (Number.isFinite(liveVal) && Number(lastEntry.predictedAvg) !== liveVal) {
      lastEntry.predictedAvg = liveVal;
      if (entries.length >= 2) {
        lastEntry.delta = Number((liveVal - Number(entries[entries.length - 2].predictedAvg)).toFixed(1));
      }
    }
  }

  const latest = entries.length ? entries[entries.length - 1] : null;
  const latestDelta = latest ? Number(latest.delta || 0) : 0;
  const badgeHtml = latest
    ? `<span class="trend-delta-pill mono ${latestDelta > 0 ? 'is-up' : latestDelta < 0 ? 'is-down' : 'is-flat'}">${
        latestDelta > 0 ? `最新 ▲ +${latestDelta.toFixed(1)}` : latestDelta < 0 ? `最新 ▼ ${latestDelta.toFixed(1)}` : '最新持平'
      }</span>`
    : '';

  const rulerWrap = document.createElement('div');
  rulerWrap.className = 'meter-ruler-pane';
  while (card.firstChild) {
    rulerWrap.appendChild(card.firstChild);
  }

  const head = document.createElement('div');
  head.className = 'meter-hero-head';
  head.innerHTML = `
    <div class="meter-hero-title-group">
      <span class="meter-hero-kicker">三段整體落點追蹤</span>
      ${badgeHtml}
    </div>
    <div class="meter-view-toggle" role="tablist" aria-label="落點檢視切換">
      <button type="button" role="tab" class="meter-toggle-btn" data-meter-view="ruler">90 目標差距</button>
      <button type="button" role="tab" class="meter-toggle-btn" data-meter-view="trend">每日漲跌走勢</button>
    </div>
  `;

  const trendWrap = document.createElement('div');
  trendWrap.className = 'meter-trend-pane';
  trendWrap.innerHTML = buildTrendHtml(history);

  card.appendChild(head);
  card.appendChild(rulerWrap);
  card.appendChild(trendWrap);

  const applyView = view => {
    currentMeterView = view === 'trend' ? 'trend' : 'ruler';
    rulerWrap.hidden = currentMeterView !== 'ruler';
    trendWrap.hidden = currentMeterView !== 'trend';
    head.querySelectorAll('[data-meter-view]').forEach(btn => {
      const active = btn.dataset.meterView === currentMeterView;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  };

  head.querySelectorAll('[data-meter-view]').forEach(btn => {
    btn.addEventListener('click', () => applyView(btn.dataset.meterView));
  });

  bindTrendTooltip(trendWrap, history);
  applyView(currentMeterView);
}

function enhanceChangelogModal() {
  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list || list.dataset.v127Added === '1') return;
  list.dataset.v127Added = '1';

  const entry125 = document.createElement('div');
  entry125.className = 'changelog-entry';
  entry125.innerHTML = `
    <div class="changelog-ver"><span class="code-badge mono">v12.5</span> 2026/12/12 — 整體水位「90 目標差距／每日漲跌走勢」切換 Toggle 與 Hover 變化原因</div>
    <ul>
      <li><strong>每日預測分數歷史歸檔</strong>：新增 <code>data/score_history.json</code>，逐日記錄三段推估平均、單日漲跌（<code>delta</code>）與具體變化原因。</li>
      <li><strong>雙視角切換 Toggle</strong>：「七科水位」頂部主卡新增 <code>90 目標差距</code> ／ <code>每日漲跌走勢</code> 切換開關，保留原有 90 分目標刻度尺，切換後即呈現互動式每日折線圖與目標／頂標／二段參考線。</li>
      <li><strong>Hover 變化原因提示</strong>：滑鼠移至（或手機點擊）折線圖上任一日期圓點，立即浮出當日推估分數、單日漲跌與逐條變化原因。</li>
    </ul>
  `;
  list.insertBefore(entry125, list.firstChild);

  const entry126 = document.createElement('div');
  entry126.className = 'changelog-entry';
  entry126.innerHTML = `
    <div class="changelog-ver"><span class="code-badge mono">v12.6</span> 2026/12/12 — 統一推估計分引擎（方案 C：加分大方、扣分嚴格）與雙視角 100% 同步</div>
    <ul>
      <li><strong>統一即時公式（方案 C）</strong>：升級 <code>js/utils.js</code> 的 <code>computeExamReadiness()</code>，納入「隨身單過關動能」與「週考高於二段正向加分」（12/11 理化週考 92 分正式計入），同時嚴格保留所有逾期未交任務與待重算隨身單扣分（不隨時間經過自動免除）。</li>
      <li><strong>雙視角分數 100% 一致</strong>：以同一公式重算 <code>data/score_history.json</code> 每日軌跡，並於前端即時鎖定折線圖最新點位與「90 目標差距」刻度尺分數，杜絕兩邊數字落差。</li>
    </ul>
  `;
  list.insertBefore(entry126, list.firstChild);

  const entry127 = document.createElement('div');
  entry127.className = 'changelog-entry';
  entry127.innerHTML = `
    <div class="changelog-ver"><span class="code-badge mono">v12.7</span> 2026/12/12 — 七科預測頁左右預設科目同步對齊</div>
    <ul>
      <li><strong>修正左右預設科目不一致</strong>：首次進入「七科預測」頁時，右側明細面板自動對齊左側排行第一條科目（不再寫死預設理化），確保左右兩邊預設選取永遠一致。</li>
    </ul>
  `;
  list.insertBefore(entry127, list.firstChild);
}

function runEnhancements() {
  syncInitialDefaultSubject();
  enhanceHeroMeter();
  enhanceChangelogModal();
}

const appRoot = document.getElementById('app');
if (appRoot) {
  const observer = new MutationObserver(() => runEnhancements());
  observer.observe(appRoot, { childList: true, subtree: true });
  runEnhancements();
}
