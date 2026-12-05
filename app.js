const STORAGE_KEY = 'jasmine_study_dashboard_v2';
let state = null;
let sciFilter = 'all';
let logFilter = 'all';

function mountShell() {
  document.getElementById('app').innerHTML = `
  <div class="container">
    <header class="topbar">
      <div>
        <div class="brand-eyebrow">JASMINE</div>
        <h1 class="brand-title">三段學習進度與每日頁數任務</h1>
      </div>
      <div class="topbar-actions">
        <span class="loop-badge mono" id="countdownBadge">距三段 -- 天</span>
        <button class="icon-btn" id="btnExport">⬇ 匯出</button>
        <button class="icon-btn" id="btnImport">⬆ 匯入</button>
        <input type="file" id="importFile" accept=".json" style="display:none" />
      </div>
    </header>

    <div class="loop-banner">
      <div class="loop-banner-text" id="bannerText">📌 載入今日任務中...</div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">每日頁數任務</div>
          <div class="kpi-value mono" style="color:var(--emerald)" id="kpiPlanPct">0%</div>
          <div class="kpi-sub" id="kpiPlanSub">0 / 15 天完成</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringPlan" cx="32" cy="32" r="26" stroke="var(--emerald)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">理化 Ch5–Ch6</div>
          <div class="kpi-value mono" style="color:var(--cobalt)" id="kpiSciPct">0%</div>
          <div class="kpi-sub" id="kpiSciSub">0 / 9 單元完成</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringSci" cx="32" cy="32" r="26" stroke="var(--cobalt)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">常錯考點解決率</div>
          <div class="kpi-value mono" style="color:var(--coral)" id="kpiWeakPct">0%</div>
          <div class="kpi-sub" id="kpiWeakSub">已掌握 0 / 5 項</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringWeak" cx="32" cy="32" r="26" stroke="var(--coral)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">預估加權平均</div>
          <div class="kpi-value mono" style="color:var(--amber)" id="kpiTargetVal">82.39</div>
          <div class="kpi-sub">前標 84.78 / 頂標 87.17</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringTarget" cx="32" cy="32" r="26" stroke="var(--amber)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
    </section>

    <nav class="nav-tabs" role="tablist">
      <button class="tab-btn active" data-tab="plan">📅 每日頁數任務 <span class="tab-count mono" id="tabPlanCount">0/15</span></button>
      <button class="tab-btn" data-tab="science">🔬 理化 Ch5–Ch6 <span class="tab-count mono" id="tabSciCount">0/9</span></button>
      <button class="tab-btn" data-tab="weakness">⚠️ 常錯考點 <span class="tab-count mono" id="tabWeakCount">0/5</span></button>
      <button class="tab-btn" data-tab="logs">📓 課堂與小考 <span class="tab-count mono" id="tabLogCount">0/14</span></button>
      <button class="tab-btn" data-tab="overview">📊 各科目標</button>
    </nav>

    <section class="panel active" id="panel-plan">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">每日指定教材與頁數（自修講義 ＋ 進階講義）</h2>
        </div>
        <div class="log-list" id="planList"></div>
      </div>
    </section>

    <section class="panel" id="panel-science">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">理化 Ch5 溫度與熱 ＋ Ch6 物質的基本結構</h2>
        </div>
        <div class="filter-row" id="sciFilters">
          <button class="chip active" data-filter="all">全部 9 單元</button>
          <button class="chip" data-filter="Ch5">Ch5 溫度與熱</button>
          <button class="chip" data-filter="Ch6">Ch6 物質的基本結構</button>
          <button class="chip" data-filter="todo">未完成</button>
        </div>
        <div class="unit-list" id="unitList"></div>
      </div>
    </section>

    <section class="panel" id="panel-weakness">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">常錯考點與正確記法</h2>
        </div>
        <div class="weak-grid" id="weakGrid"></div>
        <div style="margin-top:20px;padding-top:16px;border-top:1px dashed var(--border);">
          <h3 style="font-size:16px;font-weight:800;margin-bottom:8px;">➕ 新增錯題考點</h3>
          <div class="form-grid">
            <input class="input" id="newWeakUnit" placeholder="科目與單元（例：理化 5-2 比熱）" />
            <input class="input" id="newWeakCat" placeholder="錯因分類（例：單位換算 / 圖表判讀）" />
          </div>
          <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;">
            <input class="input" style="flex:1;min-width:220px;" id="newWeakTip" placeholder="正確觀念或解題步驟..." />
            <button class="primary-btn" id="btnAddWeak">新增</button>
          </div>
        </div>
      </div>
    </section>

    <section class="panel" id="panel-logs">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">每日課堂進度與小考範圍</h2>
        </div>
        <div class="filter-row" id="logFilters">
          <button class="chip active" data-filter="all">全部</button>
          <button class="chip" data-filter="理化">理化</button>
          <button class="chip" data-filter="國文">國文</button>
          <button class="chip" data-filter="英文">英文</button>
          <button class="chip" data-filter="數學">數學</button>
        </div>
        <div class="log-list" id="logList"></div>
      </div>
    </section>

    <section class="panel" id="panel-overview">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">段考分數目標對照</h2>
        </div>
        <div class="trajectory-box">
          <div class="traj-steps">
            <div class="traj-step">
              <span class="traj-tag" style="background:#E8E2D8;color:var(--ink);">二段加權</span>
              <div class="mono" style="font-weight:800;">82.39</div>
              <div style="color:var(--ink-muted);margin-top:4px;">均標 79.00 ｜ 距前標差 2.39 分</div>
            </div>
            <div class="traj-step highlight">
              <span class="traj-tag" style="background:var(--emerald);color:#FFF;">目標一：前標</span>
              <div class="mono" style="font-weight:800;color:var(--emerald-dark);">85.22</div>
              <div style="color:var(--emerald-dark);margin-top:4px;">理化 87 (+1.74) ＋ 國文 86 (+1.09)</div>
            </div>
            <div class="traj-step">
              <span class="traj-tag" style="background:var(--amber-tint);color:var(--amber);">目標二：頂標</span>
              <div class="mono" style="font-weight:800;color:var(--amber);">87.17+</div>
              <div style="color:var(--ink-muted);margin-top:4px;">英語 92 (+0.87) ＋ 社會合計 +24 分</div>
            </div>
          </div>
        </div>
        <div class="subjects-grid" id="subjectsGrid"></div>
      </div>

      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">學習筆記與留言</h2>
        </div>
        <div id="checkinList"></div>
        <div class="form-grid">
          <input class="input" id="ciJasmine" placeholder="Jasmine：今天完成了什麼／哪題搞懂了..." />
          <input class="input" id="ciParent" placeholder="爸爸 / 媽媽：留言..." />
        </div>
        <div style="margin-top:10px;text-align:right;">
          <button class="primary-btn" id="btnAddCheckin">送出紀錄</button>
        </div>
      </div>
    </section>
  </div>
  <div class="toast" id="toast">已儲存</div>`;
}

async function init() {
  mountShell();
  const res = await fetch('./data.json', { cache: 'no-store' });
  const remoteData = await res.json();
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try { state = JSON.parse(saved); } catch (e) { state = structuredClone(remoteData); }
  } else {
    state = structuredClone(remoteData);
  }
  bindStaticEvents();
  renderAll();
}

function bindStaticEvents() {
  document.getElementById('btnExport').addEventListener('click', exportProgress);
  document.getElementById('btnImport').addEventListener('click', () => document.getElementById('importFile').click());
  document.getElementById('importFile').addEventListener('change', importProgress);
  document.getElementById('btnAddCheckin').addEventListener('click', addCheckin);
  document.getElementById('btnAddWeak').addEventListener('click', addWeakness);

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab, btn));
  });
  document.querySelectorAll('#sciFilters .chip').forEach(btn => {
    btn.addEventListener('click', () => setSciFilter(btn.dataset.filter, btn));
  });
  document.querySelectorAll('#logFilters .chip').forEach(btn => {
    btn.addEventListener('click', () => setLogFilter(btn.dataset.filter, btn));
  });

  document.getElementById('planList').addEventListener('change', e => {
    const cb = e.target.closest('.plan-check');
    if (cb) togglePlan(cb.dataset.plan);
  });
  document.getElementById('unitList').addEventListener('click', e => {
    const btn = e.target.closest('.stage-btn');
    if (btn) toggleStage(btn.dataset.unit, btn.dataset.stage);
  });
  document.getElementById('weakGrid').addEventListener('click', e => {
    const btn = e.target.closest('.resolve-btn');
    if (btn) toggleWeakness(btn.dataset.weak);
  });
  document.getElementById('logList').addEventListener('change', e => {
    const cb = e.target.closest('.log-check');
    if (cb) toggleLog(cb.dataset.log);
  });
}

function saveState(msg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderAll();
  if (msg) showToast(msg);
}

function showToast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2000);
}

function unitPct(u) {
  return (u.stages.concept ? 30 : 0) + (u.stages.practice ? 40 : 0) + (u.stages.explain ? 30 : 0);
}

function setRing(id, pct) {
  const c = 163.36;
  const offset = c - (c * Math.max(0, Math.min(100, pct)) / 100);
  document.getElementById(id).style.strokeDashoffset = offset;
}

function renderAll() {
  const planTotal = state.dailyPlan.length;
  const planDone = state.dailyPlan.filter(p => p.done).length;
  const planPct = planTotal ? Math.round((planDone / planTotal) * 100) : 0;
  document.getElementById('kpiPlanPct').textContent = planPct + '%';
  document.getElementById('kpiPlanSub').textContent = `${planDone} / ${planTotal} 天完成`;
  document.getElementById('tabPlanCount').textContent = `${planDone}/${planTotal}`;
  setRing('ringPlan', planPct);

  const sciUnits = state.units.filter(u => u.subjectId === 'science');
  const sciAvg = sciUnits.length ? Math.round(sciUnits.reduce((s, u) => s + unitPct(u), 0) / sciUnits.length) : 0;
  const sciDone = sciUnits.filter(u => unitPct(u) === 100).length;
  document.getElementById('kpiSciPct').textContent = sciAvg + '%';
  document.getElementById('kpiSciSub').textContent = `${sciDone} / ${sciUnits.length} 單元完成`;
  document.getElementById('tabSciCount').textContent = `${sciDone}/${sciUnits.length}`;
  setRing('ringSci', sciAvg);

  const weakTotal = state.weaknesses.length;
  const weakDone = state.weaknesses.filter(w => w.resolved).length;
  const weakPct = weakTotal ? Math.round((weakDone / weakTotal) * 100) : 0;
  document.getElementById('kpiWeakPct').textContent = weakPct + '%';
  document.getElementById('kpiWeakSub').textContent = `已掌握 ${weakDone} / ${weakTotal} 項`;
  document.getElementById('tabWeakCount').textContent = `${weakDone}/${weakTotal}`;
  setRing('ringWeak', weakPct);

  const logTotal = state.dailyLogs.length;
  const logDone = state.dailyLogs.filter(l => l.done).length;
  document.getElementById('tabLogCount').textContent = `${logDone}/${logTotal}`;

  const projected = (state.meta.baselineAvg + (Math.max(sciAvg, planPct) / 100) * 1.74 + (weakPct / 100) * 0.45).toFixed(2);
  document.getElementById('kpiTargetVal').textContent = projected;
  const targetProgress = Math.min(100, Math.round(((projected - 80) / (state.meta.topTargetAvg - 80)) * 100));
  setRing('ringTarget', targetProgress);

  const diffDays = Math.max(0, Math.ceil((new Date(state.meta.examDate) - new Date()) / 86400000));
  document.getElementById('countdownBadge').textContent = `距三段 ${diffDays} 天`;

  const nextTask = state.dailyPlan.find(p => !p.done);
  const pendingQuizzes = state.dailyLogs.filter(l => !l.done && l.quiz).map(l => `${l.subject}（${l.quiz}）`);
  const parts = [];
  if (nextTask) parts.push(`下一步（${nextTask.date.slice(5)}）：${nextTask.task}`);
  if (pendingQuizzes.length) parts.push(`小考：${pendingQuizzes.join('、')}`);
  document.getElementById('bannerText').textContent = parts.length ? `📌 ${parts.join(' ｜ ')}` : '✅ 目前排程已全部完成';

  renderPlan();
  renderSubjects(sciAvg);
  renderUnits();
  renderWeaknesses();
  renderLogs();
  renderCheckins();
}

function renderPlan() {
  const list = document.getElementById('planList');
  list.innerHTML = state.dailyPlan.map(p => `<div class="log-item ${p.done ? 'done' : ''}">
    <div class="log-left">
      <input type="checkbox" class="log-check plan-check" data-plan="${p.id}" ${p.done ? 'checked' : ''} />
      <div>
        <div style="font-weight:800;${p.done ? 'text-decoration:line-through;color:var(--ink-light);' : ''}">
          <span class="badge badge-p0" style="margin-right:8px;">${p.date.slice(5)} (${p.weekday})</span>${p.unit}
        </div>
        <div style="margin-top:5px;font-weight:700;color:var(--ink);">${p.task}</div>
        <div style="margin-top:3px;color:var(--ink-muted);font-size:14px !important;">重點：${p.focus}</div>
      </div>
    </div>
  </div>`).join('');
}

function renderSubjects(sciAvg) {
  const grid = document.getElementById('subjectsGrid');
  grid.innerHTML = state.subjects.map(s => {
    const pct = s.id === 'science' ? sciAvg : 0;
    const badgeCls = s.priority === 'P0' ? 'badge-p0' : s.priority === 'P1' ? 'badge-p1' : s.priority === 'CORE' ? 'badge-core' : 'badge-p2';
    return `<div class="subj-card">
      <div class="subj-top">
        <div>
          <div class="subj-name">${s.name} <span class="mono" style="color:var(--ink-light);font-weight:600;">(×${s.weight})</span></div>
          <div style="color:var(--ink-muted);">${s.textbook}</div>
        </div>
        <span class="badge ${badgeCls}">${s.priorityLabel}</span>
      </div>
      <div class="subj-scores mono"><span>二段 ${s.prevScore}</span><span style="color:var(--emerald);font-weight:700;">目標 ${s.targetScore}+</span></div>
      <div>
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <span style="color:var(--ink-muted);">${s.status === 'active' ? '章節進度' : '尚未匯入範圍'}</span>
          <span class="mono" style="font-weight:700;color:var(--emerald);">${s.status === 'active' ? pct + '%' : '—'}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      </div>
      <div style="color:var(--ink-muted);">${s.note}</div>
    </div>`;
  }).join('');
}

function renderUnits() {
  const list = document.getElementById('unitList');
  const filtered = state.units.filter(u => {
    if (sciFilter === 'Ch5') return u.code.startsWith('5-');
    if (sciFilter === 'Ch6') return u.code.startsWith('6-');
    if (sciFilter === 'todo') return unitPct(u) < 100;
    return true;
  });
  list.innerHTML = filtered.map(u => {
    const pct = unitPct(u);
    return `<div class="unit-card ${pct === 100 ? 'done-100' : ''}">
      <div class="unit-head">
        <div class="unit-title-wrap">
          <span class="unit-code mono">${u.code}</span>
          <span class="unit-title">${u.title}</span>
          <span class="badge badge-p2">${u.schoolStatus}</span>
        </div>
        <div class="unit-pct mono">${pct}%</div>
      </div>
      <div style="font-size:14.5px;font-weight:700;color:var(--cobalt);margin-bottom:8px;">📖 ${u.schedule}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="stage-row">
        <button class="stage-btn ${u.stages.concept ? 'checked' : ''}" data-unit="${u.id}" data-stage="concept"><span>① 觀念讀懂</span><span class="mono">30% ${u.stages.concept ? '✓' : ''}</span></button>
        <button class="stage-btn ${u.stages.practice ? 'checked' : ''}" data-unit="${u.id}" data-stage="practice"><span>② 題目練習</span><span class="mono">40% ${u.stages.practice ? '✓' : ''}</span></button>
        <button class="stage-btn ${u.stages.explain ? 'checked' : ''}" data-unit="${u.id}" data-stage="explain"><span>③ 錯題訂正</span><span class="mono">30% ${u.stages.explain ? '✓' : ''}</span></button>
      </div>
      <div class="unit-details">
        <div class="detail-box"><div class="detail-label">📘 核心重點與公式</div><div style="white-space:pre-line;">${u.concepts}</div></div>
        <div class="detail-box trap"><div class="detail-label">⚠️ 常錯陷阱</div><div style="white-space:pre-line;">${u.traps}</div></div>
      </div>
    </div>`;
  }).join('');
}

function renderWeaknesses() {
  const grid = document.getElementById('weakGrid');
  grid.innerHTML = state.weaknesses.map(w => `<div class="weak-card ${w.resolved ? 'resolved' : ''}">
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <span class="mono" style="font-weight:800;color:var(--ink-muted);">${w.id} · ${w.subject}</span>
        <span class="badge ${w.resolved ? 'badge-core' : 'badge-p0'}">${w.resolved ? '✓ 已掌握' : w.category}</span>
      </div>
      <div style="font-weight:900;margin-bottom:6px;">${w.unit}</div>
      <div style="color:var(--ink-muted);">${w.tip}</div>
    </div>
    <button class="resolve-btn" data-weak="${w.id}">${w.resolved ? '✓ 已掌握（點擊重設）' : '標記為已掌握'}</button>
  </div>`).join('');
}

function renderLogs() {
  const list = document.getElementById('logList');
  const filtered = state.dailyLogs.filter(l => logFilter === 'all' || l.subject === logFilter);
  list.innerHTML = filtered.map(l => `<div class="log-item ${l.done ? 'done' : ''}">
    <div class="log-left">
      <input type="checkbox" class="log-check" data-log="${l.id}" ${l.done ? 'checked' : ''} />
      <div>
        <div style="font-weight:700;${l.done ? 'text-decoration:line-through;color:var(--ink-light);' : ''}">
          <span class="badge badge-p2" style="margin-right:8px;">${l.subject}</span>${l.content}
        </div>
        ${l.quiz ? `<div class="quiz-pill">小考：${l.quiz}</div>` : ''}
      </div>
    </div>
    <div class="mono" style="color:var(--ink-light);font-size:14px;">${l.date} (${l.weekday})</div>
  </div>`).join('');
}

function renderCheckins() {
  const wrap = document.getElementById('checkinList');
  wrap.innerHTML = state.checkins.map(c => `<div class="checkin-card">
    <div class="mono" style="color:var(--ink-light);margin-bottom:6px;font-size:13.5px;">${c.date}</div>
    ${c.jasmineNote ? `<div style="margin-bottom:6px;"><strong>Jasmine：</strong>${c.jasmineNote}</div>` : ''}
    ${c.parentNote ? `<div style="color:var(--emerald-dark);"><strong>爸爸 / 媽媽：</strong>${c.parentNote}</div>` : ''}
  </div>`).join('');
}

function togglePlan(id) {
  const p = state.dailyPlan.find(x => x.id === id);
  if (!p) return;
  p.done = !p.done;
  saveState(p.done ? `已完成 ${p.date.slice(5)}：${p.unit}` : `已取消勾選`);
}

function toggleStage(unitId, stageKey) {
  const u = state.units.find(x => x.id === unitId);
  if (!u) return;
  u.stages[stageKey] = !u.stages[stageKey];
  saveState(`${u.code} 進度：${unitPct(u)}%`);
}

function toggleWeakness(id) {
  const w = state.weaknesses.find(x => x.id === id);
  if (!w) return;
  w.resolved = !w.resolved;
  saveState(w.resolved ? `${w.id} 已標記為掌握` : `${w.id} 已重設`);
}

function toggleLog(id) {
  const l = state.dailyLogs.find(x => x.id === id);
  if (!l) return;
  l.done = !l.done;
  saveState(l.done ? `已完成：${l.subject} ${l.content}` : `已取消勾選`);
}

function addWeakness() {
  const unit = document.getElementById('newWeakUnit').value.trim();
  const cat = document.getElementById('newWeakCat').value.trim() || '觀念補強';
  const tip = document.getElementById('newWeakTip').value.trim();
  if (!unit || !tip) { showToast('請輸入單元與重點'); return; }
  const nextNum = String(state.weaknesses.length + 1).padStart(2, '0');
  state.weaknesses.unshift({ id: 'W' + nextNum, subject: unit.slice(0, 2), unit, category: cat, tip, addedDate: new Date().toISOString().slice(0, 10), resolved: false });
  document.getElementById('newWeakUnit').value = '';
  document.getElementById('newWeakCat').value = '';
  document.getElementById('newWeakTip').value = '';
  saveState('已新增 1 項常錯考點');
}

function addCheckin() {
  const j = document.getElementById('ciJasmine').value.trim();
  const p = document.getElementById('ciParent').value.trim();
  if (!j && !p) { showToast('請輸入內容'); return; }
  state.checkins.unshift({ id: 'C' + Date.now(), date: new Date().toISOString().slice(0, 10), jasmineNote: j, parentNote: p });
  document.getElementById('ciJasmine').value = '';
  document.getElementById('ciParent').value = '';
  saveState('已儲存紀錄');
}

function switchTab(name, btn) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('panel-' + name).classList.add('active');
  btn.classList.add('active');
}

function setSciFilter(f, btn) {
  sciFilter = f;
  document.querySelectorAll('#sciFilters .chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderUnits();
}

function setLogFilter(f, btn) {
  logFilter = f;
  document.querySelectorAll('#logFilters .chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderLogs();
}

function exportProgress() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'data.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('已匯出 data.json');
}

function importProgress(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try { state = JSON.parse(ev.target.result); saveState('已匯入最新進度'); }
    catch (err) { showToast('檔案格式錯誤'); }
  };
  reader.readAsText(file);
}

init();
