const STORAGE_KEY = 'jasmine_study_dashboard_v1';
let state = null;
let currentRole = 'jasmine';
let sciFilter = 'all';
let logFilter = 'all';

function mountShell() {
  document.getElementById('app').innerHTML = `
  <div class="container">
    <header class="topbar">
      <div>
        <div class="brand-eyebrow">● JASMINE'S LEARNING STUDIO</div>
        <h1 class="brand-title">三段親子共學進度儀表板</h1>
        <p class="brand-sub" id="metaSubtitle">八年級上學期・第三次段考 ｜ 每一步都看得見進步 %，按部就班就是最強底氣</p>
      </div>
      <div class="topbar-actions">
        <div class="role-pill" role="tablist" aria-label="視角切換">
          <button class="role-btn active" id="roleJasmine">🌱 Jasmine 模式</button>
          <button class="role-btn" id="roleParent">🤝 爸媽應援模式</button>
        </div>
        <button class="icon-btn" id="btnExport">⬇ 匯出進度</button>
        <button class="icon-btn" id="btnImport">⬆ 匯入</button>
        <input type="file" id="importFile" accept=".json" style="display:none" />
      </div>
    </header>

    <div class="loop-banner">
      <div class="loop-banner-text" id="bannerText">🌟 歡迎回來，Jasmine！今天只要完成 1 個小節的其中一階，進度條就會立刻往上跳喔！</div>
      <div class="loop-badge mono" id="countdownBadge">倒數 -- 天</div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">理化 Ch5–Ch6 掌握度</div>
          <div class="kpi-value mono" style="color:var(--emerald)" id="kpiSciPct">0%</div>
          <div class="kpi-sub" id="kpiSciSub">完全掌握 0 / 9 單元</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringSci" cx="32" cy="32" r="26" stroke="var(--emerald)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">弱點排雷消除率</div>
          <div class="kpi-value mono" style="color:var(--coral)" id="kpiWeakPct">0%</div>
          <div class="kpi-sub" id="kpiWeakSub">已消滅 0 / 4 個陷阱</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringWeak" cx="32" cy="32" r="26" stroke="var(--coral)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">近期課堂作業落實率</div>
          <div class="kpi-value mono" style="color:var(--cobalt)" id="kpiLogPct">0%</div>
          <div class="kpi-sub" id="kpiLogSub">已完成 0 / 14 項進度</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringLog" cx="32" cy="32" r="26" stroke="var(--cobalt)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">三段目標推進</div>
          <div class="kpi-value mono" style="color:var(--amber)" id="kpiTargetVal">82.39</div>
          <div class="kpi-sub">階段目標 85.22 → 頂標 87.17</div>
        </div>
        <svg class="ring-wrap" viewBox="0 0 64 64">
          <circle class="ring-bg" cx="32" cy="32" r="26"></circle>
          <circle class="ring-fg" id="ringTarget" cx="32" cy="32" r="26" stroke="var(--amber)" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
        </svg>
      </div>
    </section>

    <nav class="nav-tabs" role="tablist">
      <button class="tab-btn active" data-tab="overview">🏠 總覽與正向循環</button>
      <button class="tab-btn" data-tab="science">🔬 理化 Ch5–Ch6 <span class="tab-count mono" id="tabSciCount">0/9</span></button>
      <button class="tab-btn" data-tab="weakness">🛡️ 弱點排雷區 <span class="tab-count mono" id="tabWeakCount">0/4</span></button>
      <button class="tab-btn" data-tab="logs">📓 每日課堂進度 <span class="tab-count mono" id="tabLogCount">0/14</span></button>
    </nav>

    <section class="panel active" id="panel-overview">
      <div class="section-card">
        <div class="section-header">
          <div>
            <h2 class="section-title">🎯 兩階段提分藍圖：看見努力與分數的明確連結</h2>
            <p class="section-desc">數學（84）、英聽（100）、作文（77）已是超穩強項！只要把理化與國文筆試補回前標，總平均立刻大躍進。</p>
          </div>
        </div>
        <div class="trajectory-box">
          <div class="traj-steps">
            <div class="traj-step">
              <span class="traj-tag" style="background:#E8E2D8;color:var(--ink);">目前起點（二段）</span>
              <div class="mono" style="font-size:24px;font-weight:800;">82.39</div>
              <div style="font-size:12.5px;color:var(--ink-muted);margin-top:4px;">高於平均 77.69 與均標 79.00，距前標僅差 2.39 分</div>
            </div>
            <div class="traj-step highlight">
              <span class="traj-tag" style="background:var(--emerald);color:#FFF;">第一階段：站穩前標</span>
              <div class="mono" style="font-size:24px;font-weight:800;color:var(--emerald-dark);">85.22</div>
              <div style="font-size:12.5px;color:var(--emerald-dark);margin-top:4px;">理化 77→87 (+1.74) ＋ 國筆 83→90 (+1.09) 即達標</div>
            </div>
            <div class="traj-step">
              <span class="traj-tag" style="background:var(--amber-tint);color:var(--amber);">第二階段：衝刺頂標</span>
              <div class="mono" style="font-size:24px;font-weight:800;color:var(--amber);">87.17+</div>
              <div style="font-size:12.5px;color:var(--ink-muted);margin-top:4px;">英筆 85→90 (+0.87) ＋ 社會三科補齊 (+1.04)</div>
            </div>
          </div>
        </div>
        <div class="section-header" style="margin-top:6px;">
          <h3 class="section-title" style="font-size:16px;">📂 分科備考模組（持續擴充中）</h3>
        </div>
        <div class="subjects-grid" id="subjectsGrid"></div>
      </div>

      <div class="section-card">
        <div class="section-header">
          <div>
            <h2 class="section-title">💬 親子正向回饋牆</h2>
            <p class="section-desc">焦點從「考幾分」轉向「今天搞懂了哪 1 個觀念」，讓 Jasmine 有成就感、爸媽更安心。</p>
          </div>
        </div>
        <div id="checkinList"></div>
        <div class="form-grid">
          <input class="input" id="ciJasmine" placeholder="Jasmine：今天最棒的 1 個小進步或搞懂的題目..." />
          <input class="input" id="ciParent" placeholder="爸爸 / 媽媽：給 Jasmine 的具體鼓勵與應援..." />
        </div>
        <div style="margin-top:10px;text-align:right;">
          <button class="primary-btn" id="btnAddCheckin">✨ 記錄今日正向打卡</button>
        </div>
      </div>
    </section>

    <section class="panel" id="panel-science">
      <div class="section-card">
        <div class="section-header">
          <div>
            <h2 class="section-title">🔬 理化（翰林版）Ch5 溫度與熱 ＋ Ch6 物質的基本結構</h2>
            <p class="section-desc">三階驗收制：每節通過「觀念讀懂 30% → 經典題實作 40% → 錯題講出原因 30%」才算 100% 真懂！</p>
          </div>
        </div>
        <div class="filter-row" id="sciFilters">
          <button class="chip active" data-filter="all">全部 9 單元</button>
          <button class="chip" data-filter="Ch5">第 5 章：溫度與熱</button>
          <button class="chip" data-filter="Ch6">第 6 章：物質的基本結構</button>
          <button class="chip" data-filter="todo">尚未 100% 完成</button>
        </div>
        <div class="unit-list" id="unitList"></div>
      </div>
    </section>

    <section class="panel" id="panel-weakness">
      <div class="section-card">
        <div class="section-header">
          <div>
            <h2 class="section-title">🛡️ 弱點與高頻陷阱排雷戰情室</h2>
            <p class="section-desc">每消滅一個盲點就蓋上綠色破關章，把「最容易失分的陷阱」變成「送分題」。</p>
          </div>
        </div>
        <div class="weak-grid" id="weakGrid"></div>
        <div style="margin-top:20px;padding-top:16px;border-top:1px dashed var(--border);">
          <h3 style="font-size:15px;font-weight:800;margin-bottom:8px;">➕ 新增發現的錯題盲點</h3>
          <div class="form-grid">
            <input class="input" id="newWeakUnit" placeholder="科目與單元（例：理化 5-2 比熱）" />
            <input class="input" id="newWeakCat" placeholder="盲點類型（例：單位換算 / 讀題陷阱）" />
          </div>
          <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;">
            <input class="input" style="flex:1;min-width:220px;" id="newWeakTip" placeholder="避坑口訣或正確解法重點..." />
            <button class="primary-btn" id="btnAddWeak">加入排雷清單</button>
          </div>
        </div>
      </div>
    </section>

    <section class="panel" id="panel-logs">
      <div class="section-card">
        <div class="section-header">
          <div>
            <h2 class="section-title">📓 每日課堂進度與小考追蹤（去識別化同步）</h2>
            <p class="section-desc">同步每日課堂講義進度與小考提醒，完成一項就打勾，讓爸媽一眼看見按部就班的節奏。</p>
          </div>
        </div>
        <div class="filter-row" id="logFilters">
          <button class="chip active" data-filter="all">全部科目</button>
          <button class="chip" data-filter="理化">理化</button>
          <button class="chip" data-filter="國文">國文</button>
          <button class="chip" data-filter="英文">英文</button>
          <button class="chip" data-filter="數學">數學</button>
        </div>
        <div class="log-list" id="logList"></div>
      </div>
    </section>
  </div>
  <div class="toast" id="toast">已儲存進度</div>`;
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
  document.getElementById('roleJasmine').addEventListener('click', () => setRole('jasmine'));
  document.getElementById('roleParent').addEventListener('click', () => setRole('parent'));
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
  setTimeout(() => t.classList.remove('show'), 2200);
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
  const sciUnits = state.units.filter(u => u.subjectId === 'science');
  const sciAvg = sciUnits.length ? Math.round(sciUnits.reduce((s, u) => s + unitPct(u), 0) / sciUnits.length) : 0;
  const sciDone = sciUnits.filter(u => unitPct(u) === 100).length;
  document.getElementById('kpiSciPct').textContent = sciAvg + '%';
  document.getElementById('kpiSciSub').textContent = `完全掌握 ${sciDone} / ${sciUnits.length} 單元`;
  document.getElementById('tabSciCount').textContent = `${sciDone}/${sciUnits.length}`;
  setRing('ringSci', sciAvg);

  const weakTotal = state.weaknesses.length;
  const weakDone = state.weaknesses.filter(w => w.resolved).length;
  const weakPct = weakTotal ? Math.round((weakDone / weakTotal) * 100) : 0;
  document.getElementById('kpiWeakPct').textContent = weakPct + '%';
  document.getElementById('kpiWeakSub').textContent = `已消滅 ${weakDone} / ${weakTotal} 個陷阱`;
  document.getElementById('tabWeakCount').textContent = `${weakDone}/${weakTotal}`;
  setRing('ringWeak', weakPct);

  const logTotal = state.dailyLogs.length;
  const logDone = state.dailyLogs.filter(l => l.done).length;
  const logPct = logTotal ? Math.round((logDone / logTotal) * 100) : 0;
  document.getElementById('kpiLogPct').textContent = logPct + '%';
  document.getElementById('kpiLogSub').textContent = `已完成 ${logDone} / ${logTotal} 項進度`;
  document.getElementById('tabLogCount').textContent = `${logDone}/${logTotal}`;
  setRing('ringLog', logPct);

  const projected = (state.meta.baselineAvg + (sciAvg / 100) * 1.74 + (weakPct / 100) * 0.45).toFixed(2);
  document.getElementById('kpiTargetVal').textContent = projected;
  const targetProgress = Math.min(100, Math.round(((projected - 80) / (state.meta.topTargetAvg - 80)) * 100));
  setRing('ringTarget', targetProgress);

  const diffDays = Math.max(0, Math.ceil((new Date(state.meta.examDate) - new Date()) / 86400000));
  document.getElementById('countdownBadge').textContent = `距三段約 ${diffDays} 天`;

  const banner = document.getElementById('bannerText');
  if (currentRole === 'jasmine') {
    if (sciAvg >= 80) banner.textContent = `🔥 太強了 Jasmine！理化掌握度已達 ${sciAvg}%，你已經把最難的關卡打通了！`;
    else if (sciAvg >= 30) banner.textContent = `✨ 很穩的節奏，Jasmine！理化已累積 ${sciAvg}%、消滅 ${weakDone} 個陷阱，每天推一點就很厲害！`;
    else banner.textContent = `🌱 歡迎回來，Jasmine！今天只要完成 1 個小節的其中一階，進度條就會立刻往上跳喔！`;
  } else {
    banner.textContent = `🤝 爸媽安心檢視：Jasmine 近期作業落實率 ${logPct}%、理化進度 ${sciAvg}%、已消滅 ${weakDone} 個弱點陷阱，正穩健累積實力中。`;
  }

  renderSubjects(sciAvg);
  renderUnits();
  renderWeaknesses();
  renderLogs();
  renderCheckins();
}

function renderSubjects(sciAvg) {
  const grid = document.getElementById('subjectsGrid');
  grid.innerHTML = state.subjects.map(s => {
    const pct = s.id === 'science' ? sciAvg : 0;
    const badgeCls = s.priority === 'P0' ? 'badge-p0' : s.priority === 'P1' ? 'badge-p1' : s.priority === 'CORE' ? 'badge-core' : 'badge-p2';
    return `<div class="subj-card">
      <div class="subj-top">
        <div>
          <div class="subj-name">${s.name} <span class="mono" style="font-size:12px;color:var(--ink-light);font-weight:600;">(×${s.weight})</span></div>
          <div style="font-size:12px;color:var(--ink-muted);">${s.textbook}</div>
        </div>
        <span class="badge ${badgeCls}">${s.priorityLabel}</span>
      </div>
      <div class="subj-scores mono"><span>二段 ${s.prevScore}</span><span style="color:var(--emerald);font-weight:700;">三段目標 ${s.targetScore}+</span></div>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
          <span style="color:var(--ink-muted);">${s.status === 'active' ? '章節掌握度' : '待加入三段範圍'}</span>
          <span class="mono" style="font-weight:700;color:var(--emerald);">${s.status === 'active' ? pct + '%' : '—'}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      </div>
      <div style="font-size:12.5px;color:var(--ink-muted);">${s.note}</div>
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
          <span style="font-size:12px;color:var(--ink-light);">建議時程：${u.schedule}</span>
        </div>
        <div class="unit-pct mono">${pct}%</div>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="stage-row">
        <button class="stage-btn ${u.stages.concept ? 'checked' : ''}" data-unit="${u.id}" data-stage="concept"><span>① 觀念讀懂</span><span class="mono">+30% ${u.stages.concept ? '✓' : ''}</span></button>
        <button class="stage-btn ${u.stages.practice ? 'checked' : ''}" data-unit="${u.id}" data-stage="practice"><span>② 經典題實作</span><span class="mono">+40% ${u.stages.practice ? '✓' : ''}</span></button>
        <button class="stage-btn ${u.stages.explain ? 'checked' : ''}" data-unit="${u.id}" data-stage="explain"><span>③ 錯題講出原因</span><span class="mono">+30% ${u.stages.explain ? '✓' : ''}</span></button>
      </div>
      <div class="unit-details">
        <div class="detail-box"><div class="detail-label">📘 核心觀念與公式</div><div style="white-space:pre-line;">${u.concepts}</div></div>
        <div class="detail-box trap"><div class="detail-label">⚠️ 段考必考陷阱</div><div style="white-space:pre-line;">${u.traps}</div></div>
      </div>
    </div>`;
  }).join('');
}

function renderWeaknesses() {
  const grid = document.getElementById('weakGrid');
  grid.innerHTML = state.weaknesses.map(w => `<div class="weak-card ${w.resolved ? 'resolved' : ''}">
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <span class="mono" style="font-size:12px;font-weight:800;color:var(--ink-muted);">${w.id} · ${w.subject}</span>
        <span class="badge ${w.resolved ? 'badge-core' : 'badge-p0'}">${w.resolved ? '✓ 已徹底破關' : w.category}</span>
      </div>
      <div style="font-size:15.5px;font-weight:800;margin-bottom:6px;">${w.unit}</div>
      <div style="font-size:13.5px;color:var(--ink-muted);">${w.tip}</div>
    </div>
    <button class="resolve-btn" data-weak="${w.id}">${w.resolved ? '🎉 已消滅！（點擊可重設）' : '🛡️ 我已搞懂，標記為徹底消滅！'}</button>
  </div>`).join('');
}

function renderLogs() {
  const list = document.getElementById('logList');
  const filtered = state.dailyLogs.filter(l => logFilter === 'all' || l.subject === logFilter);
  list.innerHTML = filtered.map(l => `<div class="log-item ${l.done ? 'done' : ''}">
    <div class="log-left">
      <input type="checkbox" class="log-check" data-log="${l.id}" ${l.done ? 'checked' : ''} />
      <div>
        <div style="font-size:14.5px;font-weight:700;${l.done ? 'text-decoration:line-through;color:var(--ink-light);' : ''}">
          <span class="badge badge-p2" style="margin-right:6px;">${l.subject}</span>${l.content}
        </div>
        ${l.quiz ? `<div class="quiz-pill">📌 測驗提醒：${l.quiz}</div>` : ''}
      </div>
    </div>
    <div class="mono" style="font-size:12.5px;color:var(--ink-light);">${l.date} (${l.weekday})</div>
  </div>`).join('');
}

function renderCheckins() {
  const wrap = document.getElementById('checkinList');
  wrap.innerHTML = state.checkins.map(c => `<div class="checkin-card">
    <div class="mono" style="font-size:12px;color:var(--ink-light);margin-bottom:6px;">📅 ${c.date}</div>
    ${c.jasmineNote ? `<div style="font-size:14px;margin-bottom:6px;"><strong>🌱 Jasmine：</strong>${c.jasmineNote}</div>` : ''}
    ${c.parentNote ? `<div style="font-size:14px;color:var(--emerald-dark);"><strong>🤝 爸媽應援：</strong>${c.parentNote}</div>` : ''}
  </div>`).join('');
}

function toggleStage(unitId, stageKey) {
  const u = state.units.find(x => x.id === unitId);
  if (!u) return;
  u.stages[stageKey] = !u.stages[stageKey];
  const pct = unitPct(u);
  saveState(pct === 100 ? `🎉 太棒了！${u.code} ${u.title} 達成 100% 掌握！` : `✅ 已更新 ${u.code} 進度至 ${pct}%`);
}

function toggleWeakness(id) {
  const w = state.weaknesses.find(x => x.id === id);
  if (!w) return;
  w.resolved = !w.resolved;
  saveState(w.resolved ? `🛡️ 成功消滅盲點 ${w.id}！弱點消除率上升！` : `已將 ${w.id} 重新放回排雷清單`);
}

function toggleLog(id) {
  const l = state.dailyLogs.find(x => x.id === id);
  if (!l) return;
  l.done = !l.done;
  saveState(l.done ? `✅ 完成作業：${l.subject} ${l.content}` : `已取消勾選`);
}

function addWeakness() {
  const unit = document.getElementById('newWeakUnit').value.trim();
  const cat = document.getElementById('newWeakCat').value.trim() || '觀念補強';
  const tip = document.getElementById('newWeakTip').value.trim();
  if (!unit || !tip) { showToast('請輸入單元與避坑重點'); return; }
  const nextNum = String(state.weaknesses.length + 1).padStart(2, '0');
  state.weaknesses.unshift({ id: 'W' + nextNum, subject: unit.slice(0, 2), unit, category: cat, tip, addedDate: new Date().toISOString().slice(0, 10), resolved: false });
  document.getElementById('newWeakUnit').value = '';
  document.getElementById('newWeakCat').value = '';
  document.getElementById('newWeakTip').value = '';
  saveState('🛡️ 已新增 1 筆弱點至排雷戰情室');
}

function addCheckin() {
  const j = document.getElementById('ciJasmine').value.trim();
  const p = document.getElementById('ciParent').value.trim();
  if (!j && !p) { showToast('請至少填寫一欄打卡內容'); return; }
  state.checkins.unshift({ id: 'C' + Date.now(), date: new Date().toISOString().slice(0, 10), jasmineNote: j, parentNote: p });
  document.getElementById('ciJasmine').value = '';
  document.getElementById('ciParent').value = '';
  saveState('✨ 已記錄今日正向打卡！');
}

function setRole(role) {
  currentRole = role;
  document.getElementById('roleJasmine').classList.toggle('active', role === 'jasmine');
  document.getElementById('roleParent').classList.toggle('active', role === 'parent');
  renderAll();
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
  showToast('⬇ 已匯出最新 data.json，可直接更新至 GitHub！');
}

function importProgress(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try { state = JSON.parse(ev.target.result); saveState('⬆ 已成功匯入最新進度！'); }
    catch (err) { showToast('❌ 檔案格式錯誤'); }
  };
  reader.readAsText(file);
}

init();
