const TOKEN_STORAGE_KEY = 'jasmine_gh_upload_token_v1';
const LOCAL_SUBS_KEY = 'jasmine_local_pending_subs_v1';

let state = null;
let selectedSubject = 'all';
let stagedFiles = [];

function mountShell() {
  document.getElementById('app').innerHTML = `
  <div class="container">
    <header class="topbar">
      <div>
        <div class="brand-eyebrow">JASMINE · 7 科全覽與實證驗收系統</div>
        <h1 class="brand-title">三段各科進度與考卷繳交中心</h1>
      </div>
      <div class="topbar-actions">
        <span class="loop-badge mono" id="countdownBadge">距三段 -- 天</span>
        <span class="loop-badge mono" id="projectedBadge">預估加權 82.39</span>
        <button class="upload-cta" id="btnJumpUpload">📤 繳交考卷／作業照片</button>
      </div>
    </header>

    <div class="loop-banner">
      <div class="loop-banner-text" id="bannerText">📌 載入今日任務中...</div>
      <span class="verify-rule-pill">🔒 進度唯讀保護：須上傳考卷或講義照片經 AI 助教批改後自動推進</span>
    </div>

    <div class="subj-matrix-header">
      <div class="subj-matrix-title">📊 七科即時掌握度總覽（點選任一科目方塊可篩選下方任務與弱點）</div>
      <button class="filter-reset-btn active" id="btnResetSubj">顯示全部 7 科</button>
    </div>
    <section class="subjects-matrix" id="subjectsMatrix"></section>

    <nav class="nav-tabs" role="tablist">
      <button class="tab-btn active" data-tab="tasks">📅 指定進度與頁數 <span class="tab-count mono" id="tabTaskCount">0</span></button>
      <button class="tab-btn" data-tab="units">📚 各科單元驗收明細 <span class="tab-count mono" id="tabUnitCount">0</span></button>
      <button class="tab-btn" data-tab="weakness">⚠️ 動態弱點清單 <span class="tab-count mono" id="tabWeakCount">0</span></button>
      <button class="tab-btn" data-tab="upload">📤 繳交考卷／作業 <span class="tab-count mono" id="tabSubCount">0</span></button>
      <button class="tab-btn" data-tab="logs">📓 每日聯絡簿同步 <span class="tab-count mono" id="tabLogCount">0</span></button>
    </nav>

    <section class="panel active" id="panel-tasks">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title" id="taskPanelTitle">📅 指定教材頁數與考卷任務</h2>
        </div>
        <div class="log-list" id="taskList"></div>
      </div>
    </section>

    <section class="panel" id="panel-units">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title" id="unitPanelTitle">📚 各科單元三階實證驗收（唯讀・批改後自動解鎖）</h2>
        </div>
        <div class="unit-list" id="unitList"></div>
      </div>
    </section>

    <section class="panel" id="panel-weakness">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title" id="weakPanelTitle">⚠️ 動態弱點與常錯考點（複驗全對後自動消滅）</h2>
        </div>
        <div class="weak-grid" id="weakGrid"></div>
      </div>
    </section>

    <section class="panel" id="panel-upload">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">📤 繳交學校考卷／指定頁數作答照片（直傳私有批改佇列）</h2>
        </div>

        <div class="form-grid">
          <div>
            <label style="font-weight:800;font-size:14.5px;display:block;margin-bottom:6px;">1. 選擇科目</label>
            <select class="select" id="upSubject"></select>
          </div>
          <div>
            <label style="font-weight:800;font-size:14.5px;display:block;margin-bottom:6px;">2. 對應任務或考卷名稱</label>
            <select class="select" id="upTaskSelect"></select>
          </div>
        </div>

        <div class="form-grid">
          <div>
            <label style="font-weight:800;font-size:14.5px;display:block;margin-bottom:6px;">3. 補充說明／頁碼（選填，如：自修 p.170–171 或 國L7卷）</label>
            <input class="input" id="upCustomTitle" placeholder="例如：進階 p.215 重算 ＋ 自修 p.170–171" />
          </div>
          <div>
            <label style="font-weight:800;font-size:14.5px;display:block;margin-bottom:6px;">4. Jasmine 自評備註（哪一題覺得卡卡的？）</label>
            <input class="input" id="upNote" placeholder="例如：第 4 題溫標換算不太確定..." />
          </div>
        </div>

        <div class="upload-box" id="dropZone">
          <div style="font-size:32px;margin-bottom:6px;">📸</div>
          <div style="font-weight:900;font-size:17px;">點此拍照或選取考卷／講義照片（可多張）</div>
          <div style="color:var(--ink-muted);font-size:14px;margin-top:4px;">系統會自動壓縮最佳化並加密上傳至私有收件匣（不公開曝光考卷），由 AI 助教定時收件批改並更新進度</div>
          <input type="file" id="upFiles" accept="image/*" multiple style="display:none" />
        </div>

        <div class="preview-grid" id="previewGrid"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:12px;align-items:center;flex-wrap:wrap;">
          <span id="uploadStatusMsg" style="font-size:14.5px;font-weight:700;color:var(--emerald-dark);"></span>
          <button class="primary-btn" id="btnSubmitWork">🚀 送出繳交給 AI 助教批改</button>
        </div>

        <div class="token-setup-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div>
              <div style="font-weight:800;font-size:14.5px;">🔑 家長首次設定：GitHub 收件連線金鑰（僅存於此裝置瀏覽器本機，不會公開）</div>
              <div style="font-size:13.5px;color:var(--ink-muted);" id="tokenStateText">尚未設定金鑰（設定一次後，Jasmine 點選照片即可直接一鍵上傳至私有 jasmine-submissions 儲存庫）</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;min-width:280px;flex:1;max-width:460px;">
              <input type="password" class="input" id="ghTokenInput" placeholder="貼上 Fine-grained Token (限 jasmine-submissions 權限)" style="min-height:42px;padding:8px 12px;font-size:14px;flex:1;" />
              <button class="icon-btn" id="btnSaveToken" style="min-height:42px;">儲存金鑰</button>
            </div>
          </div>
        </div>
      </div>

      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">🗂️ 近期繳交與 AI 助教批改紀錄</h2>
        </div>
        <div class="log-list" id="submissionList"></div>
      </div>
    </section>

    <section class="panel" id="panel-logs">
      <div class="section-card">
        <div class="section-header">
          <h2 class="section-title">📓 每日聯絡簿自動同步紀錄（最新同步：<span class="mono" id="lastSyncDate">--</span>）</h2>
        </div>
        <div class="log-list" id="logList"></div>
      </div>
    </section>
  </div>
  <div class="toast" id="toast">已更新</div>`;
}

async function init() {
  mountShell();
  const res = await fetch('./data.json?t=' + Date.now(), { cache: 'no-store' });
  state = await res.json();
  bindEvents();
  populateUploadSelectors();
  refreshTokenStatusUI();
  renderAll();
}

function bindEvents() {
  document.getElementById('btnResetSubj').addEventListener('click', () => selectSubject('all'));
  document.getElementById('btnJumpUpload').addEventListener('click', () => openUploadFor('science', ''));

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab, btn));
  });

  document.getElementById('subjectsMatrix').addEventListener('click', e => {
    const box = e.target.closest('.subj-box');
    if (!box) return;
    const sid = box.dataset.subj;
    selectSubject(selectedSubject === sid ? 'all' : sid);
  });

  document.getElementById('taskList').addEventListener('click', e => {
    const btn = e.target.closest('.go-upload-btn');
    if (btn) openUploadFor(btn.dataset.subj, btn.dataset.taskid);
  });

  document.getElementById('unitList').addEventListener('click', e => {
    const btn = e.target.closest('.go-upload-btn');
    if (btn) openUploadFor(btn.dataset.subj, '', btn.dataset.unitlabel);
  });

  document.getElementById('upSubject').addEventListener('change', updateTaskDropdownBySubject);

  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('upFiles');
  dropZone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', handleFileSelect);

  document.getElementById('btnSaveToken').addEventListener('click', () => {
    const val = document.getElementById('ghTokenInput').value.trim();
    if (!val) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      refreshTokenStatusUI();
      showToast('已清除本機金鑰');
      return;
    }
    localStorage.setItem(TOKEN_STORAGE_KEY, val);
    document.getElementById('ghTokenInput').value = '';
    refreshTokenStatusUI();
    showToast('✅ 已儲存收件連線金鑰於此裝置');
  });

  document.getElementById('btnSubmitWork').addEventListener('click', submitWorkToGitHub);
}

function refreshTokenStatusUI() {
  const tok = localStorage.getItem(TOKEN_STORAGE_KEY);
  const el = document.getElementById('tokenStateText');
  if (tok) {
    el.innerHTML = '<span style="color:var(--emerald-dark);font-weight:800;">✅ 此裝置已連線至私有收件匣（可直接拍照送出批改）</span>';
  } else {
    el.textContent = '尚未設定金鑰（設定一次後，Jasmine 點選照片即可直接一鍵上傳至私有 jasmine-submissions 儲存庫）';
  }
}

function unitPct(u) {
  return (u.stages.concept ? 30 : 0) + (u.stages.practice ? 40 : 0) + (u.stages.explain ? 30 : 0);
}

function subjectPct(subjId) {
  const list = state.units.filter(u => u.subjectId === subjId);
  if (!list.length) return 0;
  return Math.round(list.reduce((s, u) => s + unitPct(u), 0) / list.length);
}

function selectSubject(subjId) {
  selectedSubject = subjId;
  document.getElementById('btnResetSubj').classList.toggle('active', subjId === 'all');
  renderAll();
}

function openUploadFor(subjId, taskId = '', customLabel = '') {
  const tabBtn = document.querySelector('.tab-btn[data-tab="upload"]');
  switchTab('upload', tabBtn);
  const upSub = document.getElementById('upSubject');
  if (subjId && subjId !== 'all') upSub.value = subjId;
  updateTaskDropdownBySubject();
  if (taskId) document.getElementById('upTaskSelect').value = taskId;
  if (customLabel) document.getElementById('upCustomTitle').value = customLabel;
  window.scrollTo({ top: 260, behavior: 'smooth' });
}

function populateUploadSelectors() {
  const upSub = document.getElementById('upSubject');
  upSub.innerHTML = state.subjects.map(s => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join('');
  updateTaskDropdownBySubject();
}

function updateTaskDropdownBySubject() {
  const sid = document.getElementById('upSubject').value;
  const sel = document.getElementById('upTaskSelect');
  const tasks = state.dailyTasks.filter(t => t.subjectId === sid && t.status !== 'verified');
  let opts = `<option value="">📄 學校平時考卷／段考訂正／自選範圍</option>`;
  opts += tasks.map(t => `<option value="${t.id}">[${t.date.slice(5)}] ${t.unit}：${t.task}</option>`).join('');
  sel.innerHTML = opts;
}

function getLocalPendingSubs() {
  try { return JSON.parse(localStorage.getItem(LOCAL_SUBS_KEY) || '[]'); }
  catch (e) { return []; }
}

function renderAll() {
  const diffDays = Math.max(0, Math.ceil((new Date(state.meta.examDate) - new Date()) / 86400000));
  document.getElementById('countdownBadge').textContent = `距三段 ${diffDays} 天`;
  document.getElementById('lastSyncDate').textContent = state.meta.lastContactBookDate || state.meta.lastUpdated;

  let bonus = 0;
  state.subjects.forEach(s => {
    const pct = subjectPct(s.id) / 100;
    const gain = Math.max(0, s.targetScore - s.prevScore) * pct;
    bonus += (gain * s.weight) / 23;
  });
  const projected = (state.meta.baselineAvg + bonus).toFixed(2);
  document.getElementById('projectedBadge').textContent = `實證預估加權 ${projected}`;

  const localSubs = getLocalPendingSubs();
  const nextTask = state.dailyTasks.find(t => t.status === 'assigned' && (selectedSubject === 'all' || t.subjectId === selectedSubject));
  const banner = document.getElementById('bannerText');
  if (nextTask) {
    banner.textContent = `📌 今日指定任務（${nextTask.subject}）：${nextTask.task} ➔ 寫完點右上「繳交照片」由 AI 助教批改推進`;
  } else {
    banner.textContent = `✅ 目前篩選科目之指定任務皆已繳交`;
  }

  renderSubjectMatrix();
  renderTasks(localSubs);
  renderUnits();
  renderWeaknesses();
  renderSubmissions(localSubs);
  renderLogs();
}

function renderSubjectMatrix() {
  const wrap = document.getElementById('subjectsMatrix');
  const c = 150.8;
  wrap.innerHTML = state.subjects.map(s => {
    const pct = subjectPct(s.id);
    const offset = c - (c * pct / 100);
    const isSel = selectedSubject === s.id;
    const uList = state.units.filter(u => u.subjectId === s.id);
    const uDone = uList.filter(u => unitPct(u) === 100).length;
    const wOpen = state.weaknesses.filter(w => w.subjectId === s.id && !w.resolved).length;
    const badgeCls = s.priority === 'P0' ? 'badge-p0' : s.priority === 'P1' ? 'badge-p1' : s.priority === 'CORE' ? 'badge-core' : 'badge-p2';

    return `<div class="subj-box ${isSel ? 'selected' : ''}" data-subj="${s.id}">
      <div class="subj-box-top">
        <div class="subj-box-title-group">
          <div class="subj-icon">${s.icon}</div>
          <div>
            <div class="subj-box-name">${s.name}</div>
            <div class="subj-box-weight mono">權數 ×${s.weight} ｜ <span class="badge ${badgeCls}" style="padding:1px 7px;font-size:11.5px;">${s.priorityLabel}</span></div>
          </div>
        </div>
        <svg class="ring-mini" viewBox="0 0 56 56">
          <circle class="ring-bg" cx="28" cy="28" r="24"></circle>
          <circle class="ring-fg" cx="28" cy="28" r="24" stroke="${s.accent}" stroke-dasharray="${c}" stroke-dashoffset="${offset}"></circle>
          <text x="28" y="33" text-anchor="middle" class="mono" font-size="13" font-weight="800" fill="#1F2933">${pct}%</text>
        </svg>
      </div>

      <div class="subj-score-strip mono">
        <span>二段 <strong>${s.prevScore}</strong></span>
        <span style="color:${s.accent};font-weight:800;">目標 ${s.targetScore}+</span>
        <span>待排雷 <strong>${wOpen}</strong></span>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--ink-light);margin-bottom:4px;">
          <span>實證驗收單元：${uDone} / ${uList.length}</span>
          <span>${isSel ? '✓ 已篩選此科' : '點擊查看明細 →'}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${s.accent};"></div></div>
      </div>

      <div class="subj-next-step">👉 ${s.nextAction}</div>
    </div>`;
  }).join('');
}

function renderTasks(localSubs) {
  const subTaskIds = new Set(localSubs.map(x => x.taskId).filter(Boolean));
  const filtered = state.dailyTasks.filter(t => selectedSubject === 'all' || t.subjectId === selectedSubject);
  document.getElementById('tabTaskCount').textContent = filtered.length;

  const subjTitle = selectedSubject === 'all' ? '全部 7 科' : state.subjects.find(s => s.id === selectedSubject)?.name;
  document.getElementById('taskPanelTitle').textContent = `📅 指定教材頁數與考卷任務（${subjTitle}）`;

  document.getElementById('taskList').innerHTML = filtered.map(t => {
    const effectiveStatus = t.status === 'verified' ? 'verified' : (subTaskIds.has(t.id) || t.status === 'pending_review' ? 'pending_review' : 'assigned');
    const statusBadge = effectiveStatus === 'verified'
      ? `<span class="badge badge-core">✓ AI 助教已驗收通過</span>`
      : effectiveStatus === 'pending_review'
      ? `<span class="badge badge-p1">⏳ 已上傳・待助教批改</span>`
      : `<span class="badge badge-muted">📝 待完成並上傳照片</span>`;

    return `<div class="log-item ${effectiveStatus}">
      <div style="flex:1;min-width:240px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="badge badge-p2 mono">${t.date.slice(5)} (${t.weekday})</span>
          <span class="badge badge-p0">${t.subject} · ${t.unit}</span>
          ${statusBadge}
        </div>
        <div style="font-weight:800;font-size:16.5px;color:var(--ink);">${t.task}</div>
        <div style="color:var(--ink-muted);font-size:14px;margin-top:4px;">驗收重點：${t.focus}</div>
        ${t.feedback ? `<div style="margin-top:6px;color:var(--emerald-dark);font-weight:700;font-size:14px;">💬 助教批改回饋：${t.feedback}</div>` : ''}
      </div>
      ${effectiveStatus !== 'verified' ? `<button class="mini-upload-btn go-upload-btn" data-subj="${t.subjectId}" data-taskid="${t.id}">📤 上傳作答</button>` : ''}
    </div>`;
  }).join('');
}

function renderUnits() {
  const filtered = state.units.filter(u => selectedSubject === 'all' || u.subjectId === selectedSubject);
  document.getElementById('tabUnitCount').textContent = filtered.length;
  const subjTitle = selectedSubject === 'all' ? '全部 7 科' : state.subjects.find(s => s.id === selectedSubject)?.name;
  document.getElementById('unitPanelTitle').textContent = `📚 各科單元三階實證驗收（${subjTitle}｜唯讀，憑考卷／講義照片解鎖）`;

  document.getElementById('unitList').innerHTML = filtered.map(u => {
    const pct = unitPct(u);
    const subjName = state.subjects.find(s => s.id === u.subjectId)?.name || '';
    return `<div class="unit-card ${pct === 100 ? 'done-100' : ''}">
      <div class="unit-head">
        <div class="unit-title-wrap">
          <span class="unit-code mono">${subjName} ${u.code}</span>
          <span class="unit-title">${u.title}</span>
          <span class="badge badge-p2">${u.schoolStatus}</span>
        </div>
        <div class="unit-pct mono">${pct}%</div>
      </div>
      <div style="font-size:14.5px;font-weight:700;color:var(--cobalt);margin-bottom:8px;">📖 ${u.schedule}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--emerald);"></div></div>

      <div class="stage-row">
        <div class="stage-pill ${u.stages.concept ? 'verified' : ''}">
          <span>① 觀念建立</span><span class="mono">${u.stages.concept ? '✓ +30%' : '🔒 30%'}</span>
        </div>
        <div class="stage-pill ${u.stages.practice ? 'verified' : ''}">
          <span>② 講義／考卷實作</span><span class="mono">${u.stages.practice ? '✓ +40%' : '🔒 40%'}</span>
        </div>
        <div class="stage-pill ${u.stages.explain ? 'verified' : ''}">
          <span>③ 錯題複驗清零</span><span class="mono">${u.stages.explain ? '✓ +30%' : '🔒 30%'}</span>
        </div>
      </div>

      <div class="evidence-bar">
        <span>🔍 驗收依據：${u.evidence || '待上傳作答照片'}</span>
        ${pct < 100 ? `<button class="mini-upload-btn go-upload-btn" data-subj="${u.subjectId}" data-unitlabel="${subjName} ${u.code} ${u.title}">📤 繳交此單元</button>` : ''}
      </div>

      <div class="unit-details">
        <div class="detail-box"><div class="detail-label">📘 核心重點</div><div style="white-space:pre-line;">${u.concepts}</div></div>
        <div class="detail-box trap"><div class="detail-label">⚠️ 常錯陷阱</div><div style="white-space:pre-line;">${u.traps}</div></div>
      </div>
    </div>`;
  }).join('');
}

function renderWeaknesses() {
  const filtered = state.weaknesses.filter(w => selectedSubject === 'all' || w.subjectId === selectedSubject);
  const openCount = filtered.filter(w => !w.resolved).length;
  document.getElementById('tabWeakCount').textContent = openCount;

  document.getElementById('weakGrid').innerHTML = filtered.map(w => `<div class="weak-card ${w.resolved ? 'resolved' : ''}">
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <span class="mono" style="font-weight:800;color:var(--ink-muted);">${w.id} · ${w.subject}</span>
        <span class="badge ${w.resolved ? 'badge-core' : 'badge-p0'}">${w.resolved ? '✓ 已驗證消滅' : w.category}</span>
      </div>
      <div style="font-weight:900;font-size:17px;margin-bottom:6px;">${w.unit}</div>
      <div style="color:var(--ink-muted);">${w.tip}</div>
    </div>
    <div style="font-size:13.5px;font-weight:700;color:${w.resolved ? 'var(--emerald-dark)' : 'var(--coral)'};padding-top:10px;border-top:1px dashed var(--border);">
      🔒 解鎖條件：${w.verifyRule || '須上傳同型題重算全對後由 AI 助教標記消滅'}
    </div>
  </div>`).join('');
}

function renderSubmissions(localSubs) {
  const allSubs = [...localSubs, ...(state.submissions || [])];
  document.getElementById('tabSubCount').textContent = allSubs.length;
  document.getElementById('submissionList').innerHTML = allSubs.map(s => {
    const isVer = s.status === 'verified';
    return `<div class="log-item ${isVer ? 'verified' : 'pending_review'}">
      <div style="flex:1;">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
          <span class="mono" style="font-size:13px;color:var(--ink-light);">${s.date}</span>
          <span class="badge badge-p2">${s.subject}</span>
          <span class="badge ${isVer ? 'badge-core' : 'badge-p1'}">${isVer ? '✓ 已批改並更新進度' : '⏳ 已送入私有佇列・待 AI 助教定時批改'}</span>
        </div>
        <div style="font-weight:800;font-size:16px;">${s.title}</div>
        <div style="color:var(--ink-muted);font-size:14px;margin-top:4px;">${s.summary || ''}</div>
      </div>
    </div>`;
  }).join('');
}

function renderLogs() {
  const filtered = state.dailyLogs.filter(l => selectedSubject === 'all' || l.subjectId === selectedSubject);
  document.getElementById('tabLogCount').textContent = filtered.length;
  document.getElementById('logList').innerHTML = filtered.map(l => {
    const isVer = l.status === 'verified';
    return `<div class="log-item ${isVer ? 'verified' : ''}">
      <div style="flex:1;">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
          <span class="mono" style="font-size:13.5px;color:var(--ink-light);">${l.date} (${l.weekday})</span>
          <span class="badge badge-p2">${l.subject}</span>
          <span class="badge ${isVer ? 'badge-core' : 'badge-muted'}">${isVer ? '✓ 已隨堂完成' : '📌 最新聯絡簿進度'}</span>
        </div>
        <div style="font-weight:800;font-size:16px;">${l.content}</div>
        ${l.quiz ? `<div style="margin-top:6px;display:inline-block;background:var(--coral-tint);color:var(--coral);font-weight:800;font-size:13.5px;padding:3px 10px;border-radius:6px;">📌 小考範圍：${l.quiz}</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

async function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
          dataUrl,
          base64: dataUrl.split(',')[1]
        });
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleFileSelect(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  document.getElementById('uploadStatusMsg').textContent = '正在壓縮處理照片...';
  stagedFiles = [];
  for (const f of files) {
    const compressed = await compressImage(f);
    stagedFiles.push(compressed);
  }
  document.getElementById('previewGrid').innerHTML = stagedFiles.map((f, idx) => `
    <div class="preview-thumb">
      <img src="${f.dataUrl}" alt="preview ${idx + 1}" />
      <div class="mono" style="margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">第 ${idx + 1} 張</div>
    </div>
  `).join('');
  document.getElementById('uploadStatusMsg').textContent = `已準備 ${stagedFiles.length} 張清晰照片`;
}

async function ghPutFile(owner, repo, path, base64Content, message, token) {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ message, content: base64Content, branch: 'main' })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  return res.json();
}

async function submitWorkToGitHub() {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!token) {
    showToast('請先由家長在下方設定一次 GitHub 收件連線金鑰');
    document.getElementById('ghTokenInput').focus();
    return;
  }
  if (!stagedFiles.length) {
    showToast('請先拍照或選取至少 1 張考卷／作業照片');
    return;
  }

  const btn = document.getElementById('btnSubmitWork');
  const msgEl = document.getElementById('uploadStatusMsg');
  btn.disabled = true;

  try {
    const subjId = document.getElementById('upSubject').value;
    const subjObj = state.subjects.find(s => s.id === subjId);
    const taskId = document.getElementById('upTaskSelect').value;
    const taskObj = state.dailyTasks.find(t => t.id === taskId);
    const customTitle = document.getElementById('upCustomTitle').value.trim();
    const studentNote = document.getElementById('upNote').value.trim();

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const subId = `SUB-${stamp}`;
    const owner = state.meta.githubOwner || 'ben777tpe';
    const repo = state.meta.submissionsRepo || 'jasmine-submissions';

    const uploadedPaths = [];
    for (let i = 0; i < stagedFiles.length; i++) {
      msgEl.textContent = `正在上傳照片 (${i + 1}/${stagedFiles.length})...`;
      const imgPath = `submissions/${dateStr}/${subId}_p${i + 1}.jpg`;
      await ghPutFile(owner, repo, imgPath, stagedFiles[i].base64, `Upload ${subjObj.name} page ${i + 1}`, token);
      uploadedPaths.push(imgPath);
    }

    const titleText = customTitle || (taskObj ? `${taskObj.unit}：${taskObj.task}` : `${subjObj.name} 平時考卷／作業`);
    const manifest = {
      id: subId,
      submittedAt: now.toISOString(),
      date: dateStr,
      subjectId: subjId,
      subject: subjObj.name,
      taskId: taskId || null,
      title: titleText,
      studentNote,
      files: uploadedPaths,
      status: 'pending_review'
    };

    msgEl.textContent = '正在建立 AI 助教批改任務單...';
    const manifestB64 = btoa(unescape(encodeURIComponent(JSON.stringify(manifest, null, 2))));
    await ghPutFile(owner, repo, `submissions/${dateStr}/${subId}.json`, manifestB64, `Submission manifest ${subId}`, token);

    const localSubs = getLocalPendingSubs();
    localSubs.unshift({
      id: subId,
      date: dateStr,
      subjectId: subjId,
      subject: subjObj.name,
      taskId: taskId || null,
      title: titleText,
      status: 'pending_review',
      summary: `已上傳 ${uploadedPaths.length} 張照片${studentNote ? '｜備註：' + studentNote : ''}`
    });
    localStorage.setItem(LOCAL_SUBS_KEY, JSON.stringify(localSubs.slice(0, 20)));

    stagedFiles = [];
    document.getElementById('previewGrid').innerHTML = '';
    document.getElementById('upCustomTitle').value = '';
    document.getElementById('upNote').value = '';
    msgEl.textContent = '🎉 繳交成功！AI 助教將於定時巡檢批改並自動更新進度 %';
    showToast('🎉 已成功送入 GitHub 私有批改佇列！');
    renderAll();
  } catch (err) {
    msgEl.textContent = `❌ 上傳失敗：${err.message}`;
    showToast('上傳失敗，請檢查金鑰權限');
  } finally {
    btn.disabled = false;
  }
}

function switchTab(name, btn) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('panel-' + name).classList.add('active');
  if (btn) btn.classList.add('active');
}

function showToast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2400);
}

init();
