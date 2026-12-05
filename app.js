const GH_CONFIG_KEY = 'jasmine_gh_upload_config_v2';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v2';

let data = null;
let activeView = 'overview'; // overview | subject | tasks | weaknesses | logs | uploads
let selectedSubjectId = 'science';
let logSubjectFilter = 'all';
let weakSubjectFilter = 'all';
let uploadModalOpen = false;
let settingsModalOpen = false;
let selectedFiles = [];
let uploadPreset = { subjectId: 'science', type: 'exam', target: '' };
let isUploading = false;

function getGhConfig() {
  try {
    const raw = localStorage.getItem(GH_CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {
    owner: 'ben777tpe',
    repo: 'jasmine-submissions',
    branch: 'main',
    token: ''
  };
}

function saveGhConfig(cfg) {
  localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
}

function getLocalUploads() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_UPLOADS_KEY) || '[]');
  } catch (_) {
    return [];
  }
}

function addLocalUpload(record) {
  const list = getLocalUploads();
  list.unshift(record);
  localStorage.setItem(LOCAL_UPLOADS_KEY, JSON.stringify(list.slice(0, 60)));
}

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayAndUpcomingTasks(tasks) {
  const todayStr = getTodayStr();
  const todayMatches = tasks.filter(t => t.date === todayStr);
  if (todayMatches.length) {
    return {
      dateLabel: todayStr,
      todayTasks: todayMatches,
      futureTasks: tasks.filter(t => t.date > todayStr)
    };
  }
  const nextPending = tasks.find(t => t.status !== 'verified');
  if (nextPending) {
    const sameDay = tasks.filter(t => t.date === nextPending.date);
    return {
      dateLabel: nextPending.date,
      todayTasks: sameDay,
      futureTasks: tasks.filter(t => t.date > nextPending.date)
    };
  }
  return { dateLabel: todayStr, todayTasks: [], futureTasks: [] };
}

function unitPct(u) {
  return (u.stages.concept ? 30 : 0) + (u.stages.practice ? 40 : 0) + (u.stages.explain ? 30 : 0);
}

function subjectStats(subjectId) {
  const units = data.units.filter(u => u.subjectId === subjectId);
  const pct = units.length
    ? Math.round(units.reduce((sum, u) => sum + unitPct(u), 0) / units.length)
    : 0;
  const doneUnits = units.filter(u => unitPct(u) === 100).length;
  const activeWeak = data.weaknesses.filter(w => w.subjectId === subjectId && w.status !== 'resolved');
  const resolvedWeak = data.weaknesses.filter(w => w.subjectId === subjectId && w.status === 'resolved');
  const logs = data.dailyLogs.filter(l => l.subjectId === subjectId);
  const upcomingQuizzes = logs.filter(l => l.quiz && l.status !== 'verified');
  const tasks = data.dailyTasks.filter(t => t.subjectId === subjectId);
  const localPending = getLocalUploads().filter(u => u.subjectId === subjectId && u.status === 'pending_review');
  return {
    units,
    pct,
    doneUnits,
    activeWeak,
    resolvedWeak,
    logs,
    upcomingQuizzes,
    tasks,
    localPendingCount: localPending.length
  };
}

function allSubmissionsMerged() {
  const remote = Array.isArray(data.submissions) ? data.submissions : [];
  const local = getLocalUploads();
  const seen = new Set(remote.map(r => r.id));
  const merged = [...remote];
  for (const item of local) {
    if (!seen.has(item.id)) merged.unshift(item);
  }
  return merged;
}

function ringSvg(pct, color, large = false) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = c - (c * clamped) / 100;
  return `
    <div class="ring-wrap ${large ? 'lg' : ''}">
      <svg class="ring-svg" viewBox="0 0 68 68" aria-hidden="true">
        <circle class="ring-bg" cx="34" cy="34" r="${r}"></circle>
        <circle class="ring-fg" cx="34" cy="34" r="${r}" stroke="${color}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
      </svg>
      <div class="ring-text mono">${clamped}%</div>
    </div>
  `;
}

function priorityClass(p) {
  if (p === 'P0') return 'pill-p0';
  if (p === 'P1') return 'pill-p1';
  if (p === 'CORE') return 'pill-core';
  return 'pill-p2';
}

function statusChipHtml(status) {
  if (status === 'verified') return '<span class="status-chip status-verified">✓ 已批改驗收</span>';
  if (status === 'uploaded' || status === 'pending_review') return '<span class="status-chip status-uploaded">🟡 已上傳待批改</span>';
  if (status === 'retry') return '<span class="status-chip status-retry">🔁 需訂正重算</span>';
  return '<span class="status-chip status-pending">🔒 待上傳作答</span>';
}

function showToast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function openUploadModal(subjectId = 'science', type = 'exam', target = '') {
  uploadPreset = { subjectId, type, target };
  selectedFiles = [];
  uploadModalOpen = true;
  render();
}

function closeUploadModal() {
  uploadModalOpen = false;
  selectedFiles = [];
  render();
}

function openSettingsModal() {
  settingsModalOpen = true;
  render();
}

function closeSettingsModal() {
  settingsModalOpen = false;
  render();
}

function openSubject(subjectId) {
  selectedSubjectId = subjectId;
  activeView = 'subject';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchView(view) {
  activeView = view;
  render();
}

async function compressImageIfNeeded(file) {
  if (!file.type.startsWith('image/')) {
    return {
      name: file.name,
      mime: file.type || 'application/octet-stream',
      base64: await fileToBase64(file)
    };
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1800;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
      resolve({
        name: cleanName,
        mime: 'image/jpeg',
        base64: dataUrl.split(',')[1]
      });
    };
    img.onerror = async () => {
      URL.revokeObjectURL(url);
      try {
        resolve({ name: file.name, mime: file.type, base64: await fileToBase64(file) });
      } catch (e) {
        reject(e);
      }
    };
    img.src = url;
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

async function githubPutFile(cfg, path, base64Content, message) {
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message,
      content: base64Content,
      branch: cfg.branch || 'main'
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub API ${res.status}: ${errText.slice(0, 160)}`);
  }
  return res.json();
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  if (isUploading) return;

  const cfg = getGhConfig();
  if (!cfg.token || !cfg.owner || !cfg.repo) {
    showToast('請先點右上角「⚙️ 上傳設定」填入 GitHub Fine-Grained Token');
    openSettingsModal();
    return;
  }
  if (!selectedFiles.length) {
    showToast('請先選擇考卷照片或 PDF 檔案');
    return;
  }

  const subjectId = document.getElementById('upSubject').value;
  const type = document.getElementById('upType').value;
  const target = document.getElementById('upTarget').value.trim();
  const note = document.getElementById('upNote').value.trim();
  const subj = data.subjects.find(s => s.id === subjectId);

  isUploading = true;
  render();

  try {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const subId = `SUB-${stamp}-${subjectId}`;
    const uploadedPaths = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const processed = await compressImageIfNeeded(selectedFiles[i]);
      const ext = processed.name.includes('.') ? processed.name.split('.').pop().toLowerCase() : 'jpg';
      const filePath = `submissions/${dateStr}/${subId}_${i + 1}.${ext}`;
      await githubPutFile(
        cfg,
        filePath,
        processed.base64,
        `upload(${subjectId}): ${target || type} #${i + 1}`
      );
      uploadedPaths.push(filePath);
    }

    const manifest = {
      id: subId,
      uploadedAt: now.toISOString(),
      date: dateStr,
      subjectId,
      subjectName: subj ? subj.name : subjectId,
      type,
      target: target || '未填寫單元／頁碼',
      note,
      files: uploadedPaths,
      repo: `${cfg.owner}/${cfg.repo}`,
      status: 'pending_review'
    };

    await githubPutFile(
      cfg,
      `submissions/${dateStr}/${subId}.json`,
      utf8ToBase64(JSON.stringify(manifest, null, 2)),
      `manifest(${subjectId}): ${subId}`
    );

    addLocalUpload(manifest);
    isUploading = false;
    closeUploadModal();
    showToast(`✓ 已上傳 ${uploadedPaths.length} 份檔案至 GitHub，等待定時助教批改！`);
  } catch (err) {
    isUploading = false;
    render();
    showToast(`上傳失敗：${err.message}`);
  }
}

function handleSettingsSubmit(e) {
  e.preventDefault();
  const owner = document.getElementById('cfgOwner').value.trim();
  const repo = document.getElementById('cfgRepo').value.trim();
  const branch = document.getElementById('cfgBranch').value.trim() || 'main';
  const token = document.getElementById('cfgToken').value.trim();
  saveGhConfig({ owner, repo, branch, token });
  closeSettingsModal();
  showToast('✓ 已儲存本機上傳設定（僅存於此裝置瀏覽器）');
}

function renderTaskCard(t, localUploads) {
  const hasLocal = localUploads.some(
    u => u.subjectId === t.subjectId && (u.target.includes(t.unitCode) || u.target.includes(t.title))
  );
  const effStatus = t.status === 'verified' ? 'verified' : (hasLocal ? 'uploaded' : t.status);
  return `
    <div class="task-card ${effStatus}">
      <div style="flex:1;min-width:240px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
          <span class="unit-code mono">${t.date} (${t.weekday})</span>
          <span class="pill pill-neutral">${t.subject}</span>
          <span style="font-size:16.5px;font-weight:900;">${t.title}</span>
          ${statusChipHtml(effStatus)}
        </div>
        <div style="font-size:15px;color:var(--ink-muted);">${t.pages}</div>
        ${t.feedback ? `<div style="font-size:13.5px;color:var(--emerald-dark);margin-top:4px;font-weight:700;">助教回饋：${t.feedback}</div>` : ''}
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-upload-preset="${t.subjectId}|homework|${t.unitCode} ${t.title}">📸 上傳作答</button>
    </div>
  `;
}

function renderOverview() {
  const totalUnits = data.units.length;
  const avgPct = totalUnits
    ? Math.round(data.units.reduce((s, u) => s + unitPct(u), 0) / totalUnits)
    : 0;
  const activeWeak = data.weaknesses.filter(w => w.status !== 'resolved');
  const resolvedWeak = data.weaknesses.filter(w => w.status === 'resolved');
  const weakPct = data.weaknesses.length
    ? Math.round((resolvedWeak.length / data.weaknesses.length) * 100)
    : 0;
  const mergedUploads = allSubmissionsMerged();
  const pendingUploads = mergedUploads.filter(u => u.status === 'pending_review').length;
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks } = getTodayAndUpcomingTasks(data.dailyTasks);

  const subjectCards = data.subjects.map(s => {
    const st = subjectStats(s.id);
    const nextQuiz = st.upcomingQuizzes[0];
    return `
      <button type="button" class="subj-box" style="--subj-accent:${s.accent};--subj-tint:${s.accentTint}" data-open-subject="${s.id}">
        <div class="subj-box-top">
          <div class="subj-title-group">
            <div class="subj-icon">${s.icon}</div>
            <div>
              <div class="subj-name">${s.name}<span class="subj-weight mono">×${s.weight}</span></div>
              <div class="subj-scope">${s.textbook}</div>
            </div>
          </div>
          <span class="pill ${priorityClass(s.priority)}">${s.priorityLabel}</span>
        </div>

        <div class="subj-metrics">
          ${ringSvg(st.pct, s.accent)}
          <div class="subj-metric-lines">
            <div class="score-row mono">
              <span style="color:var(--ink-muted)">二段 ${s.prevScore}</span>
              <span style="color:${s.accent}">目標 ${s.targetScore}+</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${st.pct}%;background:${s.accent}"></div>
            </div>
            <div style="font-size:12.5px;color:var(--ink-muted);display:flex;justify-content:space-between;">
              <span>已驗收單元 ${st.doneUnits}/${st.units.length}</span>
              <span>聯絡簿 ${st.logs.length} 筆</span>
            </div>
          </div>
        </div>

        <div class="subj-pills">
          <span class="pill ${st.activeWeak.length ? 'pill-p0' : 'pill-core'}">
            ${st.activeWeak.length ? `⚠️ 待清零弱點 ${st.activeWeak.length}` : '✓ 目前無紅燈弱點'}
          </span>
          ${nextQuiz ? `<span class="pill pill-p1">📌 ${nextQuiz.quiz}</span>` : ''}
          ${st.localPendingCount ? `<span class="pill pill-p1">🟡 待批改 ${st.localPendingCount} 份</span>` : ''}
        </div>

        <div class="subj-footer">
          <span>點選進入${s.name}進度與弱點</span>
          <span>→</span>
        </div>
      </button>
    `;
  }).join('');

  return `
    <div class="section-head" style="margin-top:16px;">
      <div>
        <div class="section-title">📌 今日任務（${dateLabel}）</div>
        <div class="section-sub">只列出今天要完成的事；寫完直接點右側拍照上傳，批改後自動推進進度。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日無額外指定頁數任務，可依聯絡簿進度複習並上傳考卷。</div>'}
    </div>

    <div class="section-head">
      <div>
        <div class="section-title">📚 全科學習進度（共 ${data.subjects.length} 科，點選進入各科）</div>
        <div class="section-sub">每個科目方塊外部直接顯示視覺化進度與弱點狀態。</div>
      </div>
    </div>

    <div class="subjects-grid">${subjectCards}</div>

    <div class="kpi-grid" style="margin-top:20px;">
      <div class="kpi-card">
        <div>
          <div class="kpi-label">全科已驗收進度</div>
          <div class="kpi-value mono" style="color:var(--emerald)">${avgPct}%</div>
          <div class="kpi-sub">考卷與作答批改驅動</div>
        </div>
        ${ringSvg(avgPct, 'var(--emerald)')}
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">待清零弱點數</div>
          <div class="kpi-value mono" style="color:var(--coral)">${activeWeak.length}</div>
          <div class="kpi-sub">已清零 ${resolvedWeak.length} / ${data.weaknesses.length} 項</div>
        </div>
        ${ringSvg(weakPct, 'var(--coral)')}
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">待批改上傳檔案</div>
          <div class="kpi-value mono" style="color:var(--amber)">${pendingUploads}</div>
          <div class="kpi-sub">累計上傳 ${mergedUploads.length} 份</div>
        </div>
        <div style="font-size:32px">📤</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">二段基準 → 目標</div>
          <div class="kpi-value mono" style="color:var(--cobalt)">${data.meta.baselineAvg}</div>
          <div class="kpi-sub">前標 ${data.meta.frontTargetAvg} ｜ 頂標 ${data.meta.topTargetAvg}</div>
        </div>
        <div style="font-size:32px">🎯</div>
      </div>
    </div>
  `;
}

function renderSubjectDetail() {
  const s = data.subjects.find(x => x.id === selectedSubjectId) || data.subjects[0];
  const st = subjectStats(s.id);
  const localUploads = getLocalUploads().filter(u => u.subjectId === s.id);
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(st.tasks);

  const switcher = data.subjects.map(item => `
    <button type="button" class="subj-chip ${item.id === s.id ? 'active' : ''}" data-open-subject="${item.id}">
      ${item.icon} ${item.name} (${subjectStats(item.id).pct}%)
    </button>
  `).join('');

  const tasksHtml = st.tasks.length ? `
    <div class="section-head">
      <div>
        <div class="section-title">📅 本科今日任務（${dateLabel}）</div>
        <div class="section-sub">只顯示今天要寫的頁數；未來排程預設收合不干擾。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日無本科額外指定頁數任務。</div>'}
    </div>
    ${futureTasks.length ? `
      <details style="margin-top:10px;">
        <summary class="btn btn-sm" style="display:inline-flex;list-style:none;">▸ 檢視後續排程（共 ${futureTasks.length} 項）</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
          ${futureTasks.map(t => renderTaskCard(t, localUploads)).join('')}
        </div>
      </details>
    ` : ''}
  ` : '';

  const unitsHtml = st.units.map(u => {
    const pct = unitPct(u);
    return `
      <div class="unit-card ${pct === 100 ? 'done-100' : ''}">
        <div class="unit-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="unit-code mono">${u.code}</span>
            <span class="unit-title">${u.title}</span>
            <span class="pill pill-neutral">${u.schoolStatus}</span>
          </div>
          <div class="unit-pct mono">${pct}%</div>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${s.accent}"></div>
        </div>
        <div class="stage-track" title="系統唯讀驗收：上傳考卷或作答批改後自動解鎖">
          <div class="stage-pill ${u.stages.concept ? 'verified' : ''}">
            <span>① 觀念建立</span>
            <span class="mono">${u.stages.concept ? '✓ 30%' : '🔒 0%'}</span>
          </div>
          <div class="stage-pill ${u.stages.practice ? 'verified' : ''}">
            <span>② 題目實作</span>
            <span class="mono">${u.stages.practice ? '✓ 40%' : '🔒 0%'}</span>
          </div>
          <div class="stage-pill ${u.stages.explain ? 'verified' : ''}">
            <span>③ 錯題清零</span>
            <span class="mono">${u.stages.explain ? '✓ 30%' : '🔒 0%'}</span>
          </div>
        </div>
        <div class="evidence-row">
          <span>🔎 <strong>驗收依據：</strong>${u.evidence}</span>
          <button type="button" class="btn btn-sm" data-upload-preset="${s.id}|exam|${u.code} ${u.title}">📸 上傳本單元考卷／作答</button>
        </div>
        <div class="detail-boxes">
          <div class="info-box"><div class="info-box-title">📘 核心觀念</div>${u.concepts}</div>
          <div class="info-box trap"><div class="info-box-title">⚠️ 段考陷阱</div>${u.traps}</div>
        </div>
      </div>
    `;
  }).join('');

  const weakHtml = st.activeWeak.length || st.resolvedWeak.length ? `
    <div class="section-head">
      <div class="section-title">🛡️ 本科弱點排雷清單（${st.activeWeak.length} 項待清零）</div>
    </div>
    <div class="weak-grid">
      ${[...st.activeWeak, ...st.resolvedWeak].map(w => `
        <div class="weak-card ${w.status === 'resolved' ? 'resolved' : ''}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="mono" style="font-size:13px;font-weight:800;color:var(--ink-muted);">${w.id} · ${w.addedDate}</span>
              <span class="pill ${w.status === 'resolved' ? 'pill-core' : 'pill-p0'}">${w.status === 'resolved' ? '✓ 驗收清零' : w.category}</span>
            </div>
            <div style="font-size:16.5px;font-weight:900;margin-bottom:6px;">${w.unit}</div>
            <div style="font-size:14.5px;color:var(--ink-muted);margin-bottom:8px;">${w.tip}</div>
            <div style="font-size:13px;color:var(--ink-light);">依據：${w.evidence}</div>
          </div>
          ${w.status === 'resolved' ? '' : `<button type="button" class="btn btn-sm" data-upload-preset="${s.id}|correction|${w.id} ${w.unit}">📸 上傳訂正重算以清零</button>`}
        </div>
      `).join('')}
    </div>
  ` : '';

  const logsHtml = st.logs.length ? `
    <div class="section-head">
      <div class="section-title">📓 近期學校聯絡簿紀錄</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${st.logs.map(l => `
        <div class="task-card ${l.status === 'verified' ? 'verified' : ''}">
          <div>
            <div style="font-size:15.5px;font-weight:800;">${l.content}</div>
            ${l.quiz ? `<div style="margin-top:4px;"><span class="pill pill-p0">📌 小考：${l.quiz}</span></div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="mono" style="font-size:13.5px;color:var(--ink-light);">${l.date} (${l.weekday})</span>
            ${statusChipHtml(l.status === 'verified' ? 'verified' : 'pending')}
          </div>
        </div>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="subject-switcher">
      <button type="button" class="subj-chip" data-view="overview">← 全科總覽</button>
      ${switcher}
    </div>

    <div class="detail-header" style="border-left:6px solid ${s.accent}">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
        ${ringSvg(st.pct, s.accent, true)}
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-size:26px;font-weight:900;">${s.icon} ${s.name}</span>
            <span class="pill ${priorityClass(s.priority)}">${s.priorityLabel}</span>
            <span class="pill pill-neutral mono">權數 ×${s.weight}</span>
          </div>
          <div style="font-size:15px;color:var(--ink-muted);margin-top:4px;">${s.textbook} ｜ 二段 <strong>${s.prevScore}</strong> → 目標 <strong style="color:${s.accent}">${s.targetScore}+</strong></div>
          <div style="font-size:14px;color:var(--ink-light);margin-top:2px;">${s.note}</div>
        </div>
      </div>
      <button type="button" class="btn btn-primary" data-upload-preset="${s.id}|exam|">📸 上傳${s.name}考卷／作答</button>
    </div>

    ${tasksHtml}

    <div class="section-head">
      <div>
        <div class="section-title">📚 章節單元驗收進度（🔒 系統唯讀）</div>
        <div class="section-sub">無法手動勾選跳關；上傳作答或考卷並經 AI 助教批改後自動更新百分比。</div>
      </div>
    </div>
    <div class="two-col-grid">${unitsHtml}</div>

    ${weakHtml}
    ${logsHtml}
  `;
}

function renderTasksView() {
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks);
  return `
    <div class="section-head">
      <div>
        <div class="section-title">📅 今日任務（${dateLabel}）</div>
        <div class="section-sub">只列出當天需要完成的項目；完成後直接上傳，批改後自動調整後續進度。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日無排定任務。</div>'}
    </div>
    ${futureTasks.length ? `
      <details style="margin-top:16px;">
        <summary class="btn btn-sm" style="display:inline-flex;list-style:none;">▸ 檢視後續排程（共 ${futureTasks.length} 項，預設收合）</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
          ${futureTasks.map(t => renderTaskCard(t, localUploads)).join('')}
        </div>
      </details>
    ` : ''}
  `;
}

function renderWeaknessesView() {
  const list = data.weaknesses.filter(w => weakSubjectFilter === 'all' || w.subjectId === weakSubjectFilter);
  return `
    <div class="section-head">
      <div>
        <div class="section-title">🛡️ 跨科動態弱點排雷庫（🔒 批改驅動）</div>
        <div class="section-sub">每次考卷或作業批改後自動更新；必須上傳訂正重算並通過驗證才會標記清零。</div>
      </div>
    </div>
    <div class="subject-switcher" style="margin-bottom:14px;">
      <button type="button" class="subj-chip ${weakSubjectFilter === 'all' ? 'active' : ''}" data-weak-filter="all">全部科目</button>
      ${data.subjects.map(s => `
        <button type="button" class="subj-chip ${weakSubjectFilter === s.id ? 'active' : ''}" data-weak-filter="${s.id}">${s.name}</button>
      `).join('')}
    </div>
    <div class="weak-grid">
      ${list.length ? list.map(w => `
        <div class="weak-card ${w.status === 'resolved' ? 'resolved' : ''}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="mono" style="font-size:13px;font-weight:800;color:var(--ink-muted);">${w.id} · ${w.subject}</span>
              <span class="pill ${w.status === 'resolved' ? 'pill-core' : 'pill-p0'}">${w.status === 'resolved' ? '✓ 已驗收清零' : w.category}</span>
            </div>
            <div style="font-size:17px;font-weight:900;margin-bottom:6px;">${w.unit}</div>
            <div style="font-size:14.5px;color:var(--ink-muted);margin-bottom:8px;">${w.tip}</div>
            <div style="font-size:13px;color:var(--ink-light);">診斷依據：${w.evidence}</div>
          </div>
          ${w.status === 'resolved' ? '' : `<button type="button" class="btn btn-sm" data-upload-preset="${w.subjectId}|correction|${w.id} ${w.unit}">📸 上傳訂正重算驗收</button>`}
        </div>
      `).join('') : '<div class="card">此科目目前尚無紅燈弱點紀錄。</div>'}
    </div>
  `;
}

function renderLogsView() {
  const list = data.dailyLogs.filter(l => logSubjectFilter === 'all' || l.subjectId === logSubjectFilter);
  return `
    <div class="section-head">
      <div>
        <div class="section-title">📓 每日聯絡簿自動同步紀錄</div>
        <div class="section-sub">最後同步日期：${data.meta.lastContactBookDate}（每個上課日收到聯絡簿後自動同步更新）</div>
      </div>
    </div>
    <div class="subject-switcher" style="margin-bottom:14px;">
      <button type="button" class="subj-chip ${logSubjectFilter === 'all' ? 'active' : ''}" data-log-filter="all">全部科目</button>
      ${data.subjects.map(s => `
        <button type="button" class="subj-chip ${logSubjectFilter === s.id ? 'active' : ''}" data-log-filter="${s.id}">${s.name}</button>
      `).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${list.map(l => `
        <div class="task-card ${l.status === 'verified' ? 'verified' : ''}">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="pill pill-neutral">${l.subject}</span>
              <span style="font-size:15.5px;font-weight:800;">${l.content}</span>
            </div>
            ${l.quiz ? `<div style="margin-top:6px;"><span class="pill pill-p0">📌 測驗：${l.quiz}</span></div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="mono" style="font-size:13.5px;color:var(--ink-light);">${l.date} (${l.weekday})</span>
            ${statusChipHtml(l.status === 'verified' ? 'verified' : 'pending')}
            <button type="button" class="btn btn-sm" data-upload-preset="${l.subjectId}|exam|${l.date} ${l.content}">📸 上傳</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderUploadsView() {
  const list = allSubmissionsMerged();
  const cfg = getGhConfig();
  return `
    <div class="section-head">
      <div>
        <div class="section-title">📤 考卷與作答上傳紀錄</div>
        <div class="section-sub">上傳至 GitHub（目前目標：<code>${cfg.owner}/${cfg.repo}</code>），定時 AI 助教掃描批改後更新全站進度與弱點。</div>
      </div>
      <button type="button" class="btn btn-primary" data-upload-preset="science|exam|">📸 立即上傳新考卷</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${list.length ? list.map(item => `
        <div class="task-card ${item.status === 'verified' ? 'verified' : 'uploaded'}">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="pill pill-neutral">${item.subjectName}</span>
              <span style="font-size:16px;font-weight:900;">${item.target}</span>
              ${statusChipHtml(item.status)}
            </div>
            <div style="font-size:13.5px;color:var(--ink-muted);">
              檔案數：${(item.files || []).length} 份 ｜ 時間：${(item.uploadedAt || item.date).replace('T', ' ').slice(0, 16)}
              ${item.note ? ` ｜ 備註：${item.note}` : ''}
            </div>
            ${item.feedback ? `<div style="font-size:14px;color:var(--emerald-dark);font-weight:700;margin-top:4px;">批改結論：${item.feedback}</div>` : ''}
          </div>
          <span class="mono" style="font-size:12.5px;color:var(--ink-light);">${item.id}</span>
        </div>
      `).join('') : '<div class="card">目前尚無上傳紀錄。點擊右上角「📸 上傳考卷 / 作答」即可拍照直傳 GitHub。</div>'}
    </div>
  `;
}

function renderUploadModal() {
  if (!uploadModalOpen) return '';
  const cfg = getGhConfig();
  const ready = Boolean(cfg.token && cfg.owner && cfg.repo);

  return `
    <div class="modal-backdrop open" id="uploadBackdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-label="上傳考卷或作答">
        <div class="modal-head">
          <div class="modal-title">📸 上傳考卷／作答至 GitHub</div>
          <button type="button" class="btn btn-sm" id="btnCloseUpload">✕</button>
        </div>

        <div class="config-banner ${ready ? 'ok' : 'warn'}">
          ${ready
            ? `✓ 已連結上傳目標：<strong>${cfg.owner}/${cfg.repo}</strong>（僅存於本機瀏覽器）`
            : `⚠️ 尚未設定 GitHub 上傳金鑰。請先點 <button type="button" class="btn btn-sm" id="btnJumpSettings" style="margin-left:6px;">⚙️ 設定金鑰</button>`}
        </div>

        <form id="uploadForm">
          <div class="field">
            <label for="upSubject">科目</label>
            <select class="select" id="upSubject">
              ${data.subjects.map(s => `<option value="${s.id}" ${s.id === uploadPreset.subjectId ? 'selected' : ''}>${s.icon} ${s.name}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label for="upType">上傳類型</label>
            <select class="select" id="upType">
              <option value="exam" ${uploadPreset.type === 'exam' ? 'selected' : ''}>學校考卷 / 小考卷</option>
              <option value="homework" ${uploadPreset.type === 'homework' ? 'selected' : ''}>指定教材頁數作答</option>
              <option value="correction" ${uploadPreset.type === 'correction' ? 'selected' : ''}>弱點錯題訂正重算</option>
              <option value="notes" ${uploadPreset.type === 'notes' ? 'selected' : ''}>課堂講義 / 筆記</option>
            </select>
          </div>

          <div class="field">
            <label for="upTarget">對應單元或頁碼</label>
            <input class="input" id="upTarget" type="text" placeholder="例：5-1 自修 p.170–171 或 國文 L7 注釋小考" value="${escapeHtml(uploadPreset.target)}" required />
          </div>

          <div class="field">
            <label for="upFiles">考卷照片或 PDF（可多選／手機可直接拍照）</label>
            <label class="dropzone" for="upFiles">
              <div style="font-size:15.5px;font-weight:800;margin-bottom:4px;">點擊拍照或選擇檔案（支援 JPG / PNG / HEIC / PDF）</div>
              <div style="font-size:13px;color:var(--ink-muted);">照片會自動最佳化壓縮，確保清晰且快速上傳</div>
              <input id="upFiles" type="file" accept="image/*,.pdf" multiple style="display:none;" />
            </label>
            <div class="preview-list">
              ${selectedFiles.map((f, idx) => `<div class="preview-item"><span>📎 ${escapeHtml(f.name)}</span><button type="button" data-remove-file="${idx}" style="border:none;background:none;cursor:pointer;font-weight:900;color:var(--coral);">✕</button></div>`).join('')}
            </div>
          </div>

          <div class="field">
            <label for="upNote">備註（選填）</label>
            <textarea class="textarea" id="upNote" rows="2" placeholder="例：第 4 題與第 9 題不確定怎麼列式"></textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn" id="btnCancelUpload">取消</button>
            <button type="submit" class="btn btn-primary" ${isUploading ? 'disabled' : ''}>
              ${isUploading ? '上傳中...' : '確認上傳至 GitHub'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderSettingsModal() {
  if (!settingsModalOpen) return '';
  const cfg = getGhConfig();
  return `
    <div class="modal-backdrop open" id="settingsBackdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-label="GitHub 上傳設定">
        <div class="modal-head">
          <div class="modal-title">⚙️ GitHub 上傳設定（一次性）</div>
          <button type="button" class="btn btn-sm" id="btnCloseSettings">✕</button>
        </div>
        <div class="config-banner ok">
          🔒 為了保護考卷照片隱私，建議目標 Repo 使用<strong>私人儲存庫</strong>（例如 <code>jasmine-submissions</code>），並使用只授權該單一 Repo <code>Contents: Read and write</code> 的 Fine-Grained Token。金鑰只存在你這台裝置的瀏覽器內，絕不會寫入公開網頁。
        </div>
        <form id="settingsForm">
          <div class="field">
            <label for="cfgOwner">GitHub 帳號</label>
            <input class="input mono" id="cfgOwner" type="text" value="${escapeHtml(cfg.owner)}" required />
          </div>
          <div class="field">
            <label for="cfgRepo">收件儲存庫名稱（建議私人 Repo）</label>
            <input class="input mono" id="cfgRepo" type="text" value="${escapeHtml(cfg.repo)}" required />
          </div>
          <div class="field">
            <label for="cfgBranch">分支</label>
            <input class="input mono" id="cfgBranch" type="text" value="${escapeHtml(cfg.branch || 'main')}" required />
          </div>
          <div class="field">
            <label for="cfgToken">GitHub Fine-Grained Personal Access Token</label>
            <input class="input mono" id="cfgToken" type="password" placeholder="github_pat_..." value="${escapeHtml(cfg.token)}" required />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn" id="btnCancelSettings">取消</button>
            <button type="submit" class="btn btn-primary">儲存設定</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function render() {
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const { todayTasks } = getTodayAndUpcomingTasks(data.dailyTasks);
  const nextQuiz = data.dailyLogs.find(l => l.quiz && l.status !== 'verified');
  const activeWeakCount = data.weaknesses.filter(w => w.status !== 'resolved').length;
  const uploadCount = allSubmissionsMerged().length;

  let mainContent = '';
  if (activeView === 'overview') mainContent = renderOverview();
  else if (activeView === 'subject') mainContent = renderSubjectDetail();
  else if (activeView === 'tasks') mainContent = renderTasksView();
  else if (activeView === 'weaknesses') mainContent = renderWeaknessesView();
  else if (activeView === 'logs') mainContent = renderLogsView();
  else if (activeView === 'uploads') mainContent = renderUploadsView();

  document.getElementById('app').innerHTML = `
    <div class="container">
      <header class="topbar">
        <div class="brand-block">
          <div class="brand-title">Jasmine's Study Dashboard</div>
          <span class="countdown-pill mono">距三段 ${diffDays} 天</span>
          <span class="sync-pill">聯絡簿同步：${data.meta.lastContactBookDate}</span>
        </div>
        <div class="topbar-actions">
          <button type="button" class="btn btn-primary" id="btnOpenUpload">📸 上傳考卷 / 作答</button>
          <button type="button" class="btn" id="btnOpenSettings" title="設定 GitHub 上傳金鑰">⚙️ 上傳設定</button>
        </div>
      </header>

      <div class="focus-strip">
        <div class="focus-items">
          ${todayTasks[0] ? `<span><span class="focus-tag next">今日任務</span> ${todayTasks[0].subject} ${todayTasks[0].title}</span>` : ''}
          ${nextQuiz ? `<span><span class="focus-tag quiz">近期小考</span> ${nextQuiz.subject}：${nextQuiz.quiz}</span>` : ''}
        </div>
        <span class="focus-tag lock">🔒 系統批改驗收制（不開放手動勾選跳關）</span>
      </div>

      <nav class="nav-bar" aria-label="主導覽">
        <button type="button" class="nav-btn ${activeView === 'overview' || activeView === 'subject' ? 'active' : ''}" data-view="overview">
          全科總覽 <span class="nav-badge mono">${data.subjects.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'tasks' ? 'active' : ''}" data-view="tasks">
          📅 今日任務 <span class="nav-badge mono">${todayTasks.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'weaknesses' ? 'active' : ''}" data-view="weaknesses">
          🛡️ 弱點排雷 <span class="nav-badge mono">${activeWeakCount}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'logs' ? 'active' : ''}" data-view="logs">
          📓 聯絡簿進度 <span class="nav-badge mono">${data.dailyLogs.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'uploads' ? 'active' : ''}" data-view="uploads">
          📤 上傳紀錄 <span class="nav-badge mono">${uploadCount}</span>
        </button>
      </nav>

      <main>${mainContent}</main>
    </div>
    ${renderUploadModal()}
    ${renderSettingsModal()}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btnOpenUpload')?.addEventListener('click', () => {
    openUploadModal(activeView === 'subject' ? selectedSubjectId : 'science', 'exam', '');
  });
  document.getElementById('btnOpenSettings')?.addEventListener('click', openSettingsModal);

  document.querySelectorAll('[data-view]').forEach(el => {
    el.addEventListener('click', () => switchView(el.dataset.view));
  });
  document.querySelectorAll('[data-open-subject]').forEach(el => {
    el.addEventListener('click', () => openSubject(el.dataset.openSubject));
  });
  document.querySelectorAll('[data-weak-filter]').forEach(el => {
    el.addEventListener('click', () => {
      weakSubjectFilter = el.dataset.weakFilter;
      render();
    });
  });
  document.querySelectorAll('[data-log-filter]').forEach(el => {
    el.addEventListener('click', () => {
      logSubjectFilter = el.dataset.logFilter;
      render();
    });
  });
  document.querySelectorAll('[data-upload-preset]').forEach(el => {
    el.addEventListener('click', () => {
      const [subjectId, type, target] = el.dataset.uploadPreset.split('|');
      openUploadModal(subjectId, type, target || '');
    });
  });

  if (uploadModalOpen) {
    document.getElementById('btnCloseUpload')?.addEventListener('click', closeUploadModal);
    document.getElementById('btnCancelUpload')?.addEventListener('click', closeUploadModal);
    document.getElementById('btnJumpSettings')?.addEventListener('click', () => {
      uploadModalOpen = false;
      openSettingsModal();
    });
    document.getElementById('upFiles')?.addEventListener('change', ev => {
      const files = Array.from(ev.target.files || []);
      selectedFiles = [...selectedFiles, ...files];
      render();
    });
    document.querySelectorAll('[data-remove-file]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedFiles.splice(Number(btn.dataset.removeFile), 1);
        render();
      });
    });
    document.getElementById('uploadForm')?.addEventListener('submit', handleUploadSubmit);
  }

  if (settingsModalOpen) {
    document.getElementById('btnCloseSettings')?.addEventListener('click', closeSettingsModal);
    document.getElementById('btnCancelSettings')?.addEventListener('click', closeSettingsModal);
    document.getElementById('settingsForm')?.addEventListener('submit', handleSettingsSubmit);
  }
}

async function init() {
  try {
    const res = await fetch('./data.json', { cache: 'no-store' });
    data = await res.json();
    render();
  } catch (err) {
    document.getElementById('app').innerHTML = `<div class="container"><div class="card">讀取 data.json 失敗：${escapeHtml(err.message)}</div></div>`;
  }
}

init();
