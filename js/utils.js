export const GH_CONFIG_KEY = 'jasmine_gh_upload_config_v5';
export const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
export const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

export const ICONS = {
  camera: `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>`,
  printer: `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  settings: `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  refresh: `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>`
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatInlineMd(str) {
  return escapeHtml(str)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="inline-code mono">$1</code>');
}

export function formatDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateLocal(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysStr(dateStr, days) {
  const dt = parseDateLocal(dateStr);
  dt.setDate(dt.getDate() + days);
  return formatDateLocal(dt);
}

export function getWeekdayLabel(dateStr) {
  const dt = parseDateLocal(dateStr);
  return WEEKDAY_NAMES[dt.getDay()] || '';
}

export function isWeekendStr(dateStr) {
  const day = parseDateLocal(dateStr).getDay();
  return day === 0 || day === 6;
}

export function getTodayStr() {
  return formatDateLocal(new Date());
}

export function getGhConfig() {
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

export function saveGhConfig(cfg) {
  localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
}

export function getLocalUploads() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_UPLOADS_KEY) || '[]');
  } catch (_) {
    return [];
  }
}

export function addLocalUpload(record) {
  const list = getLocalUploads();
  list.unshift(record);
  localStorage.setItem(LOCAL_UPLOADS_KEY, JSON.stringify(list.slice(0, 60)));
}

export function allSubmissionsMerged(data) {
  const remote = Array.isArray(data.submissions) ? data.submissions : [];
  const local = getLocalUploads();
  const remoteMap = new Map(remote.map(r => [r.id, r]));
  const merged = [...remote];
  for (const item of local) {
    if (!remoteMap.has(item.id)) merged.unshift(item);
  }
  return merged;
}

export function getSubjectColor(data, subjectId) {
  const found = (data.subjects || []).find(s => s.id === subjectId);
  return found ? found.accent : '#1D634C';
}

export function statusBadgeHtml(status) {
  if (
    status === 'verified' ||
    status === 'ok' ||
    status === 'uploaded' ||
    status === 'grading' ||
    status === 'pending_review'
  ) {
    return '<span class="status-label status-verified">✓ OK</span>';
  }
  if (status === 'retry') return '<span class="status-label status-retry">需重算</span>';
  return '<span class="status-label status-pending">待驗收</span>';
}

export function unitPct(u) {
  const st = u.stages || {};
  return (st.concept ? 30 : 0) + (st.practice ? 40 : 0) + (st.explain ? 30 : 0);
}

export function subjectStats(data, subjectId) {
  const units = (data.units || []).filter(u => u.subjectId === subjectId);
  const pct = units.length
    ? Math.round(units.reduce((sum, u) => sum + unitPct(u), 0) / units.length)
    : 0;
  const doneUnits = units.filter(u => unitPct(u) === 100).length;
  const activeWeak = (data.weaknesses || []).filter(w => w.subjectId === subjectId && w.status !== 'resolved');
  const resolvedWeak = (data.weaknesses || []).filter(w => w.subjectId === subjectId && w.status === 'resolved');
  const logs = (data.dailyLogs || []).filter(l => l.subjectId === subjectId);
  const exams = (data.practiceExams || []).filter(ex => ex.subjectId === subjectId);
  return { units, pct, doneUnits, activeWeak, resolvedWeak, logs, exams };
}

export function computeRollingTasks(rawTasks, allLogs) {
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
      quizUrgent: false,
      scheduleNote: ''
    }));

  const pendingList = tasks.filter(t => t.status !== 'verified');
  const urgentIds = new Set();
  const synthesizedQuizTasks = [];

  for (const qLog of activeQuizzes) {
    const qText = `${qLog.content || ''} ${qLog.quiz || ''}`.toLowerCase();
    const alreadyDone = verifiedTasks.some(vt => {
      if (vt.subjectId !== qLog.subjectId) return false;
      const code = String(vt.unitCode || '').toLowerCase();
      return !code || qText.includes(code);
    });
    if (alreadyDone) continue;

    const matched = pendingList.filter(t => {
      if (t.subjectId !== qLog.subjectId) return false;
      const code = String(t.unitCode || '').toLowerCase();
      return !code || qText.includes(code) || pendingList.filter(x => x.subjectId === qLog.subjectId).length === 1;
    });

    if (matched.length) {
      urgentIds.add(matched[0].id);
      matched[0]._quizBanner = `聯絡簿預告：${qLog.quiz}`;
    } else {
      const synId = `QUIZ-${qLog.id}`;
      if (!synthesizedQuizTasks.some(s => s.id === synId)) {
        synthesizedQuizTasks.push({
          id: synId,
          date: todayStr,
          weekday: getWeekdayLabel(todayStr),
          subjectId: qLog.subjectId,
          subject: qLog.subject,
          unitCode: '小考準備',
          title: `考前準備：${qLog.quiz}`,
          pages: `先把「${qLog.content}」沒寫完的部分補齊，手寫默測一遍再拍照。`,
          reason: `聯絡簿預告：${qLog.quiz}`,
          status: 'pending',
          feedback: '',
          _quizBanner: `聯絡簿預告：${qLog.quiz}`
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
    quizUrgent: true,
    scheduleNote: t._quizBanner || '聯絡簿小考優先'
  }));

  const normalPending = pendingList.filter(t => !urgentIds.has(t.id));
  normalPending.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  // Keep every task anchored to its own scheduled date so stale/unverified
  // past tasks never hijack or duplicate onto today's study plan.
  const scheduledNormal = normalPending.map(t => {
    const isPast = Boolean(t.date && t.date < todayStr);
    let note = '';
    if (t.status === 'retry') {
      note = '錯題還沒重算對，請補傳重算';
    } else if (isPast) {
      note = `原排 ${t.date.slice(5)} 尚未上傳驗收`;
    }

    return {
      ...t,
      effectiveDate: t.date || todayStr,
      effectiveWeekday: t.weekday || getWeekdayLabel(t.date || todayStr),
      quizUrgent: false,
      isOverdueUnverified: isPast,
      scheduleNote: note
    };
  });

  return [...urgentTasks, ...scheduledNormal, ...verifiedTasks];
}

function submissionSortMs(u) {
  const raw = String(u?.gradedAt || u?.uploadedAt || u?.date || '').trim();
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function mergeSubmissionsUnique(localUploads, remoteSubmissions) {
  const byKey = new Map();
  for (const u of [...(localUploads || []), ...(remoteSubmissions || [])]) {
    if (!u) continue;
    const key = u.id || `${u.uploadedAt || ''}:${u.target || ''}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, u);
    } else if (u.teacherReviewed === true && prev.teacherReviewed !== true) {
      byKey.set(key, u);
    } else if (submissionSortMs(u) > submissionSortMs(prev)) {
      byKey.set(key, u);
    }
  }
  return [...byKey.values()];
}

export function taskEffectiveStatus(task, localUploads, remoteSubmissions = []) {
  if (task.status === 'verified' || task.status === 'ok') return 'verified';
  const combined = mergeSubmissionsUnique(localUploads, remoteSubmissions);
  const matching = combined
    .filter(u => {
      if (u.subjectId !== task.subjectId) return false;
      const tgt = String(u.target || '');
      if (task.id && tgt.includes(task.id)) return true;
      if (task.title && tgt.includes(task.title)) return true;
      const uDate = String(u.date || u.uploadedAt || '').slice(0, 10);
      if (task.unitCode && uDate && task.date && uDate >= task.date && tgt.includes(task.unitCode)) {
        return true;
      }
      return false;
    })
    .sort((a, b) => submissionSortMs(b) - submissionSortMs(a));

  const latest = matching[0];
  if (!latest) return task.status || 'pending';

  const st = String(latest.status || '').toLowerCase();
  if (st === 'retry') return 'retry';
  return 'verified';
}

export function getPocketEvaluation(sheet, localUploads, remoteSubmissions = []) {
  if (!sheet) {
    return {
      state: 'pending',
      latestSub: null,
      feedback: '',
      conceptCorrection: '',
      scoreText: '',
      wrongQuestions: [],
      gradedAt: '',
      uploadedAt: '',
      fileCount: 0
    };
  }

  const combined = mergeSubmissionsUnique(localUploads, remoteSubmissions);
  const cleanTitle = String(sheet.title || '').replace(/^週[一二三四五]第\d+節・/, '').trim();
  const idEscaped = sheet.id ? String(sheet.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const idRegex = idEscaped ? new RegExp(`\\b${idEscaped}\\b`, 'i') : null;

  const matching = combined
    .filter(u => {
      if (sheet.id && u.pocketId && String(u.pocketId).toUpperCase() === String(sheet.id).toUpperCase()) {
        return true;
      }
      const tgt = String(u.target || '');
      if (idRegex && idRegex.test(tgt)) return true;
      if (sheet.id && tgt.includes(sheet.id)) return true;
      if (u.subjectId === sheet.subjectId && cleanTitle && tgt.includes(cleanTitle)) return true;
      return false;
    })
    .sort((a, b) => submissionSortMs(b) - submissionSortMs(a));

  const latestSub = matching[0] || null;
  const sheetTimeMs = submissionSortMs({ gradedAt: sheet.gradedAt });
  const subTimeMs = latestSub ? submissionSortMs(latestSub) : 0;

  let state = 'pending';
  let useSheetOverSub = false;

  if (
    latestSub &&
    sheetTimeMs > subTimeMs &&
    (sheet.status === 'verified' || sheet.status === 'ok' || sheet.status === 'retry')
  ) {
    useSheetOverSub = true;
    state = sheet.status === 'retry' ? 'retry' : 'verified';
  } else if (latestSub) {
    const st = String(latestSub.status || '').toLowerCase();
    if (st === 'retry') {
      state = 'retry';
    } else {
      state = 'verified';
    }
  } else {
    const st = String(sheet.status || '').toLowerCase();
    if (st === 'retry') state = 'retry';
    else if (
      st === 'verified' ||
      st === 'ok' ||
      st === 'uploaded' ||
      st === 'grading' ||
      st === 'pending_review'
    ) {
      state = 'verified';
    } else {
      state = 'pending';
    }
  }

  const primary = useSheetOverSub ? sheet : latestSub || sheet;
  const fallback = useSheetOverSub ? latestSub || {} : sheet;
  const rawFeedback = String(primary.feedback || fallback.feedback || '').trim();
  const feedback =
    rawFeedback ||
    (state === 'verified' && latestSub && latestSub.teacherReviewed !== true
      ? '已上傳作答（待批改評語）'
      : '');
  const conceptCorrection = String(primary.conceptCorrection || fallback.conceptCorrection || '').trim();
  const gradedAt = String(primary.gradedAt || fallback.gradedAt || '').trim();
  const uploadedAt = String((latestSub && latestSub.uploadedAt) || sheet.uploadedAt || '').trim();
  const fileCount = latestSub && Array.isArray(latestSub.files) ? latestSub.files.length : 0;

  let scoreText = String(primary.scoreText || fallback.scoreText || '').trim();
  if (!scoreText) {
    const m = `${feedback} ${conceptCorrection}`.match(/\b(\d{1,2}\s*\/\s*\d{1,2})\b/);
    if (m) scoreText = m[1].replace(/\s+/g, '');
  }

  let wrongQuestions =
    Array.isArray(primary.wrongQuestions) && primary.wrongQuestions.length
      ? [...primary.wrongQuestions]
      : Array.isArray(fallback.wrongQuestions) && fallback.wrongQuestions.length
        ? [...fallback.wrongQuestions]
        : [];
  if (!wrongQuestions.length && (conceptCorrection || feedback)) {
    const found = new Set();
    const src = `${conceptCorrection}\n${feedback}`;
    for (const m of src.matchAll(/\bQ\s*(\d{1,2})\b/gi)) {
      found.add(`Q${m[1]}`);
    }
    for (const m of src.matchAll(/第\s*(\d{1,2})\s*題/g)) {
      found.add(`Q${m[1]}`);
    }
    wrongQuestions = [...found].slice(0, 8);
  }

  return {
    state,
    latestSub,
    feedback,
    conceptCorrection,
    scoreText,
    wrongQuestions,
    gradedAt,
    uploadedAt,
    fileCount
  };
}

export function pocketEffectiveStatus(sheet, localUploads, remoteSubmissions = []) {
  return getPocketEvaluation(sheet, localUploads, remoteSubmissions).state;
}

export function buildSevenDayTrack(data, rollingTasks, localUploads) {
  const todayStr = getTodayStr();
  const remoteSubs = data.submissions || [];
  const days = [];

  for (let offset = -2; offset <= 7; offset++) {
    const dStr = addDaysStr(todayStr, offset);
    const wk = getWeekdayLabel(dStr);
    const dayTasks = rollingTasks.filter(t => t.effectiveDate === dStr);
    const dayLogs = (data.dailyLogs || []).filter(l => l.date === dStr);

    let stateText = '無排程';
    let allDone = false;
    let doneCount = 0;

    if (dStr < todayStr) {
      const doneTasks = dayTasks.filter(t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified').length;
      const doneLogs = dayLogs.filter(l => l.status === 'verified').length;
      doneCount = doneTasks;
      if (dayTasks.length > 0) {
        allDone = doneTasks === dayTasks.length;
        stateText = allDone ? '全完成' : `${doneTasks}/${dayTasks.length}`;
      } else if (dayLogs.length > 0) {
        allDone = doneLogs === dayLogs.length;
        stateText = allDone ? '全完成' : '併入今日';
      } else {
        stateText = '—';
      }
    } else if (dStr === todayStr) {
      doneCount = dayTasks.filter(t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified').length;
      allDone = dayTasks.length > 0 && doneCount === dayTasks.length;
      stateText = dayTasks.length ? (allDone ? '全完成' : `待寫 ${dayTasks.length - doneCount}`) : '全完成';
    } else {
      stateText = dayTasks.length ? `預排 ${dayTasks.length}` : '複習';
    }

    const dayQuizzes = (data.weeklyQuizzes || []).filter(q => q.date === dStr);
    const quizTag = dayQuizzes.length
      ? dayQuizzes.map(q => `${q.subject.slice(0, 1)} ${q.scope.replace(/^[^\dA-Za-zL]+/, '').slice(0, 5)} 週考`).join('、')
      : '';
    const quizBadges = dayQuizzes.map(q => ({
      subjectId: q.subjectId,
      subject: q.subject,
      shortText: `${q.subject.slice(0, 1)} ${q.scope.replace(/（[^）]*）/g, '').slice(0, 5).trim()} 週考`
    }));

    days.push({
      date: dStr,
      shortDate: dStr.slice(5).replace('-', '/'),
      weekday: wk,
      isToday: dStr === todayStr,
      isPast: dStr < todayStr,
      allDone,
      doneCount,
      stateText,
      quizTag,
      quizBadges,
      taskCount: dayTasks.length
    });
  }
  return days;
}

export function showToast(msg, duration = 3200) {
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

export function daysBetween(fromStr, toStr) {
  const a = parseDateLocal(fromStr);
  const b = parseDateLocal(toStr);
  return Math.round((b - a) / 86400000);
}

export function hasErrorToFix(correctionText) {
  const txt = String(correctionText || '').trim();
  if (!txt || /^接下來加強重點[：:]/.test(txt)) return false;
  return /(?:^\s*1\.|誤選|選成|還空著|待訂正|寫錯)/.test(txt);
}

export function renderDualReviewHtml(feedback, conceptCorrection) {
  if (!feedback && !conceptCorrection) return '';
  const needsFix = hasErrorToFix(conceptCorrection);
  const rightClass = needsFix ? 'fix' : 'next';
  const rightLabel = needsFix ? '觀念訂正 ＆ 加強重點' : '接下來加強重點';
  const bothExist = Boolean(feedback && conceptCorrection);
  const cleanedFeedback = String(feedback || '').replace(/^老師評語[：:]\s*/, '');
  const cleanedCorrection = needsFix
    ? String(conceptCorrection || '')
    : String(conceptCorrection || '').replace(/^接下來加強重點[：:]\s*/, '');

  return `
    <div class="review-dual-grid ${bothExist ? '' : 'single-col'}" style="margin-top:12px;">
      ${
        cleanedFeedback
          ? `<div class="review-box praise">
              <div class="review-box-label">老師評語</div>
              <div class="review-box-body">${formatInlineMd(cleanedFeedback)}</div>
            </div>`
          : ''
      }
      ${
        cleanedCorrection
          ? `<div class="review-box ${rightClass}">
              <div class="review-box-label">${rightLabel}</div>
              <div class="review-box-body">${formatInlineMd(cleanedCorrection)}</div>
            </div>`
          : ''
      }
    </div>
  `;
}

function shortDateToken(dateStr) {
  return String(dateStr || '').slice(5).replace('-', '/');
}

function shortDateNoZero(dateStr) {
  const parts = String(dateStr || '').split('-');
  if (parts.length < 3) return '';
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function buildQuizContext(data, quiz, rollingTasks, localUploads) {
  const todayStr = getTodayStr();
  const remoteSubs = data.submissions || [];
  const qDateShort = shortDateToken(quiz.date);
  const qDateNoZero = shortDateNoZero(quiz.date);
  const prepDayList = String(quiz.prepDays || '').match(/\d{2}\/\d{2}/g) || [];
  const scopeText = String(quiz.scope || '');
  const isCompositionOnly = quiz.subjectId === 'chinese' && /作文/.test(scopeText);
  const isFinalExam = quiz.subject === '期末考' || /第三次段考/.test(scopeText);

  // 1. Units matching this weekly quiz
  const matchedUnits = isFinalExam
    ? data.units || []
    : isCompositionOnly
      ? []
      : (data.units || []).filter(u => {
          if (u.subjectId !== quiz.subjectId) return false;
          const st = String(u.schoolStatus || '');
          const code = String(u.code || '');
          if (st.includes(qDateShort) || (qDateNoZero && st.includes(qDateNoZero))) return true;
          const codeTokens = code.match(/[A-Z]?\d+-\d+|L\d+|U\d+/gi) || [];
          return codeTokens.some(tok => scopeText.toUpperCase().includes(tok.toUpperCase()));
        });

  // 2. Tasks linked to this weekly quiz (both done & pending)
  const matchedTasks = isFinalExam
    ? rollingTasks
    : (rollingTasks || []).filter(t => {
        if (t.date > quiz.date && t.effectiveDate > quiz.date) return false;
        const tDateShort = shortDateToken(t.date);
        const tBlob = `${t.title || ''} ${t.pages || ''} ${t.reason || ''} ${t.unitCode || ''}`;
        const mentionsQuizDate =
          tBlob.includes(qDateShort) || (qDateNoZero && tBlob.includes(qDateNoZero));

        if (isCompositionOnly) {
          return t.subjectId === 'chinese' && (/作文/.test(tBlob) || mentionsQuizDate);
        }

        if (mentionsQuizDate && (t.subjectId === quiz.subjectId || tBlob.includes(quiz.subject))) {
          return true;
        }
        if (t.subjectId === quiz.subjectId && prepDayList.includes(tDateShort)) {
          return true;
        }
        if (prepDayList.includes(tDateShort) && tBlob.includes(quiz.subject)) {
          return true;
        }
        return false;
      });

  const sortedTasks = [...matchedTasks].sort((a, b) =>
    String(a.effectiveDate || a.date).localeCompare(String(b.effectiveDate || b.date))
  );

  const doneTasks = [];
  const missingTasks = [];
  for (const t of sortedTasks) {
    const eff = taskEffectiveStatus(t, localUploads, remoteSubs);
    if (eff === 'verified') doneTasks.push(t);
    else missingTasks.push(t);
  }

  // 3. Practice exams linked to this quiz
  const matchedExams = (data.practiceExams || []).filter(ex => {
    if (isFinalExam) return true;
    if (ex.subjectId !== quiz.subjectId) return false;
    const blob = `${ex.title || ''} ${ex.reason || ''}`;
    return blob.includes(qDateShort) || (qDateNoZero && blob.includes(qDateNoZero));
  });

  // 4. Previously submitted exercises with unfixed mistakes/omissions (same subject)
  const allSubs = allSubmissionsMerged(data);
  const pastIssues = isCompositionOnly
    ? []
    : (data.dailyTasks || []).filter(t => {
        if (!isFinalExam && t.subjectId !== quiz.subjectId) return false;
        return t.status === 'verified' && hasErrorToFix(t.conceptCorrection);
      });

  // Also include graded extra uploads that have unfixed conceptCorrection
  const extraSubIssues = isCompositionOnly
    ? []
    : allSubs.filter(s => {
        if (!isFinalExam && s.subjectId !== quiz.subjectId) return false;
        if (!hasErrorToFix(s.conceptCorrection)) return false;
        return !pastIssues.some(pt => String(s.target || '').includes(pt.id));
      });

  // 5. Weaknesses relevant to this quiz
  const matchedWeaknesses = isCompositionOnly
    ? []
    : (data.weaknesses || []).filter(w => {
        if (w.status === 'resolved') return false;
        if (isFinalExam) return true;
        if (w.subjectId !== quiz.subjectId) return false;
        const wBlob = `${w.unit || ''} ${w.evidence || ''} ${w.linkedSchedule || ''}`;
        if (wBlob.includes(qDateShort) || (qDateNoZero && wBlob.includes(qDateNoZero))) return true;
        const scopeCodes = scopeText.match(/\d+-\d+|L\d+|U\d+/gi) || [];
        if (scopeCodes.length && scopeCodes.some(c => wBlob.toUpperCase().includes(c.toUpperCase()))) {
          return true;
        }
        return scopeCodes.length === 0;
      });

  // 6. Readiness calculation (transparent student progress %)
  const unitAvg = matchedUnits.length
    ? matchedUnits.reduce((s, u) => s + unitPct(u), 0) / matchedUnits.length
    : null;
  const taskRatio = sortedTasks.length ? (doneTasks.length / sortedTasks.length) * 100 : null;

  let readinessPct = 0;
  if (unitAvg !== null && taskRatio !== null) {
    readinessPct = Math.round(unitAvg * 0.55 + taskRatio * 0.45);
  } else if (unitAvg !== null) {
    readinessPct = Math.round(unitAvg);
  } else if (taskRatio !== null) {
    readinessPct = Math.round(taskRatio);
  }

  const totalPastIssues = pastIssues.length + extraSubIssues.length;
  const hasTodayTask = missingTasks.some(t => t.effectiveDate === todayStr);
  const daysLeft = daysBetween(todayStr, quiz.date);

  return {
    quiz,
    daysLeft,
    isFinalExam,
    isCompositionOnly,
    units: matchedUnits,
    tasks: sortedTasks,
    doneTasks,
    missingTasks,
    exams: matchedExams,
    pastIssues,
    extraSubIssues,
    totalPastIssues,
    weaknesses: matchedWeaknesses,
    readinessPct,
    hasTodayTask
  };
}

export function computeExamReadiness(data, rollingTasks, localUploads) {
  const units = Array.isArray(data.units) ? data.units : [];
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const remoteSubs = data.submissions || [];
  const todayStr = getTodayStr();

  const overallPct = units.length
    ? Math.round(units.reduce((sum, u) => sum + unitPct(u), 0) / units.length)
    : 0;
  const doneUnits = units.filter(u => unitPct(u) === 100).length;
  const inProgressUnits = units.filter(u => {
    const p = unitPct(u);
    return p > 0 && p < 100;
  }).length;
  const notStartedUnits = units.length - doneUnits - inProgressUnits;

  const doneTasks = (rollingTasks || []).filter(
    t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified'
  );
  const allSubs = allSubmissionsMerged(data);

  const baselineAvg = Number(data.meta?.baselineAvg || 82.39);
  const topBenchmarkAvg = Number(data.meta?.topBenchmarkAvg || 87.17);
  const top3TargetAvg = Number(data.meta?.top3TargetAvg || 90.0);

  const upcomingQuizzes = (data.weeklyQuizzes || []).filter(q => q.date >= todayStr);

  const subjectCards = subjects.map(s => {
    const st = subjectStats(data, s.id);
    const nextQuiz = upcomingQuizzes.find(q => q.subjectId === s.id && q.subject !== '期末考') || null;
    const scoreGap = Number(s.targetScore || 0) - Number(s.prevScore || 0);
    const weeklyVsExam = Number((Number(s.weeklyAvg || 0) - Number(s.prevScore || 0)).toFixed(1));
    const recentSub = allSubs.find(sub => sub.subjectId === s.id) || null;
    return {
      ...s,
      ...st,
      nextQuiz,
      scoreGap,
      weeklyVsExam,
      recentSub
    };
  });

  // Transparent predicted Exam 3 score per subject (Plan C: generous positive gains + strict non-expiring penalties)
  let totalWeight = 0;
  let weightedEstSum = 0;
  let weightedBaseSum = 0;
  let weightedTargetSum = 0;

  const pocketSheets = Array.isArray(data.pocketQuizzes?.sheets) ? data.pocketQuizzes.sheets : [];
  const stratGaps = Array.isArray(data.strategy?.subjectGaps) ? data.strategy.subjectGaps : [];

  const subjectMeters = subjectCards.map(s => {
    const w = Number(s.weight || 1);
    const exam2 = Number(s.prevScore || 80);
    const target = Number(s.targetScore || 90);
    const gap = Math.max(0, target - exam2);
    const subjSubs = allSubs.filter(sub => sub.subjectId === s.id);
    const subjTasks = (rollingTasks || []).filter(t => t.subjectId === s.id);
    const subjPockets = pocketSheets.filter(sh => sh.subjectId === s.id && (!sh.date || sh.date <= todayStr));
    const verifiedPockets = subjPockets.filter(
      sh => getPocketEvaluation(sh, localUploads, remoteSubs).state === 'verified'
    );
    const retryPockets = subjPockets.filter(
      sh => getPocketEvaluation(sh, localUploads, remoteSubs).state === 'retry'
    );
    const verifiedSubs = subjSubs.filter(sub => !sub.status || sub.status === 'verified');
    const totalVerifiedWork = verifiedSubs.length + verifiedPockets.length;

    // 1. Generous positive momentum (Plan C): unit mastery + verified submissions & pocket quizzes + weekly quiz upside
    const activeMomentum = Math.min(1, totalVerifiedWork * 0.25 + (s.doneUnits > 0 ? 0.3 : 0));
    const progressFactor = Math.min(1, (s.pct / 100) * 0.45 + activeMomentum * 0.55);
    const rawGain = gap * progressFactor;

    const stratEntry = stratGaps.find(g => g.subjectId === s.id);
    const latestWeeklyAvg = typeof stratEntry?.weeklyAvg === 'number' ? stratEntry.weeklyAvg : s.weeklyAvg;

    let quizBonus = 0;
    if (typeof s.recentQuizScore === 'number') {
      if (s.recentQuizScore > exam2) {
        quizBonus = Math.min(8.0, Number(((s.recentQuizScore - exam2) * 0.45).toFixed(1)));
      }
    } else if (typeof latestWeeklyAvg === 'number' && latestWeeklyAvg > exam2 && totalVerifiedWork > 0) {
      quizBonus = Math.min(6.5, Number(((latestWeeklyAvg - exam2) * 0.4).toFixed(1)));
    }
    const totalGain = rawGain + quizBonus;

    // 2. Strict non-expiring penalties (overdue tasks, retry pocket quizzes, upcoming quiz with no work, quiz drop, unfixed errors)
    let penalty = 0;
    const penaltyReasons = [];

    const overdueTasks = subjTasks.filter(
      t => t.date < todayStr && taskEffectiveStatus(t, localUploads, remoteSubs) !== 'verified'
    );
    if (overdueTasks.length > 0) {
      const p = Math.min(4.0, overdueTasks.length * 1.5);
      penalty += p;
      penaltyReasons.push(`有 ${overdueTasks.length} 項逾期未上傳 (-${p.toFixed(1)})`);
    }

    if (retryPockets.length > 0) {
      const p = Math.min(3.0, retryPockets.length * 1.5);
      penalty += p;
      penaltyReasons.push(`有 ${retryPockets.length} 張隨身單待重算訂正 (-${p.toFixed(1)})`);
    }

    if (s.nextQuiz) {
      const qDays = daysBetween(todayStr, s.nextQuiz.date);
      if (qDays >= 0 && qDays <= 10 && totalVerifiedWork === 0) {
        const p = qDays <= 5 ? 3.0 : 2.0;
        penalty += p;
        penaltyReasons.push(`${s.nextQuiz.date.slice(5).replace('-', '/')} 週考剩 ${qDays} 天，尚無上傳作答 (-${p.toFixed(1)})`);
      }
    }

    if (typeof s.recentQuizScore === 'number' && s.recentQuizScore < exam2) {
      const isHardPaper =
        typeof s.recentQuizClassAvg === 'number' && s.recentQuizScore >= s.recentQuizClassAvg + 5;
      if (!isHardPaper) {
        const belowClassAvg =
          typeof s.recentQuizClassAvg === 'number' && s.recentQuizScore < s.recentQuizClassAvg;
        const baseDrop = Number(((exam2 - s.recentQuizScore) * 0.5).toFixed(1));
        const dropPts = Math.min(5.0, Number((baseDrop + (belowClassAvg ? 1.0 : 0)).toFixed(1)));
        if (dropPts > 0) {
          penalty += dropPts;
          const label = belowClassAvg
            ? `近期週考 ${s.recentQuizScore} 分低於二段與班均 ${s.recentQuizClassAvg} (-${dropPts.toFixed(1)})`
            : `近期週考 ${s.recentQuizScore} 分低於二段 (-${dropPts.toFixed(1)})`;
          penaltyReasons.push(label);
        }
      }
    }

    const unfixedSubs = subjSubs.filter(
      sub => sub.status === 'retry' || hasErrorToFix(sub.conceptCorrection)
    );
    if (unfixedSubs.length > 0) {
      const p = Math.min(2.0, unfixedSubs.length * 1.0);
      penalty += p;
      penaltyReasons.push(`前次作答留有待補觀念 (-${p.toFixed(1)})`);
    }

    const effectiveGain = totalVerifiedWork === 0 && penalty > 0 ? 0 : totalGain;
    const estimatedScore = Number(Math.max(40, Math.min(100, exam2 + effectiveGain - penalty)).toFixed(1));
    const gainSoFar = Number((estimatedScore - exam2).toFixed(1));
    const remainingGap = Number(Math.max(0, target - estimatedScore).toFixed(1));
    const isNegative = gainSoFar < 0;

    totalWeight += w;
    weightedEstSum += estimatedScore * w;
    weightedBaseSum += exam2 * w;
    weightedTargetSum += target * w;

    return {
      ...s,
      estimatedScore,
      gainSoFar,
      penalty: Number(penalty.toFixed(1)),
      penaltyReasons,
      isNegative,
      remainingGap
    };
  });

  // Float negative / declining subjects to the top so they get immediate attention
  subjectMeters.sort((a, b) => {
    if (a.isNegative !== b.isNegative) return a.isNegative ? -1 : 1;
    if (a.isNegative && b.isNegative) return a.gainSoFar - b.gainSoFar;
    return 0;
  });

  const predictedAvg = totalWeight ? Number((weightedEstSum / totalWeight).toFixed(1)) : baselineAvg;
  const targetWeightedAvg = totalWeight ? Number((weightedTargetSum / totalWeight).toFixed(1)) : top3TargetAvg;

  return {
    overallPct,
    totalUnits: units.length,
    doneUnits,
    inProgressUnits,
    notStartedUnits,
    remainingUnits: units.length - doneUnits,
    doneTasksCount: doneTasks.length,
    totalTasksCount: (rollingTasks || []).length,
    gradedSubsCount: allSubs.length,
    baselineAvg,
    topBenchmarkAvg,
    top3TargetAvg,
    predictedAvg,
    targetWeightedAvg,
    gainAvgSoFar: Number((predictedAvg - baselineAvg).toFixed(1)),
    gapToTop3: Number(Math.max(0, top3TargetAvg - predictedAvg).toFixed(1)),
    gapToTopBenchmark: Number(Math.max(0, topBenchmarkAvg - predictedAvg).toFixed(1)),
    subjectCards: subjectMeters
  };
}
