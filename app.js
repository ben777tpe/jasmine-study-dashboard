const GH_CONFIG_KEY = 'jasmine_gh_upload_config_v5';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

let data = null;
// Clean Progressive-Disclosure Drawer State (keeps Page 1 ultra-clean!)
let drawerType = null; // null | 'subject' | 'strategy' | 'schedule' | 'exams' | 'records'
let selectedSubjectId = 'science';
let subjectDrawerTab = 'diag'; // 'diag' | 'units' | 'plan'
let recordsTab = 'logs'; // 'logs' | 'uploads'
let logSubjectFilter = 'all';

let uploadModalOpen = false;
let settingsModalOpen = false;
let selectedFiles = [];
let uploadPreset = { subjectId: 'science', type: 'exam', target: '' };
let isUploading = false;
let watchingSubId = null;
let watchPollCount = 0;

function getGhConfig() {
  try {
    const raw =
      localStorage.getItem(GH_CONFIG_KEY) ||
      localStorage.getItem('jasmine_gh_upload_config_v4') ||
      localStorage.getItem('jasmine_gh_upload_config_v3') ||
      localStorage.getItem('jasmine_gh_upload_config_v2');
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

function formatDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateLocal(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDaysStr(dateStr, days) {
  const dt = parseDateLocal(dateStr);
  dt.setDate(dt.getDate() + days);
  return formatDateLocal(dt);
}

function getWeekdayLabel(dateStr) {
  const dt = parseDateLocal(dateStr);
  return WEEKDAY_NAMES[dt.getDay()] || '';
}

function isWeekendStr(dateStr) {
  const day = parseDateLocal(dateStr).getDay();
  return day === 0 || day === 6;
}

function getTodayStr() {
  return formatDateLocal(new Date());
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeRollingTasks(rawTasks, allLogs) {
  const todayStr = getTodayStr();
  const logs = Array.isArray(allLogs) ? allLogs : [];
  const tasks = (Array.isArray(rawTasks) ? rawTasks : []).map(t => ({ ...t }));

  const activeQuizzes = logs.filter(l => l.quiz && l.status !== 'verified');
  const verifiedTasks = tasks
    .filter(t => t.status === 'verified')
    .map(t => ({
      ...t,
      effectiveDate: t.date,
      effectiveWeekday: t.weekday || getWeekdayLabel(t.date),
      rolledFrom: null,
      quizUrgent: false,
      scheduleNote: ''
    }));

  const pendingList = tasks.filter(t => t.status !== 'verified');
  const urgentIds = new Set();
  const synthesizedQuizTasks = [];

  for (const qLog of activeQuizzes) {
    const qText = `${qLog.content || ''} ${qLog.quiz || ''}`.toLowerCase();
    const matched = pendingList.filter(t => {
      if (t.subjectId !== qLog.subjectId) return false;
      const code = String(t.unitCode || '').toLowerCase();
      return !code || qText.includes(code) || pendingList.filter(x => x.subjectId === qLog.subjectId).length === 1;
    });

    if (matched.length) {
      urgentIds.add(matched[0].id);
      matched[0]._quizBanner = `🚨 學校預告小考（${qLog.quiz}）：強制置頂今日清零`;
    } else {
      const synId = `QUIZ-${qLog.id}`;
      if (!synthesizedQuizTasks.some(s => s.id === synId)) {
        synthesizedQuizTasks.push({
          id: synId,
          date: todayStr,
          weekday: getWeekdayLabel(todayStr),
          subjectId: qLog.subjectId,
          subject: qLog.subject,
          unitCode: '小考必清',
          title: `考前清零：${qLog.quiz}`,
          pages: `優先完成「${qLog.content}」未完部分與重點手寫默測`,
          status: 'pending',
          feedback: '',
          _quizBanner: `🚨 聯絡簿預告小考（${qLog.quiz}）：強制排入今日`
        });
      }
    }
  }

  const urgentTasks = [
    ...synthesizedQuizTasks,
    ...pendingList.filter(t => urgentIds.has(t.id))
  ].map(t => ({
    ...t,
    effectiveDate: todayStr,
    effectiveWeekday: getWeekdayLabel(todayStr),
    rolledFrom: t.date !== todayStr ? t.date : null,
    quizUrgent: true,
    scheduleNote: t._quizBanner || '🚨 學校小考優先清零'
  }));

  const normalPending = pendingList.filter(t => !urgentIds.has(t.id));
  normalPending.sort((a, b) => {
    const aRetry = a.status === 'retry' ? 0 : 1;
    const bRetry = b.status === 'retry' ? 0 : 1;
    if (aRetry !== bRetry) return aRetry - bRetry;
    return String(a.date).localeCompare(String(b.date));
  });

  const dayCountMap = {};
  dayCountMap[todayStr] = urgentTasks.length;

  function maxCapForDate(dStr) {
    return isWeekendStr(dStr) ? 3 : 2;
  }

  let cursorDate = todayStr;
  const scheduledNormal = normalPending.map(t => {
    let targetDate = t.date > cursorDate ? t.date : cursorDate;
    while ((dayCountMap[targetDate] || 0) >= maxCapForDate(targetDate)) {
      targetDate = addDaysStr(targetDate, 1);
    }
    dayCountMap[targetDate] = (dayCountMap[targetDate] || 0) + 1;
    cursorDate = targetDate;

    const wasOverdue = t.date < todayStr;
    const wasShifted = targetDate !== t.date;
    let note = '';
    if (t.status === 'retry') {
      note = '🔁 AI 批改建議重算錯題，優先排入完成';
    } else if (wasOverdue) {
      note = `🚨 原 ${t.date.slice(5)} 未上傳驗收，自動順延追繳`;
    } else if (wasShifted) {
      note = `↪ 配合每日份量上限，自動順延至 ${targetDate.slice(5)}`;
    }

    return {
      ...t,
      effectiveDate: targetDate,
      effectiveWeekday: getWeekdayLabel(targetDate),
      rolledFrom: wasShifted ? t.date : null,
      quizUrgent: false,
      scheduleNote: note
    };
  });

  return [...urgentTasks, ...scheduledNormal, ...verifiedTasks];
}

function getTodayAndUpcomingTasks(rawTasks, subjectFilterId = null) {
  const todayStr = getTodayStr();
  const allDynamic = computeRollingTasks(rawTasks, data.dailyLogs);
  const scoped = subjectFilterId
    ? allDynamic.filter(t => t.subjectId === subjectFilterId)
    : allDynamic;

  const unverified = scoped.filter(t => t.status !== 'verified');
  const todayMatches = unverified.filter(t => t.effectiveDate === todayStr);
  const futureMatches = unverified.filter(t => t.effectiveDate > todayStr);

  if (todayMatches.length) {
    return {
      dateLabel: `${todayStr} (${getWeekdayLabel(todayStr)})`,
      todayTasks: todayMatches,
      futureTasks: futureMatches
    };
  }
  if (futureMatches.length) {
    const nextDate = futureMatches[0].effectiveDate;
    return {
      dateLabel: `${nextDate} (${getWeekdayLabel(nextDate)})`,
      todayTasks: futureMatches.filter(t => t.effectiveDate === nextDate),
      futureTasks: futureMatches.filter(t => t.effectiveDate > nextDate)
    };
  }
  return { dateLabel: `${todayStr} (${getWeekdayLabel(todayStr)})`, todayTasks: [], futureTasks: [] };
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
  const exams = (data.practiceExams || []).filter(ex => ex.subjectId === subjectId);
  return { units, pct, doneUnits, activeWeak, resolvedWeak, logs, upcomingQuizzes, exams };
}

function allSubmissionsMerged() {
  const remote = Array.isArray(data.submissions) ? data.submissions : [];
  const local = getLocalUploads();
  const remoteMap = new Map(remote.map(r => [r.id, r]));
  const merged = [...remote];
  for (const item of local) {
    if (!remoteMap.has(item.id)) merged.unshift(item);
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
  if (status === 'verified') return '<span class="status-chip status-verified">✓ 批改通過</span>';
  if (status === 'uploaded' || status === 'pending_review') return '<span class="status-chip status-uploaded">🤖 已上傳待批改</span>';
  if (status === 'retry') return '<span class="status-chip status-retry">🔁 需重算錯題</span>';
  return '<span class="status-chip status-pending">🔒 待拍照驗收</span>';
}

function showToast(msg, duration = 3400) {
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
  window.__toastTimer = setTimeout(() => t.classList.remove('show'), duration);
}

function syncBodyLock() {
  if (drawerType || uploadModalOpen || settingsModalOpen) {
    document.body.classList.add('drawer-lock');
  } else {
    document.body.classList.remove('drawer-lock');
  }
}

function openDrawer(type, subjectId = null) {
  drawerType = type;
  if (subjectId) {
    selectedSubjectId = subjectId;
    subjectDrawerTab = 'diag';
  }
  render();
}

function closeDrawer() {
  drawerType = null;
  render();
}

function startLiveGradingWatch(subId) {
  watchingSubId = subId;
  watchPollCount = 0;
  render();
  clearInterval(window.__gradingPollTimer);
  window.__gradingPollTimer = setInterval(() => checkLiveGradingResult(false), 6000);
}

async function checkLiveGradingResult(manual = false) {
  if (!watchingSubId && !manual) return;
  watchPollCount += 1;
  try {
    const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = await res.json();
      const matched = (fresh.submissions || []).find(
        s => (!watchingSubId || s.id === watchingSubId) && s.status !== 'pending_review'
      );
      if (matched) {
        data = fresh;
        const updatedLocal = getLocalUploads().filter(u => u.id !== matched.id);
        localStorage.setItem(LOCAL_UPLOADS_KEY, JSON.stringify(updatedLocal));
        clearInterval(window.__gradingPollTimer);
        watchingSubId = null;
        render();
        showToast('✨ AI 批改完成！弱點診斷與進度已同步更新', 5000);
        return;
      }
      if (manual) {
        data = fresh;
        render();
        showToast('已同步最新雲端資料；若剛上傳至私有收件庫，排程助教將於定時批改後解鎖進度');
      }
    }
  } catch (_) {}

  if (watchPollCount >= 20) {
    clearInterval(window.__gradingPollTimer);
    watchingSubId = null;
    render();
  }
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
      resolve({ name: cleanName, mime: 'image/jpeg', base64: dataUrl.split(',')[1] });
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
    body: JSON.stringify({ message, content: base64Content, branch: cfg.branch || 'main' })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub API ${res.status}: ${errText.slice(0, 140)}`);
  }
  return res.json();
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  if (isUploading) return;

  const cfg = getGhConfig();
  if (!cfg.token || !cfg.owner || !cfg.repo) {
    showToast('請先點右上角「⚙️」填入 GitHub 上傳金鑰');
    openSettingsModal();
    return;
  }
  if (!selectedFiles.length) {
    showToast('請先拍照或選擇考卷照片／PDF');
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
    const dateStr = formatDateLocal(now);
    const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const subId = `SUB-${stamp}-${subjectId}`;
    const uploadedPaths = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const processed = await compressImageIfNeeded(selectedFiles[i]);
      const ext = processed.name.includes('.') ? processed.name.split('.').pop().toLowerCase() : 'jpg';
      const filePath = `submissions/${dateStr}/${subId}_${i + 1}.${ext}`;
      await githubPutFile(cfg, filePath, processed.base64, `upload(${subjectId}): ${target || type} #${i + 1}`);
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
      `trigger-ai-grade(${subjectId}): ${subId}`
    );

    addLocalUpload(manifest);
    isUploading = false;
    closeUploadModal();
    if (cfg.repo === 'jasmine-study-dashboard') {
      startLiveGradingWatch(subId);
    } else {
      render();
    }
    showToast(`✓ 已成功送出 ${uploadedPaths.length} 份照片至 ${cfg.repo}！`, 4500);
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
  showToast('✓ 已儲存上傳設定（僅存於此裝置瀏覽器）');
}

function renderTaskCard(t, localUploads) {
  const dispDate = t.effectiveDate || t.date;
  const dispWk = t.effectiveWeekday || t.weekday || getWeekdayLabel(dispDate);
  const hasLocal = localUploads.some(
    u => u.status === 'pending_review' && u.subjectId === t.subjectId && (u.target.includes(t.unitCode) || u.target.includes(t.title))
  );
  const effStatus = t.status === 'verified' ? 'verified' : (hasLocal ? 'uploaded' : t.status);

  return `
    <div class="task-card ${effStatus} ${t.quizUrgent ? 'urgent' : ''}">
      <div class="task-main">
        <div class="task-meta-row">
          <span class="unit-code mono">${escapeHtml(dispDate.slice(5))} (${escapeHtml(dispWk)})</span>
          <span class="pill ${t.quizUrgent ? 'pill-p0' : 'pill-neutral'}">${escapeHtml(t.subject)}</span>
          ${statusChipHtml(effStatus)}
        </div>
        <div class="task-title">${escapeHtml(t.title)}</div>
        <div class="task-pages">${escapeHtml(t.pages)}</div>
        ${t.scheduleNote ? `<div class="task-note" style="color:${t.quizUrgent ? 'var(--coral)' : 'var(--amber)'};">${escapeHtml(t.scheduleNote)}</div>` : ''}
        ${t.feedback ? `<div class="task-note" style="color:var(--emerald-dark);">🤖 批改建議：${escapeHtml(t.feedback)}</div>` : ''}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        ${t.examDocUrl ? `<a class="btn btn-cobalt btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">🖨️ 列印考卷</a>` : ''}
        <button type="button" class="btn btn-primary" data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode)} ${escapeHtml(t.title)}">📸 傳照片驗收</button>
      </div>
    </div>
  `;
}

function renderExamPaperCard(ex) {
  return `
    <div class="task-card ${ex.status === 'verified' ? 'verified' : ''}" style="border-left:6px solid var(--cobalt);">
      <div class="task-main">
        <div class="task-meta-row">
          <span class="unit-code mono">${escapeHtml(ex.id)}</span>
          <span class="pill pill-p0">${escapeHtml(ex.subject)}特訓卷</span>
          <span class="pill pill-neutral mono">${ex.questionCount} 題 ／ ${ex.durationMin} 分鐘</span>
          ${statusChipHtml(ex.status)}
        </div>
        <div class="task-title">${escapeHtml(ex.title)}</div>
        <div class="task-pages">${escapeHtml(ex.reason)}</div>
        ${ex.feedback ? `<div class="task-note" style="color:var(--emerald-dark);">🤖 批改分析：${escapeHtml(ex.feedback)}</div>` : ''}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <a class="btn btn-cobalt" href="${escapeHtml(ex.docUrl)}" target="_blank" rel="noopener">🖨️ 開啟 Google Doc 列印</a>
        <button type="button" class="btn btn-primary" data-upload-preset="${escapeHtml(ex.subjectId)}|exam|${escapeHtml(ex.id)} ${escapeHtml(ex.title)}">📸 寫完拍照批改</button>
      </div>
    </div>
  `;
}

/* ============================================================
   CLEAN FIRST PAGE: ONLY Slim Strategy + Today + 7 Clean Boxes
   ============================================================ */
function renderCleanHome() {
  const st = data.strategy || {};
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks);

  const doneTodayCount = todayTasks.filter(t => {
    const hasLocal = localUploads.some(
      u => u.status === 'pending_review' && u.subjectId === t.subjectId && (u.target.includes(t.unitCode) || u.target.includes(t.title))
    );
    return t.status === 'verified' || hasLocal;
  }).length;

  const subjectCards = data.subjects.map(s => {
    const info = subjectStats(s.id);
    const nextQuiz = info.upcomingQuizzes[0];
    const hasExam = info.exams.length > 0;
    const focusLine = s.oneLineFocus || s.note;

    return `
      <article class="subj-clean-card" data-open-subject="${escapeHtml(s.id)}" style="--subj-accent:${s.accent};--subj-tint:${s.accentTint}" tabindex="0" role="button" aria-label="展開${escapeHtml(s.name)}詳情">
        <div class="subj-card-head">
          <div class="subj-identity">
            <div class="subj-icon">${s.icon}</div>
            <div>
              <div class="subj-name">${escapeHtml(s.name)}<span class="subj-weight mono">×${s.weight}</span></div>
            </div>
          </div>
          <span class="pill ${priorityClass(s.priority)}">${escapeHtml(s.priorityLabel)}</span>
        </div>

        <div class="subj-progress-box">
          ${ringSvg(info.pct, s.accent)}
          <div class="subj-progress-lines">
            <div class="subj-score-line mono">
              <span style="color:var(--ink-muted)">二段 ${s.prevScore}</span>
              <span style="color:${s.accent}">➔ 目標 ${s.targetScore}+</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${info.pct}%;background:${s.accent}"></div>
            </div>
            <div class="subj-unit-caption">
              <span>已驗收單元 ${info.doneUnits}/${info.units.length}</span>
              <span>🔒 實證解鎖</span>
            </div>
          </div>
        </div>

        <div class="subj-focus-one">🎯 ${escapeHtml(focusLine)}</div>

        <div class="subj-badges-row">
          ${info.activeWeak.length ? `<span class="pill pill-p0">🔴 待清弱點 ${info.activeWeak.length} 項</span>` : '<span class="pill pill-core">✓ 弱點已清零</span>'}
          ${nextQuiz ? `<span class="pill pill-p1">📌 ${escapeHtml(nextQuiz.quiz)}</span>` : ''}
          ${hasExam ? '<span class="pill pill-p2">🖨️ 附特訓卷</span>' : ''}
        </div>

        <div class="subj-card-foot">
          <span class="open-hint">展開弱點診斷＆高分打法 →</span>
          <button type="button" class="btn btn-sm" data-stop-upload="${escapeHtml(s.id)}|exam|">📸 上傳</button>
        </div>
      </article>
    `;
  }).join('');

  return `
    ${watchingSubId ? `
      <div class="strategy-strip" style="border-left-color:var(--emerald);background:var(--emerald-tint);">
        <div style="font-size:17px;font-weight:800;color:var(--emerald-dark);">
          🤖 AI 助教正在批改你剛上傳的照片，完成後將自動更新弱點與進度...
        </div>
        <button type="button" class="btn btn-sm" id="btnManualRefreshGrade">↻ 立即檢查結果</button>
      </div>
    ` : ''}

    <section class="strategy-strip" aria-label="作戰總略摘要">
      <div class="strategy-strip-main">
        <div class="strategy-strip-kicker">
          <span class="pill pill-p2">🎯 三段核心戰略</span>
          <span class="pill pill-neutral mono">更新：${escapeHtml(st.updatedAt || data.meta.lastUpdated)}</span>
        </div>
        <div class="strategy-strip-headline">${escapeHtml(st.headline || '')}</div>
        <div class="strategy-strip-sub">${escapeHtml(st.shortSummary || '')}</div>
      </div>
      <button type="button" class="btn btn-cobalt" data-open-drawer="strategy">展開完整戰略與配分表 →</button>
    </section>

    <section aria-label="今日必做清單">
      <div class="section-head">
        <div>
          <div class="section-title">📍 今日建議必做（${escapeHtml(dateLabel)}）</div>
          <div class="section-sub">今日進度：已交 ${doneTodayCount} / ${todayTasks.length} 項｜寫完拍照上傳才算完成，沒交自動順延追繳</div>
        </div>
        ${futureTasks.length ? `<button type="button" class="btn btn-sm" data-open-drawer="schedule">📅 查看後續排程 (${futureTasks.length} 項) →</button>` : ''}
      </div>
      <div class="today-list">
        ${todayTasks.length
          ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
          : '<div class="card" style="font-size:18px;font-weight:800;color:var(--emerald-dark);">🎉 今日排定任務已全數驗收完成！可點下方各科卡片預習或複習弱點。</div>'}
      </div>
    </section>

    <section aria-label="七科進度與弱點總覽">
      <div class="section-head">
        <div>
          <div class="section-title">📊 七科進度與弱點總覽</div>
          <div class="section-sub">點擊任一科目卡片，即可展開該科「弱點診斷、拿高分步驟、唯讀單元進度与特訓卷」</div>
        </div>
      </div>
      <div class="subjects-clean-grid">${subjectCards}</div>
    </section>
  `;
}

/* ============================================================
   DRAWER VIEWS (Opened on Click — Spacious & Large Typography)
   ============================================================ */
function renderSubjectDrawerContent() {
  const s = data.subjects.find(x => x.id === selectedSubjectId) || data.subjects[0];
  const st = subjectStats(s.id);
  const localUploads = getLocalUploads().filter(u => u.subjectId === s.id);
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks, s.id);
  const highSteps = Array.isArray(s.howToScoreHigh) ? s.howToScoreHigh : [];
  const webLinks = Array.isArray(s.webInsights) ? s.webInsights : [];

  const switcher = data.subjects.map(item => `
    <button type="button" class="subj-chip ${item.id === s.id ? 'active' : ''}" data-switch-subject="${escapeHtml(item.id)}">
      ${item.icon} ${escapeHtml(item.name)} (${subjectStats(item.id).pct}%)
    </button>
  `).join('');

  let tabBody = '';
  if (subjectDrawerTab === 'diag') {
    tabBody = `
      <div class="diag-box weak">
        <div class="diag-box-title">
          <span>🔴 目前核心弱點診斷</span>
          <span class="mono">${st.activeWeak.length ? `待清零 ${st.activeWeak.length} 項` : '✓ 已清零'}</span>
        </div>
        <div>${escapeHtml(s.currentWeakness || s.note)}</div>
      </div>

      <div class="diag-box high">
        <div class="diag-box-title">
          <span>🏆 怎麼做才能拿高分（具體執行步驟）</span>
          <span class="mono">目標 ${s.targetScore}+</span>
        </div>
        <ul class="step-list">
          ${highSteps.map((step, idx) => `<li><strong>步驟 ${idx + 1}：</strong>${escapeHtml(step)}</li>`).join('')}
        </ul>
      </div>

      ${st.exams.length ? `
        <div>
          <div style="font-size:20px;font-weight:900;margin-bottom:10px;">🖨️ 本科專屬《弱點強化特訓卷》</div>
          <div style="display:flex;flex-direction:column;gap:12px;">
            ${st.exams.map(renderExamPaperCard).join('')}
          </div>
        </div>
      ` : ''}

      <div>
        <div style="font-size:20px;font-weight:900;margin-bottom:10px;">🛡️ 待清零弱點明細（上傳訂正重算後解鎖）</div>
        <div class="weak-grid">
          ${[...st.activeWeak, ...st.resolvedWeak].map(w => `
            <div class="weak-card ${w.status === 'resolved' ? 'resolved' : ''}">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                  <span class="mono" style="font-size:14px;font-weight:800;color:var(--ink-muted);">${escapeHtml(w.id)} · ${escapeHtml(w.addedDate)}</span>
                  <span class="pill ${w.status === 'resolved' ? 'pill-core' : 'pill-p0'}">${w.status === 'resolved' ? '✓ 已清零' : escapeHtml(w.category)}</span>
                </div>
                <div style="font-size:18px;font-weight:900;margin-bottom:8px;">${escapeHtml(w.unit)}</div>
                <div style="font-size:16px;color:var(--ink);margin-bottom:8px;">💡 <strong>補強做法：</strong>${escapeHtml(w.tip)}</div>
                <div style="font-size:14.5px;color:var(--ink-light);">診斷依據：${escapeHtml(w.evidence)}</div>
              </div>
              ${w.status === 'resolved' ? '' : `<button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(s.id)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">📸 上傳訂正重算清零</button>`}
            </div>
          `).join('')}
        </div>
      </div>

      ${webLinks.length ? `
        <div class="card">
          <div style="font-size:17px;font-weight:900;color:var(--cobalt);">🌐 精選段考必考觀念與名師資源</div>
          <div class="web-links-wrap">
            ${webLinks.map(w => `<a class="web-insight-link" href="${escapeHtml(w.url)}" target="_blank" rel="noopener">↗ ${escapeHtml(w.title)}</a>`).join('')}
          </div>
        </div>
      ` : ''}
    `;
  } else if (subjectDrawerTab === 'units') {
    tabBody = `
      <div class="config-banner ok" style="margin-bottom:0;">
        🔒 <strong>唯讀實證鎖定機制：</strong>學生無法自行點擊勾選進度！必須上傳對應講義頁碼或小考考卷照片，經 AI 批改通過後才會解鎖百分比。
      </div>
      ${st.units.map(u => {
        const pct = unitPct(u);
        return `
          <div class="unit-card">
            <div class="unit-head">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="unit-code mono">${escapeHtml(u.code)}</span>
                <span class="unit-title">${escapeHtml(u.title)}</span>
                <span class="pill pill-neutral">${escapeHtml(u.schoolStatus)}</span>
              </div>
              <div class="mono" style="font-size:22px;font-weight:900;color:${s.accent};">${pct}%</div>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct}%;background:${s.accent}"></div>
            </div>
            <div class="stage-track">
              <div class="stage-pill ${u.stages.concept ? 'verified' : ''}"><span>① 觀念建立</span><span class="mono">${u.stages.concept ? '✓ 30%' : '🔒 0%'}</span></div>
              <div class="stage-pill ${u.stages.practice ? 'verified' : ''}"><span>② 講義/考卷實作</span><span class="mono">${u.stages.practice ? '✓ 40%' : '🔒 0%'}</span></div>
              <div class="stage-pill ${u.stages.explain ? 'verified' : ''}"><span>③ 錯題清零</span><span class="mono">${u.stages.explain ? '✓ 30%' : '🔒 0%'}</span></div>
            </div>
            <div class="evidence-row">
              <span>🔎 <strong>驗收狀態：</strong>${escapeHtml(u.evidence)}</span>
              <button type="button" class="btn btn-primary btn-sm" data-upload-preset="${escapeHtml(s.id)}|exam|${escapeHtml(u.code)} ${escapeHtml(u.title)}">📸 上傳本單元作答</button>
            </div>
            <details class="unit-details">
              <summary>▸ 展開本單元核心觀念與必考陷阱</summary>
              <div class="detail-boxes">
                <div class="info-box"><div class="info-box-title">📘 核心觀念</div>${escapeHtml(u.concepts)}</div>
                <div class="info-box trap"><div class="info-box-title" style="color:var(--coral);">⚠️ 段考必考陷阱</div>${escapeHtml(u.traps)}</div>
              </div>
            </details>
          </div>
        `;
      }).join('')}
    `;
  } else {
    tabBody = `
      <div>
        <div style="font-size:20px;font-weight:900;margin-bottom:10px;">📅 本科近期排程（${escapeHtml(dateLabel)} 起）</div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${[...todayTasks, ...futureTasks].length
            ? [...todayTasks, ...futureTasks].map(t => renderTaskCard(t, localUploads)).join('')
            : '<div class="card">目前本科無待辦排程項目。</div>'}
        </div>
      </div>
      <div>
        <div style="font-size:20px;font-weight:900;margin-bottom:10px;">📒 本科近期聯絡簿紀錄</div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${st.logs.length ? st.logs.map(l => `
            <div class="task-card ${l.status === 'verified' ? 'verified' : ''}">
              <div>
                <div style="font-size:17.5px;font-weight:800;">${escapeHtml(l.date)} (${escapeHtml(l.weekday)})｜${escapeHtml(l.content)}</div>
                ${l.quiz ? `<div style="margin-top:6px;"><span class="pill pill-p0">📌 測驗：${escapeHtml(l.quiz)}</span></div>` : ''}
              </div>
              <button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(s.id)}|exam|${escapeHtml(l.date)} ${escapeHtml(l.quiz || l.content)}">📸 上傳小考卷</button>
            </div>
          `).join('') : '<div class="card">近期尚無聯絡簿紀錄。</div>'}
        </div>
      </div>
    `;
  }

  return `
    <div class="drawer-topbar" style="border-top:6px solid ${s.accent};">
      <div class="chip-row">${switcher}</div>
      <div class="drawer-topbar-row">
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
          ${ringSvg(st.pct, s.accent, true)}
          <div>
            <div class="drawer-title">
              <span>${s.icon} ${escapeHtml(s.name)}</span>
              <span class="pill ${priorityClass(s.priority)}">${escapeHtml(s.priorityLabel)}</span>
            </div>
            <div style="font-size:16px;color:var(--ink-muted);margin-top:4px;">
              ${escapeHtml(s.textbook)} ｜ 二段 <strong>${s.prevScore}</strong> ➔ 三段目標 <strong style="color:${s.accent}">${s.targetScore}+</strong>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <button type="button" class="btn btn-primary" data-upload-preset="${escapeHtml(s.id)}|exam|">📸 上傳${escapeHtml(s.name)}作答</button>
          <button type="button" class="btn" id="btnCloseDrawer">✕ 關閉返回</button>
        </div>
      </div>
      <div class="subtab-bar">
        <button type="button" class="subtab-btn ${subjectDrawerTab === 'diag' ? 'active' : ''}" data-subj-tab="diag">🎯 弱點診斷＆高分打法</button>
        <button type="button" class="subtab-btn ${subjectDrawerTab === 'units' ? 'active' : ''}" data-subj-tab="units">📚 單元唯讀驗收 (${st.doneUnits}/${st.units.length})</button>
        <button type="button" class="subtab-btn ${subjectDrawerTab === 'plan' ? 'active' : ''}" data-subj-tab="plan">📅 本科排程＆聯絡簿</button>
      </div>
    </div>
    <div class="drawer-body">${tabBody}</div>
  `;
}

function renderStrategyDrawerContent() {
  const st = data.strategy || {};
  const metricsHtml = (st.rankMetrics || []).map(m => `
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(m.label)}</div>
      <div class="kpi-value mono">${escapeHtml(m.value)}</div>
      <div class="kpi-sub">${escapeHtml(m.sub)}</div>
    </div>
  `).join('');

  const gapRows = (st.subjectGaps || []).map(g => `
    <div class="task-card" style="align-items:flex-start;">
      <div style="min-width:190px;">
        <div style="font-size:19px;font-weight:900;">${escapeHtml(g.subject)} <span class="mono" style="font-size:14px;color:var(--ink-light);">×${g.weight}</span></div>
        <div class="mono" style="font-size:15.5px;margin-top:6px;">
          週考均 <strong>${g.weeklyAvg}</strong> ➔ 二段 <strong style="color:var(--coral)">${g.exam2}</strong>
        </div>
        <div class="mono" style="font-size:15.5px;color:var(--emerald-dark);font-weight:800;margin-top:4px;">
          三段目標 ${g.target}（${escapeHtml(g.weightedGain)}）
        </div>
      </div>
      <div style="flex:1;min-width:250px;font-size:16.5px;line-height:1.65;">
        <div style="margin-bottom:6px;"><strong>🔍 失分根因：</strong>${escapeHtml(g.diagnosis)}</div>
        <div style="color:var(--emerald-dark);font-weight:700;"><strong>🛠️ 具體處方：</strong>${escapeHtml(g.action)}</div>
      </div>
    </div>
  `).join('');

  const pillarsHtml = (st.pillars || []).map(p => `
    <div class="card">
      <div style="font-size:18px;font-weight:900;margin-bottom:8px;">${escapeHtml(p.title)}</div>
      <div style="font-size:16px;color:var(--ink-muted);">${escapeHtml(p.desc)}</div>
    </div>
  `).join('');

  return `
    <div class="drawer-topbar" style="border-top:6px solid var(--cobalt);">
      <div class="drawer-topbar-row">
        <div class="drawer-title">🎯 三段總體作戰策略與 +186 加權分路線圖</div>
        <button type="button" class="btn" id="btnCloseDrawer">✕ 關閉返回</button>
      </div>
    </div>
    <div class="drawer-body">
      <div class="kpi-grid">${metricsHtml}</div>

      <div class="diag-box high">
        <div class="diag-box-title">💡 全盤診斷核心洞察</div>
        <div>${escapeHtml(st.coreInsight || '')}</div>
      </div>

      ${st.dynamicAllocation ? `
        <div class="card" style="border-left:6px solid var(--emerald);">
          <div style="font-size:18px;font-weight:900;color:var(--emerald-dark);margin-bottom:6px;">🔥 本週火力配重</div>
          <div style="font-size:16.5px;">${escapeHtml(st.dynamicAllocation)}</div>
        </div>
      ` : ''}

      ${st.latestIntelSummary ? `
        <div class="card" style="border-left:6px solid var(--cobalt);">
          <div style="font-size:18px;font-weight:900;color:var(--cobalt);margin-bottom:6px;">🔄 最新診斷與聯絡簿合流摘要</div>
          <div style="font-size:16.5px;">${escapeHtml(st.latestIntelSummary)}</div>
        </div>
      ` : ''}

      <div>
        <div style="font-size:21px;font-weight:900;margin-bottom:12px;">📊 七科「週考 vs. 段考斷層」與奪分拆解</div>
        <div style="display:flex;flex-direction:column;gap:12px;">${gapRows}</div>
      </div>

      <div>
        <div style="font-size:21px;font-weight:900;margin-bottom:12px;">🛠️ 四大執行機制</div>
        <div class="weak-grid">${pillarsHtml}</div>
      </div>
    </div>
  `;
}

function renderScheduleDrawerContent() {
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks);
  return `
    <div class="drawer-topbar" style="border-top:6px solid var(--emerald);">
      <div class="drawer-topbar-row">
        <div class="drawer-title">📅 動態順延排程總表</div>
        <button type="button" class="btn" id="btnCloseDrawer">✕ 關閉返回</button>
      </div>
    </div>
    <div class="drawer-body">
      <div>
        <div style="font-size:20px;font-weight:900;margin-bottom:10px;">📍 今日必做（${escapeHtml(dateLabel)}）</div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${todayTasks.map(t => renderTaskCard(t, localUploads)).join('')}
        </div>
      </div>
      <div>
        <div style="font-size:20px;font-weight:900;margin-bottom:10px;">⏭️ 後續預排項目（共 ${futureTasks.length} 項，依完成狀況自動順延）</div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${futureTasks.map(t => renderTaskCard(t, localUploads)).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderExamsDrawerContent() {
  const exams = data.practiceExams || [];
  return `
    <div class="drawer-topbar" style="border-top:6px solid var(--cobalt);">
      <div class="drawer-topbar-row">
        <div class="drawer-title">🖨️ 專屬《弱點強化特訓卷》題庫</div>
        <button type="button" class="btn" id="btnCloseDrawer">✕ 關閉返回</button>
      </div>
    </div>
    <div class="drawer-body">
      <div class="config-banner ok" style="margin-bottom:0;">
        每份特訓卷皆依「70% 個人紅筆弱點變形 ＋ 30% 前章節跨單元混合」客製命題，直接開啟 Google Doc 即可列印限時練習。
      </div>
      <div style="display:flex;flex-direction:column;gap:14px;">
        ${exams.length
          ? exams.map(renderExamPaperCard).join('')
          : '<div class="card">目前尚無待列印特訓卷。</div>'}
      </div>
    </div>
  `;
}

function renderRecordsDrawerContent() {
  const uploads = allSubmissionsMerged();
  const filteredLogs = data.dailyLogs.filter(l => logSubjectFilter === 'all' || l.subjectId === logSubjectFilter);

  return `
    <div class="drawer-topbar" style="border-top:6px solid var(--ink);">
      <div class="drawer-topbar-row">
        <div class="drawer-title">📒 聯絡簿連動 ＆ AI 批改紀錄</div>
        <div style="display:flex;gap:10px;">
          <button type="button" class="btn btn-sm" id="btnRefreshUploads">↻ 同步最新結果</button>
          <button type="button" class="btn" id="btnCloseDrawer">✕ 關閉返回</button>
        </div>
      </div>
      <div class="subtab-bar">
        <button type="button" class="subtab-btn ${recordsTab === 'logs' ? 'active' : ''}" data-rec-tab="logs">📒 每日聯絡簿 (${data.dailyLogs.length})</button>
        <button type="button" class="subtab-btn ${recordsTab === 'uploads' ? 'active' : ''}" data-rec-tab="uploads">📤 上傳與批改紀錄 (${uploads.length})</button>
      </div>
    </div>
    <div class="drawer-body">
      ${recordsTab === 'logs' ? `
        <div class="chip-row">
          <button type="button" class="subj-chip ${logSubjectFilter === 'all' ? 'active' : ''}" data-log-filter="all">全部科目</button>
          ${data.subjects.map(s => `<button type="button" class="subj-chip ${logSubjectFilter === s.id ? 'active' : ''}" data-log-filter="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${filteredLogs.map(l => `
            <div class="task-card ${l.status === 'verified' ? 'verified' : ''}">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="pill pill-neutral">${escapeHtml(l.subject)}</span>
                  <span style="font-size:18px;font-weight:800;">${escapeHtml(l.content)}</span>
                </div>
                ${l.quiz ? `<div style="margin-top:8px;"><span class="pill pill-p0">📌 測驗：${escapeHtml(l.quiz)}</span></div>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="mono" style="font-size:15px;color:var(--ink-light);">${escapeHtml(l.date)} (${escapeHtml(l.weekday)})</span>
                ${statusChipHtml(l.status === 'verified' ? 'verified' : 'pending')}
                <button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(l.subjectId)}|exam|${escapeHtml(l.date)} ${escapeHtml(l.quiz || l.content)}">📸 上傳考卷</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${uploads.length ? uploads.map(item => `
            <div class="task-card ${item.status === 'verified' ? 'verified' : (item.status === 'retry' ? 'urgent' : 'uploaded')}">
              <div class="task-main">
                <div class="task-meta-row">
                  <span class="pill pill-neutral">${escapeHtml(item.subjectName)}</span>
                  <span class="task-title" style="margin-bottom:0;">${escapeHtml(item.target)}</span>
                  ${statusChipHtml(item.status)}
                </div>
                <div style="font-size:15px;color:var(--ink-muted);">
                  檔案數：${(item.files || []).length} 份 ｜ 時間：${escapeHtml((item.uploadedAt || item.date || '').replace('T', ' ').slice(0, 16))}
                  ${item.note ? ` ｜ 備註：${escapeHtml(item.note)}` : ''}
                </div>
                ${item.feedback ? `<div class="task-note" style="color:var(--emerald-dark);">🤖 批改回饋：${escapeHtml(item.feedback)}</div>` : ''}
              </div>
            </div>
          `).join('') : '<div class="card">目前尚無上傳紀錄。點右上角「📸 拍照上傳」即可傳送考卷或講義照片！</div>'}
        </div>
      `}
    </div>
  `;
}

function renderDrawer() {
  if (!drawerType) return '';
  let inner = '';
  if (drawerType === 'subject') inner = renderSubjectDrawerContent();
  else if (drawerType === 'strategy') inner = renderStrategyDrawerContent();
  else if (drawerType === 'schedule') inner = renderScheduleDrawerContent();
  else if (drawerType === 'exams') inner = renderExamsDrawerContent();
  else if (drawerType === 'records') inner = renderRecordsDrawerContent();

  return `
    <div class="drawer-backdrop open" id="drawerBackdrop">
      <aside class="drawer-panel" role="dialog" aria-modal="true">
        ${inner}
      </aside>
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
          <div class="modal-title">📸 拍照上傳考卷／講義作答</div>
          <button type="button" class="btn btn-sm" id="btnCloseUpload">✕</button>
        </div>

        <div class="config-banner ${ready ? 'ok' : 'warn'}">
          ${ready
            ? `✓ 將加密上傳至 <strong>${escapeHtml(cfg.owner)}/${escapeHtml(cfg.repo)}</strong>，由 AI 助教批改後解鎖進度與更新弱點`
            : `⚠️ 尚未設定 GitHub 上傳金鑰。請先點 <button type="button" class="btn btn-sm" id="btnJumpSettings" style="margin-left:6px;">⚙️ 設定金鑰</button>`}
        </div>

        <form id="uploadForm">
          <div class="field">
            <label for="upSubject">科目</label>
            <select class="select" id="upSubject">
              ${data.subjects.map(s => `<option value="${escapeHtml(s.id)}" ${s.id === uploadPreset.subjectId ? 'selected' : ''}>${s.icon} ${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label for="upType">上傳類型</label>
            <select class="select" id="upType">
              <option value="exam" ${uploadPreset.type === 'exam' ? 'selected' : ''}>學校考卷 / 弱點特訓卷</option>
              <option value="homework" ${uploadPreset.type === 'homework' ? 'selected' : ''}>今日必做教材頁數作答</option>
              <option value="correction" ${uploadPreset.type === 'correction' ? 'selected' : ''}>紅筆弱點訂正重算</option>
              <option value="notes" ${uploadPreset.type === 'notes' ? 'selected' : ''}>講義範圍 / 課堂筆記</option>
            </select>
          </div>

          <div class="field">
            <label for="upTarget">對應任務或考卷名稱</label>
            <input class="input" id="upTarget" type="text" placeholder="例：理化 p.215 溫標重算 或 國文 L7 注釋默測" value="${escapeHtml(uploadPreset.target)}" required />
          </div>

          <div class="field">
            <label for="upFiles">拍照或選擇檔案（可多選）</label>
            <label class="dropzone" for="upFiles">
              <div style="font-size:17px;font-weight:800;margin-bottom:4px;">點擊直接拍照或選取照片（JPG / PNG / HEIC / PDF）</div>
              <div style="font-size:14.5px;color:var(--ink-muted);">照片會自動壓縮加速上傳</div>
              <input id="upFiles" type="file" accept="image/*,.pdf" multiple style="display:none;" />
            </label>
            <div class="preview-list">
              ${selectedFiles.map((f, idx) => `<div class="preview-item"><span>📎 ${escapeHtml(f.name)}</span><button type="button" data-remove-file="${idx}" style="border:none;background:none;cursor:pointer;font-weight:900;color:var(--coral);">✕</button></div>`).join('')}
            </div>
          </div>

          <div class="field">
            <label for="upNote">卡關題號或備註（選填）</label>
            <textarea class="textarea" id="upNote" rows="2" placeholder="例：第 4 題不確定怎麼列式"></textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn" id="btnCancelUpload">取消</button>
            <button type="submit" class="btn btn-primary" ${isUploading ? 'disabled' : ''}>
              ${isUploading ? '上傳中...' : '送出照片驗收'}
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
          <div class="modal-title">⚙️ GitHub 上傳收件設定（一次性）</div>
          <button type="button" class="btn btn-sm" id="btnCloseSettings">✕</button>
        </div>
        <div class="config-banner ok">
          🔒 推薦使用私有收件庫 <code>jasmine-submissions</code> 保護學校考卷個資（定時排程自動批改）；若填 <code>jasmine-study-dashboard</code> 則觸發即時 GitHub Actions。金鑰僅存於本機瀏覽器。
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-sm" data-repo-preset="jasmine-submissions">🔒 套用私有庫 jasmine-submissions</button>
          <button type="button" class="btn btn-sm" data-repo-preset="jasmine-study-dashboard">⚡ 套用即時庫 jasmine-study-dashboard</button>
        </div>
        <form id="settingsForm">
          <div class="field">
            <label for="cfgOwner">GitHub 帳號</label>
            <input class="input mono" id="cfgOwner" type="text" value="${escapeHtml(cfg.owner)}" required />
          </div>
          <div class="field">
            <label for="cfgRepo">收件儲存庫名稱</label>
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

function render() {
  syncBodyLock();
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const examPaperCount = (data.practiceExams || []).length;
  const uploadCount = allSubmissionsMerged().length;

  document.getElementById('app').innerHTML = `
    <div class="container">
      <header class="topbar">
        <div class="brand-block">
          <div class="brand-title">Jasmine 學習指揮室</div>
          <span class="countdown-pill mono">距三段 ${diffDays} 天</span>
        </div>
        <div class="topbar-actions">
          <button type="button" class="btn btn-cobalt" data-open-drawer="strategy">🎯 作戰總略</button>
          <button type="button" class="btn" data-open-drawer="exams">🖨️ 特訓卷 <span class="btn-badge mono">${examPaperCount}</span></button>
          <button type="button" class="btn" data-open-drawer="records">📒 聯絡簿/紀錄 <span class="btn-badge mono">${data.dailyLogs.length + uploadCount}</span></button>
          <button type="button" class="btn btn-primary" id="btnOpenUpload">📸 拍照上傳</button>
          <button type="button" class="btn btn-icon" id="btnOpenSettings" title="上傳設定">⚙️</button>
        </div>
      </header>

      <main>${renderCleanHome()}</main>
    </div>
    ${renderDrawer()}
    ${renderUploadModal()}
    ${renderSettingsModal()}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btnOpenUpload')?.addEventListener('click', () => {
    openUploadModal(drawerType === 'subject' ? selectedSubjectId : 'science', 'exam', '');
  });
  document.getElementById('btnOpenSettings')?.addEventListener('click', openSettingsModal);
  document.getElementById('btnManualRefreshGrade')?.addEventListener('click', () => checkLiveGradingResult(true));
  document.getElementById('btnRefreshUploads')?.addEventListener('click', () => checkLiveGradingResult(true));

  document.querySelectorAll('[data-open-drawer]').forEach(el => {
    el.addEventListener('click', () => openDrawer(el.dataset.openDrawer));
  });

  document.querySelectorAll('[data-open-subject]').forEach(card => {
    card.addEventListener('click', () => openDrawer('subject', card.dataset.openSubject));
    card.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        openDrawer('subject', card.dataset.openSubject);
      }
    });
  });

  document.querySelectorAll('[data-stop-upload]').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      const [subjectId, type, target] = btn.dataset.stopUpload.split('|');
      openUploadModal(subjectId, type, target || '');
    });
  });

  document.querySelectorAll('[data-switch-subject]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSubjectId = btn.dataset.switchSubject;
      render();
    });
  });

  document.querySelectorAll('[data-subj-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      subjectDrawerTab = btn.dataset.subjTab;
      render();
    });
  });

  document.querySelectorAll('[data-rec-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      recordsTab = btn.dataset.recTab;
      render();
    });
  });

  document.querySelectorAll('[data-log-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      logSubjectFilter = btn.dataset.logFilter;
      render();
    });
  });

  document.querySelectorAll('[data-upload-preset]').forEach(el => {
    el.addEventListener('click', () => {
      const [subjectId, type, target] = el.dataset.uploadPreset.split('|');
      openUploadModal(subjectId, type, target || '');
    });
  });

  if (drawerType) {
    document.getElementById('btnCloseDrawer')?.addEventListener('click', closeDrawer);
    document.getElementById('drawerBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'drawerBackdrop') closeDrawer();
    });
  }

  if (uploadModalOpen) {
    document.getElementById('btnCloseUpload')?.addEventListener('click', closeUploadModal);
    document.getElementById('btnCancelUpload')?.addEventListener('click', closeUploadModal);
    document.getElementById('uploadBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'uploadBackdrop') closeUploadModal();
    });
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
    document.getElementById('settingsBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'settingsBackdrop') closeSettingsModal();
    });
    document.querySelectorAll('[data-repo-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('cfgRepo');
        if (input) input.value = btn.dataset.repoPreset;
      });
    });
    document.getElementById('settingsForm')?.addEventListener('submit', handleSettingsSubmit);
  }
}

window.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') {
    if (uploadModalOpen) closeUploadModal();
    else if (settingsModalOpen) closeSettingsModal();
    else if (drawerType) closeDrawer();
  }
});

async function init() {
  try {
    const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
    render();
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div class="container">
        <div class="card" style="margin-top:24px;border-left:6px solid var(--coral);">
          <div style="font-size:20px;font-weight:900;">資料載入失敗</div>
          <div style="margin-top:6px;color:var(--ink-muted);">${escapeHtml(err.message)}</div>
        </div>
      </div>
    `;
  }
}

init();
