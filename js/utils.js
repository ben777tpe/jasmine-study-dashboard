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
  if (status === 'verified' || status === 'uploaded' || status === 'pending_review' || status === 'ok') {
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
  normalPending.sort((a, b) => {
    const aRetry = a.status === 'retry' ? 0 : 1;
    const bRetry = b.status === 'retry' ? 0 : 1;
    if (aRetry !== bRetry) return aRetry - bRetry;
    return String(a.date).localeCompare(String(b.date));
  });

  const dayCountMap = { [todayStr]: urgentTasks.length };
  const maxCapForDate = dStr => (isWeekendStr(dStr) ? 3 : 2);

  let cursorDate = todayStr;
  const scheduledNormal = normalPending.map(t => {
    let targetDate = t.date > cursorDate ? t.date : cursorDate;
    while ((dayCountMap[targetDate] || 0) >= maxCapForDate(targetDate)) {
      targetDate = addDaysStr(targetDate, 1);
    }
    dayCountMap[targetDate] = (dayCountMap[targetDate] || 0) + 1;
    cursorDate = targetDate;

    const wasOverdue = t.date < todayStr;
    let note = '';
    if (t.status === 'retry') {
      note = '錯題還沒重算對，優先補完';
    } else if (wasOverdue) {
      note = `原排 ${t.date.slice(5)} 未驗收，順延到今天`;
    }

    return {
      ...t,
      effectiveDate: targetDate,
      effectiveWeekday: getWeekdayLabel(targetDate),
      quizUrgent: false,
      scheduleNote: note
    };
  });

  return [...urgentTasks, ...scheduledNormal, ...verifiedTasks];
}

export function taskEffectiveStatus(task, localUploads, remoteSubmissions = []) {
  if (task.status === 'verified' || task.status === 'ok') return 'verified';
  const combined = [...(localUploads || []), ...(remoteSubmissions || [])];
  const hasUpload = combined.some(u => {
    if (u.subjectId !== task.subjectId) return false;
    const tgt = String(u.target || '');
    return (
      (task.id && tgt.includes(task.id)) ||
      (task.unitCode && tgt.includes(task.unitCode)) ||
      (task.title && tgt.includes(task.title))
    );
  });
  return hasUpload ? 'verified' : task.status;
}

export function buildSevenDayTrack(data, rollingTasks, localUploads) {
  const todayStr = getTodayStr();
  const remoteSubs = data.submissions || [];
  const days = [];

  for (let offset = -2; offset <= 4; offset++) {
    const dStr = addDaysStr(todayStr, offset);
    const wk = getWeekdayLabel(dStr);
    const dayTasks = rollingTasks.filter(t => t.effectiveDate === dStr);
    const dayLogs = (data.dailyLogs || []).filter(l => l.date === dStr);

    let stateText = '無排程';
    let allDone = false;

    if (dStr < todayStr) {
      const doneTasks = dayTasks.filter(t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified').length;
      const doneLogs = dayLogs.filter(l => l.status === 'verified').length;
      if (dayTasks.length > 0) {
        allDone = doneTasks === dayTasks.length;
        stateText = allDone ? `✓ ${doneTasks}/${dayTasks.length} OK` : `${doneTasks}/${dayTasks.length} OK`;
      } else if (dayLogs.length > 0) {
        allDone = doneLogs === dayLogs.length;
        stateText = allDone ? `✓ 聯絡簿 ${doneLogs}/${dayLogs.length}` : `併入今日課表`;
      } else {
        stateText = '—';
      }
    } else if (dStr === todayStr) {
      const doneCnt = dayTasks.filter(t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified').length;
      allDone = dayTasks.length > 0 && doneCnt === dayTasks.length;
      stateText = dayTasks.length ? (allDone ? `✓ ${doneCnt}/${dayTasks.length} OK` : `今日 ${doneCnt}/${dayTasks.length}`) : '✓ 今日 OK';
    } else {
      stateText = dayTasks.length ? `預排 ${dayTasks.length} 項` : '彈性複習';
    }

    const dayQuizzes = (data.weeklyQuizzes || []).filter(q => q.date === dStr);
    const quizTag = dayQuizzes.length
      ? `週考：${dayQuizzes.map(q => `${q.subject}${q.scope.slice(0, 5)}`).join('、')}`
      : '';

    days.push({
      date: dStr,
      shortDate: dStr.slice(5).replace('-', '/'),
      weekday: wk,
      isToday: dStr === todayStr,
      allDone,
      stateText,
      quizTag,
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
