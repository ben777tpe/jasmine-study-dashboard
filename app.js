const GH_CONFIG_KEY = 'jasmine_gh_upload_config_v5';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

let data = null;
let activeView = 'overview'; // overview | strategy | exams | subject | tasks | weaknesses | logs | uploads
let selectedSubjectId = 'science';
let logSubjectFilter = 'all';
let weakSubjectFilter = 'all';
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
    repo: 'jasmine-study-dashboard',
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
  const todayHwCount = logs.filter(l => l.date === todayStr).length;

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
      matched[0]._quizBanner = `🚨 學校小考必清（${qLog.quiz}）：未完部分強制排入今日完成`;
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
          pages: `優先完成「${qLog.content}」未寫完部分與重點背誦／錯題檢核`,
          status: 'pending',
          feedback: '',
          _quizBanner: `🚨 聯絡簿預告小考（${qLog.quiz}）：強制排入今日完成`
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
    scheduleNote: t._quizBanner || '🚨 隔日小考必清（優先排入今日）'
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
    if (isWeekendStr(dStr)) return 2;
    const hwOnDay = logs.filter(l => l.date === dStr).length;
    if (dStr === todayStr && todayHwCount >= 3) return 1;
    if (hwOnDay >= 3) return 1;
    return 1;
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
      note = '🔁 AI 批改建議重算錯題，優先排入近期完成';
    } else if (wasOverdue) {
      note = `↪ 原 ${t.date.slice(5)} 未完成，已自動順延至 ${targetDate.slice(5)}`;
    } else if (wasShifted) {
      note = `↪ 配合小考與學校作業量，自動順延至 ${targetDate.slice(5)}`;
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
  const tasks = data.dailyTasks.filter(t => t.subjectId === subjectId);
  const exams = (data.practiceExams || []).filter(ex => ex.subjectId === subjectId);
  const localPending = getLocalUploads().filter(u => u.subjectId === subjectId && u.status === 'pending_review');
  return { units, pct, doneUnits, activeWeak, resolvedWeak, logs, upcomingQuizzes, tasks, exams, localPendingCount: localPending.length };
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
  if (status === 'verified') return '<span class="status-chip status-verified">✓ AI 批改通過</span>';
  if (status === 'uploaded' || status === 'pending_review') return '<span class="status-chip status-uploaded">🤖 AI 批改分析中</span>';
  if (status === 'retry') return '<span class="status-chip status-retry">🔁 需重算錯題</span>';
  return '<span class="status-chip status-pending">🔒 待完成上傳</span>';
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
        showToast('✨ AI 批改完成！首頁弱點診斷、高分打法與排程已即時更新', 5000);
        return;
      }
      if (manual) {
        data = fresh;
        render();
        showToast('AI 助教仍在批改分析照片中，請稍候約 15–30 秒再試');
      }
    }
  } catch (_) {}

  if (watchPollCount >= 22) {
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

function openSubject(subjectId) {
  selectedSubjectId = subjectId;
  activeView = 'subject';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchView(view) {
  activeView = view;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
    throw new Error(`GitHub API ${res.status}: ${errText.slice(0, 160)}`);
  }
  return res.json();
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  if (isUploading) return;

  const cfg = getGhConfig();
  if (!cfg.token || !cfg.owner || !cfg.repo) {
    showToast('請先點右上角「⚙️ 上傳設定」填入 GitHub Token');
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
    startLiveGradingWatch(subId);
    showToast(`✓ 已送出 ${uploadedPaths.length} 張作答！AI 助教已啟動即時批改與首頁策略更新`, 4500);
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
  const dispDate = t.effectiveDate || t.date;
  const dispWk = t.effectiveWeekday || t.weekday || getWeekdayLabel(dispDate);
  const hasLocal = localUploads.some(
    u => u.status === 'pending_review' && u.subjectId === t.subjectId && (u.target.includes(t.unitCode) || u.target.includes(t.title))
  );
  const effStatus = t.status === 'verified' ? 'verified' : (hasLocal ? 'uploaded' : t.status);
  const borderStyle = t.quizUrgent ? 'border-left:5px solid var(--coral);background:var(--coral-tint);' : '';

  return `
    <div class="task-card ${effStatus}" style="${borderStyle}">
      <div style="flex:1;min-width:240px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
          <span class="unit-code mono">${escapeHtml(dispDate)} (${escapeHtml(dispWk)})</span>
          <span class="pill ${t.quizUrgent ? 'pill-p0' : 'pill-neutral'}">${escapeHtml(t.subject)}</span>
          <span style="font-size:16.5px;font-weight:900;">${escapeHtml(t.title)}</span>
          ${statusChipHtml(effStatus)}
        </div>
        <div style="font-size:15px;color:var(--ink-muted);">${escapeHtml(t.pages)}</div>
        ${t.scheduleNote ? `<div style="font-size:13px;color:${t.quizUrgent ? 'var(--coral)' : 'var(--amber)'};margin-top:5px;font-weight:800;">${escapeHtml(t.scheduleNote)}</div>` : ''}
        ${t.feedback ? `<div style="font-size:13.5px;color:var(--emerald-dark);margin-top:5px;font-weight:700;">🤖 AI 批改與補強建議：${escapeHtml(t.feedback)}</div>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        ${t.examDocUrl ? `<a class="btn btn-sm" href="${escapeHtml(t.examDocUrl)}" target="_blank" rel="noopener">🖨️ 開啟考卷列印</a>` : ''}
        <button type="button" class="btn btn-primary btn-sm" data-upload-preset="${escapeHtml(t.subjectId)}|homework|${escapeHtml(t.id)} ${escapeHtml(t.unitCode)} ${escapeHtml(t.title)}">📸 上傳作答</button>
      </div>
    </div>
  `;
}

function renderExamPaperCard(ex) {
  return `
    <div class="task-card ${ex.status === 'verified' ? 'verified' : ''}" style="border-left:5px solid var(--cobalt);">
      <div style="flex:1;min-width:250px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
          <span class="unit-code mono">${escapeHtml(ex.id)} · ${escapeHtml(ex.createdAt)}</span>
          <span class="pill pill-p0">${escapeHtml(ex.subject)}弱點特訓卷</span>
          <span class="pill pill-neutral mono">${ex.questionCount} 題 ／ ${ex.durationMin} 分鐘</span>
          ${statusChipHtml(ex.status)}
        </div>
        <div style="font-size:17px;font-weight:900;margin-bottom:4px;">${escapeHtml(ex.title)}</div>
        <div style="font-size:14.5px;color:var(--ink-muted);">${escapeHtml(ex.reason)}</div>
        ${ex.feedback ? `<div style="font-size:14px;color:var(--emerald-dark);margin-top:6px;font-weight:700;">🤖 批改分析：${escapeHtml(ex.feedback)}</div>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <a class="btn btn-sm" href="${escapeHtml(ex.docUrl)}" target="_blank" rel="noopener" style="border-color:var(--cobalt);color:var(--cobalt);">🖨️ 開啟 Google Doc 列印</a>
        <button type="button" class="btn btn-primary btn-sm" data-upload-preset="${escapeHtml(ex.subjectId)}|exam|${escapeHtml(ex.id)} ${escapeHtml(ex.title)}">📸 寫完拍照批改</button>
      </div>
    </div>
  `;
}

function renderHomeStrategyHero() {
  const st = data.strategy;
  if (!st) return '';
  const exams = data.practiceExams || [];
  const pendingExams = exams.filter(e => e.status !== 'verified');

  const kpiCards = (st.rankMetrics || []).map(m => `
    <div class="kpi-card" style="padding:14px 16px;">
      <div>
        <div class="kpi-label">${escapeHtml(m.label)}</div>
        <div class="kpi-value mono" style="font-size:20px;color:var(--cobalt);margin-top:2px;">${escapeHtml(m.value)}</div>
        <div class="kpi-sub">${escapeHtml(m.sub)}</div>
      </div>
    </div>
  `).join('');

  return `
    <section class="strategy-hero" aria-label="總體動態衝刺戰略">
      <div class="strategy-hero-head">
        <div style="flex:1;min-width:260px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="pill pill-p0">🎯 總體動態作戰策略</span>
            <span class="agent-sync-badge">🤖 總管 Agent 每日雙次盤點（更新於 ${escapeHtml(st.updatedAt)}）</span>
          </div>
          <h1 class="strategy-headline">${escapeHtml(st.headline)}</h1>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" data-view="strategy" style="border-color:var(--cobalt);color:var(--cobalt);">📊 +186 分完整配分表</button>
          ${pendingExams.length ? `<button type="button" class="btn btn-primary btn-sm" data-view="exams">🖨️ 待印弱點特訓卷 (${pendingExams.length})</button>` : ''}
        </div>
      </div>

      <div class="strategy-insight">${escapeHtml(st.coreInsight)}</div>

      ${(st.dynamicAllocation || st.latestIntelSummary) ? `
        <div class="strategy-alloc-grid">
          ${st.dynamicAllocation ? `
            <div class="strategy-alloc-box">
              <div class="strategy-alloc-title">🔥 動態火力配重與奪分槓桿</div>
              <div>${escapeHtml(st.dynamicAllocation)}</div>
            </div>
          ` : ''}
          ${st.latestIntelSummary ? `
            <div class="strategy-alloc-box">
              <div class="strategy-alloc-title" style="color:var(--cobalt);">🌐 今日內外資料合流摘要（學習紀錄＋聯絡簿＋網路教研）</div>
              <div>${escapeHtml(st.latestIntelSummary)}</div>
            </div>
          ` : ''}
        </div>
      ` : ''}

      <div class="kpi-grid" style="margin-top:2px;">${kpiCards}</div>
    </section>
  `;
}

function renderSubjectDiagBlock(s, st) {
  const highSteps = Array.isArray(s.howToScoreHigh)
    ? s.howToScoreHigh
    : (s.howToScoreHigh ? [s.howToScoreHigh] : []);
  const webLinks = Array.isArray(s.webInsights) ? s.webInsights : [];

  const liveWeakSummary = st.activeWeak.length
    ? `待清零 ${st.activeWeak.length} 項`
    : '✓ 已清零';

  return `
    <div class="subj-diag-stack">
      <div class="diag-panel weak">
        <div class="diag-panel-title">
          <span>🔴 目前弱點是什麼</span>
          <span class="mono">${liveWeakSummary}</span>
        </div>
        <div>${escapeHtml(s.currentWeakness || (st.activeWeak[0] ? `${st.activeWeak[0].unit}：${st.activeWeak[0].tip}` : s.note))}</div>
      </div>

      <div class="diag-panel high">
        <div class="diag-panel-title">
          <span>🏆 怎麼做才能拿高分（個人數據 × 網路名師心法）</span>
          <span class="mono">目標 ${s.targetScore}+</span>
        </div>
        ${highSteps.length ? `
          <ul class="high-step-list">
            ${highSteps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}
          </ul>
        ` : `<div>${escapeHtml(s.note)}</div>`}
      </div>

      ${webLinks.length ? `
        <div class="diag-panel web">
          <div class="diag-panel-title">
            <span>🌐 總管 Agent 精選網路段考必考情報</span>
          </div>
          <div class="web-links-wrap">
            ${webLinks.map(w => `
              <a class="web-insight-link" href="${escapeHtml(w.url)}" target="_blank" rel="noopener">
                ↗ ${escapeHtml(w.title)}
              </a>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderStrategyView() {
  const st = data.strategy;
  if (!st) return '<div class="card">尚無戰略分析資料。</div>';
  const exams = data.practiceExams || [];

  const metricsHtml = (st.rankMetrics || []).map(m => `
    <div class="kpi-card">
      <div>
        <div class="kpi-label">${escapeHtml(m.label)}</div>
        <div class="kpi-value mono" style="font-size:22px;color:var(--cobalt);margin-top:4px;">${escapeHtml(m.value)}</div>
        <div class="kpi-sub">${escapeHtml(m.sub)}</div>
      </div>
    </div>
  `).join('');

  const gapRows = (st.subjectGaps || []).map(g => `
    <div class="task-card" style="align-items:flex-start;">
      <div style="min-width:170px;">
        <div style="font-size:17px;font-weight:900;">${escapeHtml(g.subject)} <span class="mono" style="font-size:13px;color:var(--ink-light);">×${g.weight}</span></div>
        <div class="mono" style="font-size:14px;margin-top:4px;">
          週考均 <strong>${g.weeklyAvg}</strong> → 二段 <strong style="color:var(--coral)">${g.exam2}</strong>
          <span style="color:${g.drop < 0 ? 'var(--coral)' : 'var(--emerald)'}">(${g.drop > 0 ? '+' : ''}${g.drop})</span>
        </div>
        <div class="mono" style="font-size:14px;color:var(--emerald-dark);font-weight:800;margin-top:2px;">
          三段目標 ${g.target}（${escapeHtml(g.weightedGain)}）
        </div>
      </div>
      <div style="flex:1;min-width:240px;">
        <div style="font-size:14.5px;color:var(--ink);margin-bottom:4px;"><strong>🔍 失分病灶：</strong>${escapeHtml(g.diagnosis)}</div>
        <div style="font-size:14.5px;color:var(--emerald-dark);font-weight:700;"><strong>🛠️ 具體處方：</strong>${escapeHtml(g.action)}</div>
      </div>
    </div>
  `).join('');

  const pillarsHtml = (st.pillars || []).map(p => `
    <div class="weak-card">
      <div style="font-size:16.5px;font-weight:900;margin-bottom:6px;color:var(--ink);">${escapeHtml(p.title)}</div>
      <div style="font-size:14.5px;color:var(--ink-muted);line-height:1.6;">${escapeHtml(p.desc)}</div>
    </div>
  `).join('');

  return `
    <div class="section-head">
      <div>
        <div class="section-title">🎯 衝刺「班排前 3・校排前 50」全盤診斷與動態戰略</div>
        <div class="section-sub">由總管 Agent 每日整合《學習平台週考五標》、《每日聯絡簿》、《上傳習題錯項》與《網路名師教研情報》自動更新。</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;border-left:6px solid var(--emerald);">
      <div style="font-size:17px;font-weight:900;margin-bottom:6px;">💡 核心戰略診斷結論</div>
      <div style="font-size:15px;color:var(--ink-muted);line-height:1.7;">${escapeHtml(st.coreInsight)}</div>
    </div>

    <div class="kpi-grid" style="margin-bottom:20px;">${metricsHtml}</div>

    <div class="section-head">
      <div>
        <div class="section-title">📊 各科「週考 vs. 段考斷層」與 +186 加權分收割路線圖</div>
        <div class="section-sub">把平時週考已經拿到的分數鎖死到段考，加權平均即可由 82.39 躍升至 90.48（穩破班級頂標 87.17）。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:22px;">${gapRows}</div>

    <div class="section-head">
      <div class="section-title">🛠️ 四大每日動態執行支柱</div>
    </div>
    <div class="weak-grid" style="margin-bottom:22px;">${pillarsHtml}</div>

    ${exams.length ? `
      <div class="section-head">
        <div>
          <div class="section-title">🖨️ AI 依弱點自動開立之《專屬強化特訓卷》</div>
          <div class="section-sub">直接點「開啟 Google Doc 列印」印出練習，寫完拍照上傳立即批改並迭代下一份強化卷。</div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${exams.map(renderExamPaperCard).join('')}
      </div>
    ` : ''}
  `;
}

function renderExamsView() {
  const exams = data.practiceExams || [];
  return `
    <div class="section-head">
      <div>
        <div class="section-title">🖨️ 專屬弱點強化考卷庫（Google Docs 直接列印）</div>
        <div class="section-sub">每當收集到新的作業錯題、考卷失分或低於前標的週考，總管 Agent 自動出題開立新 Google Doc 供列印練習（70% 弱點換數字變形 ＋ 30% 前單元跨節混合）。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px;">
      ${exams.length
        ? exams.map(renderExamPaperCard).join('')
        : '<div class="card">目前尚無待列印特訓卷。上傳作業或考卷發現弱點後，總管 Agent 會自動在此新增專屬 Google Doc 試卷。</div>'}
    </div>
  `;
}

function renderLiveGradingBanner() {
  if (!watchingSubId) return '';
  return `
    <div class="focus-strip" style="border:2px solid var(--emerald);background:var(--emerald-tint);margin-top:12px;">
      <div style="font-weight:800;color:var(--emerald-dark);font-size:15px;">
        🤖 AI 助教正在看你剛上傳的作答照片，重新診斷弱點並動態更新首頁高分策略中（約 30–60 秒自動刷新畫面）...
      </div>
      <button type="button" class="btn btn-sm" id="btnManualRefreshGrade">↻ 立即刷新結果</button>
    </div>
  `;
}

function renderOverview() {
  const exams = data.practiceExams || [];
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks } = getTodayAndUpcomingTasks(data.dailyTasks);

  const subjectCards = data.subjects.map(s => {
    const st = subjectStats(s.id);
    const nextQuiz = st.upcomingQuizzes[0];
    const latestExam = st.exams[0];

    return `
      <article class="subj-box v5-card" style="--subj-accent:${s.accent};--subj-tint:${s.accentTint}">
        <div class="subj-box-top">
          <div class="subj-title-group">
            <div class="subj-icon">${s.icon}</div>
            <div>
              <div class="subj-name">${escapeHtml(s.name)}<span class="subj-weight mono">×${s.weight}</span></div>
              <div class="subj-scope">${escapeHtml(s.textbook)}</div>
            </div>
          </div>
          <span class="pill ${priorityClass(s.priority)}">${escapeHtml(s.priorityLabel)}</span>
        </div>

        <div class="subj-metrics">
          ${ringSvg(st.pct, s.accent)}
          <div class="subj-metric-lines">
            <div class="score-row mono">
              <span style="color:var(--ink-muted)">${s.weeklyAvg ? `週考均 ${s.weeklyAvg} → ` : ''}二段 ${s.prevScore}</span>
              <span style="color:${s.accent}">三段目標 ${s.targetScore}+</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${st.pct}%;background:${s.accent}"></div>
            </div>
            <div style="font-size:12.5px;color:var(--ink-muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
              <span>已驗收單元 ${st.doneUnits}/${st.units.length}</span>
              <span>頂標門檻 ${s.topBenchmark}</span>
              ${nextQuiz ? `<span style="color:var(--coral);font-weight:800;">📌 ${escapeHtml(nextQuiz.quiz)}</span>` : ''}
            </div>
          </div>
        </div>

        ${renderSubjectDiagBlock(s, st)}

        <div class="subj-action-bar">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${latestExam ? `<a class="btn btn-sm" href="${escapeHtml(latestExam.docUrl)}" target="_blank" rel="noopener" style="border-color:var(--cobalt);color:var(--cobalt);">🖨️ 列印特訓卷</a>` : ''}
            <button type="button" class="btn btn-primary btn-sm" data-upload-preset="${escapeHtml(s.id)}|exam|">📸 上傳考卷批改</button>
          </div>
          <button type="button" class="btn btn-sm" data-open-subject="${escapeHtml(s.id)}">單元與錯題明細 →</button>
        </div>
      </article>
    `;
  }).join('');

  return `
    ${renderHomeStrategyHero()}

    <div class="section-head">
      <div>
        <div class="section-title">🧭 七科動態弱點診斷 ＆ 高分拿分打法（首頁直覽）</div>
        <div class="section-sub">總管 Agent 每日融合「校內週考／作業錯題」與「網路段考名師教研情報」，直接點破每科目前弱點與拿高分步驟。</div>
      </div>
    </div>

    <div class="subjects-grid-v5">${subjectCards}</div>

    <div class="section-head" id="todayPlanSection">
      <div>
        <div class="section-title">📌 今日動態執行計畫（${escapeHtml(dateLabel)}）</div>
        <div class="section-sub">隔天小考未完範圍強制排入今天；沒寫完自動往後順延。寫完拍照上傳立即觸發 AI 批改與首頁弱點更新。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日排定任務已全部驗收完成！</div>'}
    </div>

    ${exams.length ? `
      <div class="section-head">
        <div>
          <div class="section-title">🖨️ 最新可列印《弱點強化特訓卷》</div>
          <div class="section-sub">針對近期錯題量身出題，直接開啟 Google Doc 印出限時練習。</div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${exams.slice(0, 3).map(renderExamPaperCard).join('')}
      </div>
    ` : ''}
  `;
}

function renderSubjectDetail() {
  const s = data.subjects.find(x => x.id === selectedSubjectId) || data.subjects[0];
  const st = subjectStats(s.id);
  const localUploads = getLocalUploads().filter(u => u.subjectId === s.id);
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks, s.id);

  const switcher = data.subjects.map(item => `
    <button type="button" class="subj-chip ${item.id === s.id ? 'active' : ''}" data-open-subject="${escapeHtml(item.id)}">
      ${item.icon} ${escapeHtml(item.name)} (${subjectStats(item.id).pct}%)
    </button>
  `).join('');

  const examsHtml = st.exams.length ? `
    <div class="section-head">
      <div class="section-title">🖨️ 本科專屬《弱點強化特訓卷》</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${st.exams.map(renderExamPaperCard).join('')}
    </div>
  ` : '';

  const tasksHtml = (todayTasks.length || futureTasks.length) ? `
    <div class="section-head">
      <div>
        <div class="section-title">📅 本科執行任務（${escapeHtml(dateLabel)}）</div>
        <div class="section-sub">未完成項目自動往後順延；隔天小考自動拉到今天優先完成。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日無本科排定任務。</div>'}
    </div>
    ${futureTasks.length ? `
      <details style="margin-top:10px;">
        <summary class="btn btn-sm" style="display:inline-flex;list-style:none;">▸ 檢視後續動態排程（共 ${futureTasks.length} 項）</summary>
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
            <span class="unit-code mono">${escapeHtml(u.code)}</span>
            <span class="unit-title">${escapeHtml(u.title)}</span>
            <span class="pill pill-neutral">${escapeHtml(u.schoolStatus)}</span>
          </div>
          <div class="unit-pct mono">${pct}%</div>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${s.accent}"></div>
        </div>
        <div class="stage-track">
          <div class="stage-pill ${u.stages.concept ? 'verified' : ''}"><span>① 觀念建立</span><span class="mono">${u.stages.concept ? '✓ 30%' : '🔒 0%'}</span></div>
          <div class="stage-pill ${u.stages.practice ? 'verified' : ''}"><span>② 題目實作</span><span class="mono">${u.stages.practice ? '✓ 40%' : '🔒 0%'}</span></div>
          <div class="stage-pill ${u.stages.explain ? 'verified' : ''}"><span>③ 錯題清零</span><span class="mono">${u.stages.explain ? '✓ 30%' : '🔒 0%'}</span></div>
        </div>
        <div class="evidence-row">
          <span>🔎 <strong>驗收狀態：</strong>${escapeHtml(u.evidence)}</span>
          <button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(s.id)}|exam|${escapeHtml(u.code)} ${escapeHtml(u.title)}">📸 上傳本單元考卷／作答</button>
        </div>
        <div class="detail-boxes">
          <div class="info-box"><div class="info-box-title">📘 核心觀念</div>${escapeHtml(u.concepts)}</div>
          <div class="info-box trap"><div class="info-box-title">⚠️ 易錯陷阱</div>${escapeHtml(u.traps)}</div>
        </div>
      </div>
    `;
  }).join('');

  const weakHtml = st.activeWeak.length || st.resolvedWeak.length ? `
    <div class="section-head">
      <div class="section-title">🛡️ 本科弱點清單與訂正驗收（${st.activeWeak.length} 項待清零）</div>
    </div>
    <div class="weak-grid">
      ${[...st.activeWeak, ...st.resolvedWeak].map(w => `
        <div class="weak-card ${w.status === 'resolved' ? 'resolved' : ''}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="mono" style="font-size:13px;font-weight:800;color:var(--ink-muted);">${escapeHtml(w.id)} · ${escapeHtml(w.addedDate)}</span>
              <span class="pill ${w.status === 'resolved' ? 'pill-core' : 'pill-p0'}">${w.status === 'resolved' ? '✓ 驗收清零' : escapeHtml(w.category)}</span>
            </div>
            <div style="font-size:16.5px;font-weight:900;margin-bottom:6px;">${escapeHtml(w.unit)}</div>
            <div style="font-size:14.5px;color:var(--ink-muted);margin-bottom:8px;">💡 <strong>怎麼加強：</strong>${escapeHtml(w.tip)}</div>
            <div style="font-size:13px;color:var(--ink-light);">診斷依據：${escapeHtml(w.evidence)}</div>
          </div>
          ${w.status === 'resolved' ? '' : `<button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(s.id)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">📸 上傳訂正重算以清零</button>`}
        </div>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="subject-switcher">
      <button type="button" class="subj-chip" data-view="overview">← 返回首頁戰略總覽</button>
      ${switcher}
    </div>

    <div class="detail-header" style="border-left:6px solid ${s.accent}">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
        ${ringSvg(st.pct, s.accent, true)}
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-size:26px;font-weight:900;">${s.icon} ${escapeHtml(s.name)}</span>
            <span class="pill ${priorityClass(s.priority)}">${escapeHtml(s.priorityLabel)}</span>
            <span class="pill pill-neutral mono">權數 ×${s.weight}</span>
          </div>
          <div style="font-size:15px;color:var(--ink-muted);margin-top:4px;">${escapeHtml(s.textbook)} ｜ 二段 <strong>${s.prevScore}</strong> → 三段目標 <strong style="color:${s.accent}">${s.targetScore}+</strong></div>
        </div>
      </div>
      <button type="button" class="btn btn-primary" data-upload-preset="${escapeHtml(s.id)}|exam|">📸 上傳${escapeHtml(s.name)}考卷／作答</button>
    </div>

    <div class="card" style="margin-top:14px;">
      ${renderSubjectDiagBlock(s, st)}
    </div>

    ${examsHtml}
    ${tasksHtml}

    <div class="section-head">
      <div>
        <div class="section-title">📚 章節單元驗收進度（🔒 AI 批改驅動）</div>
        <div class="section-sub">上傳作答或考卷後，AI 立即批改並動態更新單元百分比與弱點特訓卷。</div>
      </div>
    </div>
    <div class="two-col-grid">${unitsHtml}</div>

    ${weakHtml}
  `;
}

function renderTasksView() {
  const localUploads = getLocalUploads();
  const { dateLabel, todayTasks, futureTasks } = getTodayAndUpcomingTasks(data.dailyTasks);
  return `
    <div class="section-head">
      <div>
        <div class="section-title">📅 今日執行計畫（${escapeHtml(dateLabel)}）</div>
        <div class="section-sub">沒寫完的項目自動往後日期順延；隔天有學校小考的範圍強制拉到今天寫完。</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${todayTasks.length
        ? todayTasks.map(t => renderTaskCard(t, localUploads)).join('')
        : '<div class="card">今日排定任務已全部完成！</div>'}
    </div>
    ${futureTasks.length ? `
      <details style="margin-top:16px;">
        <summary class="btn btn-sm" style="display:inline-flex;list-style:none;">▸ 檢視後續順延排程（共 ${futureTasks.length} 項，預設收合）</summary>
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
        <div class="section-title">🛡️ 跨科弱點診斷與加強建議</div>
        <div class="section-sub">整合學習平台週考掉分點與上傳錯題；每項高優弱點皆由總管 Agent 自動開立可列印《弱點強化特訓卷》。</div>
      </div>
    </div>
    <div class="subject-switcher" style="margin-bottom:14px;">
      <button type="button" class="subj-chip ${weakSubjectFilter === 'all' ? 'active' : ''}" data-weak-filter="all">全部科目</button>
      ${data.subjects.map(s => `<button type="button" class="subj-chip ${weakSubjectFilter === s.id ? 'active' : ''}" data-weak-filter="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`).join('')}
    </div>
    <div class="weak-grid">
      ${list.length ? list.map(w => `
        <div class="weak-card ${w.status === 'resolved' ? 'resolved' : ''}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="mono" style="font-size:13px;font-weight:800;color:var(--ink-muted);">${escapeHtml(w.id)} · ${escapeHtml(w.subject)}</span>
              <span class="pill ${w.status === 'resolved' ? 'pill-core' : 'pill-p0'}">${w.status === 'resolved' ? '✓ 已驗收清零' : escapeHtml(w.category)}</span>
            </div>
            <div style="font-size:17px;font-weight:900;margin-bottom:6px;">${escapeHtml(w.unit)}</div>
            <div style="font-size:14.5px;color:var(--ink-muted);margin-bottom:8px;">💡 <strong>怎麼加強：</strong>${escapeHtml(w.tip)}</div>
            <div style="font-size:13px;color:var(--ink-light);">診斷依據：${escapeHtml(w.evidence)}</div>
          </div>
          ${w.status === 'resolved' ? '' : `<button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(w.subjectId)}|correction|${escapeHtml(w.id)} ${escapeHtml(w.unit)}">📸 上傳訂正重算驗收</button>`}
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
        <div class="section-title">📓 每日聯絡簿進度與小考連動</div>
        <div class="section-sub">最後同步日期：${escapeHtml(data.meta.lastContactBookDate)}（隔日小考未完範圍自動強制排入當日計畫）</div>
      </div>
    </div>
    <div class="subject-switcher" style="margin-bottom:14px;">
      <button type="button" class="subj-chip ${logSubjectFilter === 'all' ? 'active' : ''}" data-log-filter="all">全部科目</button>
      ${data.subjects.map(s => `<button type="button" class="subj-chip ${logSubjectFilter === s.id ? 'active' : ''}" data-log-filter="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${list.map(l => `
        <div class="task-card ${l.status === 'verified' ? 'verified' : ''}">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="pill pill-neutral">${escapeHtml(l.subject)}</span>
              <span style="font-size:15.5px;font-weight:800;">${escapeHtml(l.content)}</span>
            </div>
            ${l.quiz ? `<div style="margin-top:6px;"><span class="pill pill-p0">📌 測驗：${escapeHtml(l.quiz)}</span></div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="mono" style="font-size:13.5px;color:var(--ink-light);">${escapeHtml(l.date)} (${escapeHtml(l.weekday)})</span>
            ${statusChipHtml(l.status === 'verified' ? 'verified' : 'pending')}
            <button type="button" class="btn btn-sm" data-upload-preset="${escapeHtml(l.subjectId)}|exam|${escapeHtml(l.date)} ${escapeHtml(l.quiz || l.content)}">📸 上傳小考卷／作業</button>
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
        <div class="section-title">📤 考卷與作答即時 AI 批改紀錄</div>
        <div class="section-sub">上傳至 <code>${escapeHtml(cfg.owner)}/${escapeHtml(cfg.repo)}</code> 後自動觸發即時 AI 批改，並由總管 Agent 生成專屬 Google Doc《弱點強化特訓卷》。</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm" id="btnRefreshUploads">↻ 檢查最新批改結果</button>
        <button type="button" class="btn btn-primary" data-upload-preset="science|exam|">📸 立即上傳新考卷</button>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${list.length ? list.map(item => `
        <div class="task-card ${item.status === 'verified' ? 'verified' : (item.status === 'retry' ? 'retry' : 'uploaded')}">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="pill pill-neutral">${escapeHtml(item.subjectName)}</span>
              <span style="font-size:16px;font-weight:900;">${escapeHtml(item.target)}</span>
              ${statusChipHtml(item.status)}
            </div>
            <div style="font-size:13.5px;color:var(--ink-muted);">
              檔案數：${(item.files || []).length} 份 ｜ 時間：${escapeHtml((item.uploadedAt || item.date || '').replace('T', ' ').slice(0, 16))}
              ${item.note ? ` ｜ 備註：${escapeHtml(item.note)}` : ''}
            </div>
            ${item.feedback ? `<div style="font-size:14.5px;color:var(--emerald-dark);font-weight:700;margin-top:6px;">🤖 AI 診斷與弱點建議：${escapeHtml(item.feedback)}</div>` : ''}
          </div>
          <span class="mono" style="font-size:12.5px;color:var(--ink-light);">${escapeHtml(item.id)}</span>
        </div>
      `).join('') : '<div class="card">目前尚無上傳紀錄。點擊右上角「📸 上傳考卷 / 作答」即可拍照並立即觸發 AI 批改。</div>'}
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
          <div class="modal-title">📸 上傳考卷／作答（即時更新首頁弱點與特訓卷）</div>
          <button type="button" class="btn btn-sm" id="btnCloseUpload">✕</button>
        </div>

        <div class="config-banner ${ready ? 'ok' : 'warn'}">
          ${ready
            ? `✓ 上傳後將立即觸發 <strong>${escapeHtml(cfg.owner)}/${escapeHtml(cfg.repo)}</strong> 的 AI 批改引擎，動態改寫首頁弱點建議並排入下一份強化卷`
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
              <option value="homework" ${uploadPreset.type === 'homework' ? 'selected' : ''}>指定教材頁數作答</option>
              <option value="correction" ${uploadPreset.type === 'correction' ? 'selected' : ''}>弱點錯題訂正重算</option>
              <option value="notes" ${uploadPreset.type === 'notes' ? 'selected' : ''}>課堂講義 / 筆記</option>
            </select>
          </div>

          <div class="field">
            <label for="upTarget">對應單元或考卷編號</label>
            <input class="input" id="upTarget" type="text" placeholder="例：EX-01 理化特訓卷 或 國文 L7 注釋小考" value="${escapeHtml(uploadPreset.target)}" required />
          </div>

          <div class="field">
            <label for="upFiles">考卷照片或 PDF（可多選／手機可直接拍照）</label>
            <label class="dropzone" for="upFiles">
              <div style="font-size:15.5px;font-weight:800;margin-bottom:4px;">點擊拍照或選擇檔案（支援 JPG / PNG / HEIC / PDF）</div>
              <div style="font-size:13px;color:var(--ink-muted);">照片會自動壓縮，送出後 AI 立即逐題診斷</div>
              <input id="upFiles" type="file" accept="image/*,.pdf" multiple style="display:none;" />
            </label>
            <div class="preview-list">
              ${selectedFiles.map((f, idx) => `<div class="preview-item"><span>📎 ${escapeHtml(f.name)}</span><button type="button" data-remove-file="${idx}" style="border:none;background:none;cursor:pointer;font-weight:900;color:var(--coral);">✕</button></div>`).join('')}
            </div>
          </div>

          <div class="field">
            <label for="upNote">卡關題號或備註（選填）</label>
            <textarea class="textarea" id="upNote" rows="2" placeholder="例：第 14 題與第 24 題散失熱量不確定怎麼列式"></textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn" id="btnCancelUpload">取消</button>
            <button type="submit" class="btn btn-primary" ${isUploading ? 'disabled' : ''}>
              ${isUploading ? '上傳中...' : '送出並啟動 AI 批改'}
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
          <div class="modal-title">⚙️ GitHub 上傳與即時批改設定（一次性）</div>
          <button type="button" class="btn btn-sm" id="btnCloseSettings">✕</button>
        </div>
        <div class="config-banner ok">
          🔒 填寫收件儲存庫（例如 <code>jasmine-study-dashboard</code>）與僅授權該庫 <code>Contents: Read and write</code> 的 Fine-Grained Token。金鑰僅存於此裝置瀏覽器。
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
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const { todayTasks } = getTodayAndUpcomingTasks(data.dailyTasks);
  const nextQuiz = data.dailyLogs.find(l => l.quiz && l.status !== 'verified');
  const activeWeakCount = data.weaknesses.filter(w => w.status !== 'resolved').length;
  const examPaperCount = (data.practiceExams || []).length;
  const uploadCount = allSubmissionsMerged().length;

  let mainContent = '';
  if (activeView === 'overview') mainContent = renderOverview();
  else if (activeView === 'strategy') mainContent = renderStrategyView();
  else if (activeView === 'exams') mainContent = renderExamsView();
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
          <span class="sync-pill">目標：班排前 3・校排前 50</span>
        </div>
        <div class="topbar-actions">
          <button type="button" class="btn btn-primary" id="btnOpenUpload">📸 上傳考卷 / 作答</button>
          <button type="button" class="btn" id="btnOpenSettings" title="設定 GitHub 上傳金鑰">⚙️ 上傳設定</button>
        </div>
      </header>

      ${renderLiveGradingBanner()}

      <div class="focus-strip">
        <div class="focus-items">
          ${todayTasks[0] ? `<span><span class="focus-tag ${todayTasks[0].quizUrgent ? 'quiz' : 'next'}">${todayTasks[0].quizUrgent ? '🚨 小考必清' : '今日必做'}</span> ${escapeHtml(todayTasks[0].subject)}：${escapeHtml(todayTasks[0].title)}</span>` : ''}
          ${nextQuiz ? `<span><span class="focus-tag quiz">學校預告小考</span> ${escapeHtml(nextQuiz.subject)}：${escapeHtml(nextQuiz.quiz)}</span>` : ''}
        </div>
        <span class="focus-tag lock">🤖 ${escapeHtml(data.meta.masterAgentSchedule || '總管 Agent 每日整合內外資料')}</span>
      </div>

      <nav class="nav-bar" aria-label="主導覽">
        <button type="button" class="nav-btn ${activeView === 'overview' || activeView === 'subject' ? 'active' : ''}" data-view="overview">
          🧭 首頁戰略＆七科診斷 <span class="nav-badge mono">${data.subjects.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'strategy' ? 'active' : ''}" data-view="strategy">
          📊 +186分提分路線圖
        </button>
        <button type="button" class="nav-btn ${activeView === 'exams' ? 'active' : ''}" data-view="exams">
          🖨️ 弱點強化考卷 <span class="nav-badge mono">${examPaperCount}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'tasks' ? 'active' : ''}" data-view="tasks">
          📅 今日計畫 <span class="nav-badge mono">${todayTasks.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'weaknesses' ? 'active' : ''}" data-view="weaknesses">
          🛡️ 弱點庫 <span class="nav-badge mono">${activeWeakCount}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'logs' ? 'active' : ''}" data-view="logs">
          📓 聯絡簿 <span class="nav-badge mono">${data.dailyLogs.length}</span>
        </button>
        <button type="button" class="nav-btn ${activeView === 'uploads' ? 'active' : ''}" data-view="uploads">
          📤 批改紀錄 <span class="nav-badge mono">${uploadCount}</span>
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
  document.getElementById('btnManualRefreshGrade')?.addEventListener('click', () => checkLiveGradingResult(true));
  document.getElementById('btnRefreshUploads')?.addEventListener('click', () => checkLiveGradingResult(true));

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
    const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
    render();
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div class="container">
        <div class="card" style="margin-top:24px;border-left:5px solid var(--coral);">
          <div style="font-size:18px;font-weight:900;margin-bottom:6px;">無法載入學習戰略資料（data.json）</div>
          <div style="color:var(--ink-muted);font-size:14.5px;">錯誤訊息：${escapeHtml(err.message)}</div>
        </div>
      </div>
    `;
  }
}

init();
