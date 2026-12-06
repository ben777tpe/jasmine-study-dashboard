import {
  ICONS,
  LOCAL_UPLOADS_KEY,
  escapeHtml,
  getTodayStr,
  getLocalUploads,
  computeRollingTasks,
  computeExamReadiness,
  daysBetween,
  showToast
} from './utils.js?v=9.0';
import { renderExamOverviewModule } from './modules/exam-overview.js?v=9.0';
import { renderQuizPrepModule } from './modules/quiz-prep.js?v=9.0';
import {
  renderUploadModal,
  renderSettingsModal,
  buildUploadDropdownCatalog,
  submitUploadForm,
  testOrSaveSettings
} from './modules/upload.js?v=9.0';

const VALID_MODULES = ['exam', 'quiz'];
const PUBLIC_REPO_API = 'https://api.github.com/repos/ben777tpe/jasmine-study-dashboard';

let data = null;
let lastSyncSignature = '';

const state = {
  activeModule: 'exam',
  selectedSubjectId: 'science',
  examDetailTab: 'units',
  selectedQuizId: null,
  weeklyReportOpen: false,
  showAllQuizzes: false,
  uploadModalOpen: false,
  settingsModalOpen: false,
  uploadErrorMsg: '',
  settingsCheckMsg: '',
  settingsCheckOk: false,
  selectedFiles: [],
  uploadPreset: { subjectId: 'science', type: 'homework', target: '' },
  isUploading: false,
  watchingSubId: null
};

function syncModuleFromHash() {
  const hash = window.location.hash.replace('#', '').trim();
  if (VALID_MODULES.includes(hash)) {
    state.activeModule = hash;
  } else if (hash === 'schedule' || hash === 'weaknesses') {
    state.activeModule = 'quiz';
  } else if (hash === 'strategy' || hash === 'subjects') {
    state.activeModule = 'exam';
  }
}

function setModule(modName) {
  if (!VALID_MODULES.includes(modName)) return;
  state.activeModule = modName;
  history.replaceState(null, '', `#${modName}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

/**
 * 直接向 GitHub API 讀取今日最新上傳清單（繞過 GitHub Pages 45～60 秒靜態部署延遲），
 * 讓手機一拍完上傳，電腦版網頁幾秒內就自動同步變成「✓ OK」！
 */
async function fetchLiveTodaySubmissions(existingSubs = []) {
  const todayStr = getTodayStr();
  try {
    const res = await fetch(`${PUBLIC_REPO_API}/contents/submissions/${todayStr}?t=${Date.now()}`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    });
    if (!res.ok) return existingSubs;
    const files = await res.json();
    if (!Array.isArray(files)) return existingSubs;

    const jsonFiles = files.filter(f => f.name && f.name.endsWith('.json') && f.download_url);
    if (!jsonFiles.length) return existingSubs;

    const fetched = await Promise.all(
      jsonFiles.map(async jf => {
        try {
          const r = await fetch(`${jf.download_url}?t=${Date.now()}`, { cache: 'no-store' });
          return r.ok ? await r.json() : null;
        } catch (_) {
          return null;
        }
      })
    );

    const byId = new Map();
    for (const item of existingSubs) {
      if (item && item.id) byId.set(item.id, item);
    }
    for (const item of fetched) {
      if (item && item.id) {
        const prev = byId.get(item.id);
        // Prefer graded feedback / conceptCorrection if already present
        if (prev && (prev.feedback || prev.conceptCorrection) && !item.conceptCorrection) {
          byId.set(item.id, prev);
        } else {
          byId.set(item.id, item);
        }
      }
    }
    return [...byId.values()].sort((a, b) =>
      String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || ''))
    );
  } catch (_) {
    return existingSubs;
  }
}

async function loadAllModules(includeLiveApi = true) {
  const bust = Date.now();
  let bundle = null;

  try {
    const [metaRes, schedRes, stratRes, weakRes, subjRes] = await Promise.all([
      fetch(`./data/meta.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/schedule.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/strategy.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/weaknesses.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/subjects.json?t=${bust}`, { cache: 'no-store' })
    ]);

    if (metaRes.ok && schedRes.ok && stratRes.ok && weakRes.ok && subjRes.ok) {
      const [meta, sched, strategy, weakData, subjBundle] = await Promise.all([
        metaRes.json(),
        schedRes.json(),
        stratRes.json(),
        weakRes.json(),
        subjRes.json()
      ]);
      const weakPayload = Array.isArray(weakData)
        ? { weeklyReport: null, weaknesses: weakData }
        : { weeklyReport: weakData.weeklyReport || null, weaknesses: weakData.weaknesses || [] };
      bundle = {
        meta,
        weeklyQuizzes: sched.weeklyQuizzes || [],
        dailyTasks: sched.dailyTasks || [],
        dailyLogs: sched.dailyLogs || [],
        strategy,
        weeklyReport: weakPayload.weeklyReport,
        weaknesses: weakPayload.weaknesses,
        subjects: subjBundle.subjects || [],
        units: subjBundle.units || [],
        practiceExams: subjBundle.practiceExams || [],
        submissions: subjBundle.submissions || []
      };
    }
  } catch (_) {}

  if (!bundle) {
    const fallback = await fetch(`./data.json?t=${bust}`, { cache: 'no-store' });
    if (!fallback.ok) throw new Error(`HTTP ${fallback.status}`);
    bundle = await fallback.json();
  }

  if (includeLiveApi) {
    bundle.submissions = await fetchLiveTodaySubmissions(bundle.submissions || []);
  }
  return bundle;
}

function computeSignature(d) {
  if (!d) return '';
  const taskSig = (d.dailyTasks || []).map(t => `${t.id}:${t.status}:${t.feedback || ''}:${t.conceptCorrection || ''}`).join('|');
  const subSig = (d.submissions || []).map(s => `${s.id}:${s.status}:${s.feedback || ''}:${s.conceptCorrection || ''}`).join('|');
  return `${taskSig}##${subSig}`;
}

async function syncCloudNow(manual = false) {
  // Don't disrupt open modals while user is typing/selecting files
  if (!manual && (state.uploadModalOpen || state.settingsModalOpen || state.isUploading)) return;
  try {
    const fresh = await loadAllModules(true);
    const newSig = computeSignature(fresh);
    const changed = newSig !== lastSyncSignature;
    data = fresh;
    lastSyncSignature = newSig;

    // Clean up local uploads that are already persisted in remote submissions
    const remoteIds = new Set((fresh.submissions || []).map(s => s.id));
    if (remoteIds.size) {
      const remainingLocal = getLocalUploads().filter(u => !remoteIds.has(u.id));
      localStorage.setItem(LOCAL_UPLOADS_KEY, JSON.stringify(remainingLocal));
    }

    if (changed || manual) {
      state.watchingSubId = null;
      render();
      if (manual) showToast('✓ 已同步最新進度');
    }
  } catch (_) {}
}

function startLiveGradingWatch(subId) {
  state.watchingSubId = subId;
  render();
  // Poll a few times over the next minute to pick up AI feedback once GitHub Actions finishes
  let count = 0;
  clearInterval(window.__liveSyncTimerFast);
  window.__liveSyncTimerFast = setInterval(async () => {
    count += 1;
    await syncCloudNow(false);
    if (count >= 10) clearInterval(window.__liveSyncTimerFast);
  }, 8000);
}

function openUploadModal(subjectId = 'science', type = 'homework', target = '') {
  const { todayItems, upcomingItems, examItems } = buildUploadDropdownCatalog(data);
  const allCatalog = [...todayItems, ...upcomingItems, ...examItems];

  let quickKey = '__custom__';
  if (target) {
    const idPrefix = target.split(/\s+/)[0];
    const found = allCatalog.find(
      it => it.key === `task:${idPrefix}` || it.key === `exam:${idPrefix}` || it.target === target
    );
    if (found) quickKey = found.key;
  } else {
    const firstPendingToday = todayItems.find(it => !it.label.startsWith('✓ '));
    quickKey = firstPendingToday ? firstPendingToday.key : '__custom__';
  }

  state.uploadPreset = { quickKey, subjectId, type, target, note: '' };
  state.selectedFiles = [];
  state.uploadErrorMsg = '';
  state.uploadModalOpen = true;
  render();
}

function render() {
  document.body.classList.toggle('modal-open', state.uploadModalOpen || state.settingsModalOpen);

  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const examStats = computeExamReadiness(data, rolling, localUploads);
  const nearQuizzesCount = (data.weeklyQuizzes || []).filter(
    q => q.date >= todayStr && daysBetween(todayStr, q.date) <= 13
  ).length;

  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const updatedShort = String(data.meta.updatedAt || data.meta.lastUpdated || '').slice(5, 16).replace('-', '/');

  const moduleViewHtml =
    state.activeModule === 'quiz'
      ? renderQuizPrepModule(data, state)
      : renderExamOverviewModule(data, state);

  document.getElementById('app').innerHTML = `
    <div class="page-shell">
      <header class="site-header">
        <div>
          <h1 class="brand-title">${escapeHtml(data.meta.studentName || 'Jasmine')} 的三段讀書桌</h1>
          <div class="brand-meta">
            <span>${escapeHtml(data.meta.termTitle || '八上第三次段考')}</span>
            <span class="meta-dot">·</span>
            <span class="countdown-text mono">距離段考 ${diffDays} 天</span>
            ${updatedShort ? `<span class="meta-dot">·</span><span class="mono">${escapeHtml(updatedShort)} 更新</span>` : ''}
          </div>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-subtle" id="btnTopSync" title="立即同步手機上傳進度">
            ${ICONS.refresh} 同步
          </button>
          <a class="btn btn-subtle" href="./print-today.html">
            ${ICONS.printer} 列印今日單
          </a>
          <button type="button" class="btn btn-primary" id="btnTopUpload">
            ${ICONS.camera} 傳作業／考卷
          </button>
          <button type="button" class="btn btn-subtle" id="btnTopSettings" title="上傳設定">
            ${ICONS.settings} 設定
          </button>
        </div>
      </header>

      <nav class="module-nav module-nav-2" role="tablist" aria-label="學習兩大層次">
        <button type="button" role="tab" aria-selected="${state.activeModule === 'exam'}"
          class="module-tab ${state.activeModule === 'exam' ? 'active' : ''}" data-go-module="exam">
          <span>段考總進度</span>
          <span class="tab-count mono">${examStats.overallPct}%</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'quiz'}"
          class="module-tab ${state.activeModule === 'quiz' ? 'active' : ''}" data-go-module="quiz">
          <span>週考備戰</span>
          <span class="tab-count mono">近兩週 ${nearQuizzesCount} 場</span>
        </button>
      </nav>

      <main>${moduleViewHtml}</main>
    </div>

    ${renderUploadModal(data, state)}
    ${renderSettingsModal(state)}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btnTopSync')?.addEventListener('click', () => syncCloudNow(true));

  document.getElementById('btnTopUpload')?.addEventListener('click', () => {
    const defaultSubj = state.selectedSubjectId || 'science';
    openUploadModal(defaultSubj, 'homework', '');
  });

  document.getElementById('btnTopSettings')?.addEventListener('click', () => {
    state.settingsModalOpen = true;
    render();
  });

  document.querySelectorAll('[data-go-module]').forEach(btn => {
    btn.addEventListener('click', () => setModule(btn.dataset.goModule));
  });

  document.getElementById('btnToggleAllQuizzes')?.addEventListener('click', () => {
    state.showAllQuizzes = !state.showAllQuizzes;
    render();
  });

  document.getElementById('btnToggleWeeklyReport')?.addEventListener('click', () => {
    state.weeklyReportOpen = !state.weeklyReportOpen;
    render();
  });

  document.querySelectorAll('[data-select-subject]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedSubjectId = btn.dataset.selectSubject;
      render();
    });
  });

  document.querySelectorAll('[data-exam-detail-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.examDetailTab = btn.dataset.examDetailTab;
      render();
    });
  });

  document.querySelectorAll('[data-select-quiz]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedQuizId = btn.dataset.selectQuiz;
      render();
    });
  });

  document.querySelectorAll('[data-open-quiz]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedQuizId = btn.dataset.openQuiz;
      setModule('quiz');
    });
  });

  document.querySelectorAll('[data-upload-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [subjectId, type, target] = btn.dataset.uploadPreset.split('|');
      openUploadModal(subjectId, type, (target || '').trim());
    });
  });

  if (state.uploadModalOpen) {
    const closeUp = () => {
      state.uploadModalOpen = false;
      state.selectedFiles = [];
      render();
    };
    document.getElementById('btnCloseUpload')?.addEventListener('click', closeUp);
    document.getElementById('btnCancelUpload')?.addEventListener('click', closeUp);
    document.getElementById('uploadBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'uploadBackdrop') closeUp();
    });
    document.getElementById('btnJumpSettings')?.addEventListener('click', () => {
      state.uploadModalOpen = false;
      state.settingsModalOpen = true;
      render();
    });
    document.getElementById('btnJumpSettingsFromErr')?.addEventListener('click', () => {
      state.uploadModalOpen = false;
      state.settingsModalOpen = true;
      render();
    });
    document.getElementById('upQuickSelect')?.addEventListener('change', ev => {
      const newKey = ev.target.value;
      const curNote = document.getElementById('upNote')?.value || '';
      state.uploadPreset = {
        ...state.uploadPreset,
        quickKey: newKey,
        target: newKey === '__custom__' ? '' : state.uploadPreset.target,
        note: curNote
      };
      render();
    });
    document.getElementById('upFiles')?.addEventListener('change', ev => {
      const curSubj = document.getElementById('upSubject')?.value || state.uploadPreset.subjectId;
      const curType = document.getElementById('upType')?.value || state.uploadPreset.type;
      const curTarget = document.getElementById('upTarget')?.value || '';
      const curNote = document.getElementById('upNote')?.value || '';
      state.uploadPreset = {
        ...state.uploadPreset,
        subjectId: curSubj,
        type: curType,
        target: curTarget,
        note: curNote
      };
      const files = Array.from(ev.target.files || []);
      state.selectedFiles = [...state.selectedFiles, ...files];
      render();
    });
    document.querySelectorAll('[data-remove-file]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedFiles.splice(Number(btn.dataset.removeFile), 1);
        render();
      });
    });
    document.getElementById('uploadForm')?.addEventListener('submit', ev =>
      submitUploadForm(ev, data, state, { render, startWatch: startLiveGradingWatch })
    );
  }

  if (state.settingsModalOpen) {
    const closeCfg = () => {
      state.settingsModalOpen = false;
      render();
    };
    document.getElementById('btnCloseSettings')?.addEventListener('click', closeCfg);
    document.getElementById('btnCancelSettings')?.addEventListener('click', closeCfg);
    document.getElementById('settingsBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'settingsBackdrop') closeCfg();
    });
    document.querySelectorAll('[data-repo-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('cfgRepo');
        if (input) input.value = btn.dataset.repoPreset;
      });
    });
    document.getElementById('btnTestToken')?.addEventListener('click', () =>
      testOrSaveSettings(null, state, { render }, false)
    );
    document.getElementById('settingsForm')?.addEventListener('submit', ev =>
      testOrSaveSettings(ev, state, { render }, true)
    );
  }
}

window.addEventListener('hashchange', () => {
  syncModuleFromHash();
  if (data) render();
});

// 切換回分頁或視窗聚焦時自動秒級同步手機上傳結果
window.addEventListener('focus', () => syncCloudNow(false));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncCloudNow(false);
});

window.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') {
    if (state.uploadModalOpen) {
      state.uploadModalOpen = false;
      render();
    } else if (state.settingsModalOpen) {
      state.settingsModalOpen = false;
      render();
    }
  }
});

async function init() {
  syncModuleFromHash();
  try {
    data = await loadAllModules(true);
    lastSyncSignature = computeSignature(data);
    render();
    // 視窗開啟期間每 15 秒自動檢查雲端新上傳
    setInterval(() => {
      if (document.visibilityState === 'visible') syncCloudNow(false);
    }, 15000);
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div class="page-shell">
        <div class="panel">
          <div class="panel-body">
            <div style="font-size:18px;font-weight:700;color:var(--alert);">無法載入讀書桌資料</div>
            <div style="margin-top:6px;color:var(--ink-muted);">${escapeHtml(err.message)}</div>
          </div>
        </div>
      </div>
    `;
  }
}

init();
