import {
  ICONS,
  LOCAL_UPLOADS_KEY,
  escapeHtml,
  getTodayStr,
  getLocalUploads,
  computeRollingTasks,
  taskEffectiveStatus,
  showToast
} from './utils.js?v=7.8';
import { renderScheduleModule } from './modules/schedule.js?v=7.8';
import { renderStrategyModule } from './modules/strategy.js?v=7.8';
import { renderWeaknessesModule } from './modules/weaknesses.js?v=7.8';
import { renderSubjectsModule } from './modules/subjects.js?v=7.8';
import {
  renderUploadModal,
  renderSettingsModal,
  submitUploadForm,
  testOrSaveSettings
} from './modules/upload.js?v=7.8';

const VALID_MODULES = ['schedule', 'strategy', 'weaknesses', 'subjects'];

let data = null;

const state = {
  activeModule: 'schedule',
  selectedTrackDate: null,
  showAllQuizzes: false,
  weaknessFilter: 'all',
  selectedSubjectId: 'science',
  historyTab: 'logs',
  uploadModalOpen: false,
  settingsModalOpen: false,
  uploadErrorMsg: '',
  settingsCheckMsg: '',
  settingsCheckOk: false,
  selectedFiles: [],
  uploadPreset: { subjectId: 'science', type: 'homework', target: '' },
  isUploading: false,
  watchingSubId: null,
  watchPollCount: 0
};

function syncModuleFromHash() {
  const hash = window.location.hash.replace('#', '').trim();
  if (VALID_MODULES.includes(hash)) {
    state.activeModule = hash;
  }
}

function setModule(modName) {
  if (!VALID_MODULES.includes(modName)) return;
  state.activeModule = modName;
  history.replaceState(null, '', `#${modName}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

async function loadAllModules() {
  const bust = Date.now();
  try {
    const [metaRes, schedRes, stratRes, weakRes, subjRes] = await Promise.all([
      fetch(`./data/meta.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/schedule.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/strategy.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/weaknesses.json?t=${bust}`, { cache: 'no-store' }),
      fetch(`./data/subjects.json?t=${bust}`, { cache: 'no-store' })
    ]);

    if (metaRes.ok && schedRes.ok && stratRes.ok && weakRes.ok && subjRes.ok) {
      const [meta, sched, strategy, weaknesses, subjBundle] = await Promise.all([
        metaRes.json(),
        schedRes.json(),
        stratRes.json(),
        weakRes.json(),
        subjRes.json()
      ]);
      return {
        meta,
        weeklyQuizzes: sched.weeklyQuizzes || [],
        dailyTasks: sched.dailyTasks || [],
        dailyLogs: sched.dailyLogs || [],
        strategy,
        weaknesses,
        subjects: subjBundle.subjects || [],
        units: subjBundle.units || [],
        practiceExams: subjBundle.practiceExams || [],
        submissions: subjBundle.submissions || []
      };
    }
  } catch (_) {}

  const fallback = await fetch(`./data.json?t=${bust}`, { cache: 'no-store' });
  if (!fallback.ok) throw new Error(`HTTP ${fallback.status}`);
  return fallback.json();
}

function startLiveGradingWatch(subId) {
  state.watchingSubId = subId;
  state.watchPollCount = 0;
  render();
  clearInterval(window.__gradingPollTimer);
  window.__gradingPollTimer = setInterval(() => checkLiveGradingResult(false), 6000);
}

async function checkLiveGradingResult(manual = false) {
  if (!state.watchingSubId && !manual) return;
  state.watchPollCount += 1;
  try {
    const fresh = await loadAllModules();
    const matched = (fresh.submissions || []).find(
      s => (!state.watchingSubId || s.id === state.watchingSubId) && s.status !== 'pending_review'
    );
    if (matched) {
      data = fresh;
      const updatedLocal = getLocalUploads().filter(u => u.id !== matched.id);
      localStorage.setItem(LOCAL_UPLOADS_KEY, JSON.stringify(updatedLocal));
      clearInterval(window.__gradingPollTimer);
      state.watchingSubId = null;
      render();
      showToast('批改完成，進度與弱點已更新', 4500);
      return;
    }
    if (manual) {
      data = fresh;
      render();
      showToast('已同步最新雲端資料');
    }
  } catch (_) {}

  if (state.watchPollCount >= 20) {
    clearInterval(window.__gradingPollTimer);
    state.watchingSubId = null;
    render();
  }
}

function openUploadModal(subjectId = 'science', type = 'homework', target = '') {
  state.uploadPreset = { subjectId, type, target };
  state.selectedFiles = [];
  state.uploadErrorMsg = '';
  state.uploadModalOpen = true;
  render();
}

function render() {
  document.body.classList.toggle('modal-open', state.uploadModalOpen || state.settingsModalOpen);

  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const remoteSubs = data.submissions || [];
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const todayList = rolling.filter(t => t.effectiveDate === todayStr);
  const doneToday = todayList.filter(
    t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified'
  ).length;

  const activeWeakCount = (data.weaknesses || []).filter(w => w.status !== 'resolved').length;
  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const updatedShort = String(data.meta.updatedAt || data.meta.lastUpdated || '').slice(5, 16).replace('-', '/');

  let moduleViewHtml = '';
  if (state.activeModule === 'schedule') {
    moduleViewHtml = renderScheduleModule(data, state);
  } else if (state.activeModule === 'strategy') {
    moduleViewHtml = renderStrategyModule(data);
  } else if (state.activeModule === 'weaknesses') {
    moduleViewHtml = renderWeaknessesModule(data, state);
  } else {
    moduleViewHtml = renderSubjectsModule(data, state);
  }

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
          <a class="btn btn-subtle" href="./print-today.html">
            ${ICONS.printer} 列印今日單
          </a>
          <button type="button" class="btn btn-primary" id="btnTopUpload">
            ${ICONS.camera} 傳照片驗收
          </button>
          <button type="button" class="btn btn-subtle" id="btnTopSettings" title="上傳設定">
            ${ICONS.settings} 設定
          </button>
        </div>
      </header>

      <nav class="module-nav" role="tablist" aria-label="學習頁四大模組">
        <button type="button" role="tab" aria-selected="${state.activeModule === 'schedule'}"
          class="module-tab ${state.activeModule === 'schedule' ? 'active' : ''}" data-go-module="schedule">
          <span>今日課表</span>
          <span class="tab-count mono">${doneToday}/${todayList.length}</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'strategy'}"
          class="module-tab ${state.activeModule === 'strategy' ? 'active' : ''}" data-go-module="strategy">
          <span>提分策略</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'weaknesses'}"
          class="module-tab ${state.activeModule === 'weaknesses' ? 'active' : ''}" data-go-module="weaknesses">
          <span>弱點與改法</span>
          <span class="tab-count mono">${activeWeakCount}</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'subjects'}"
          class="module-tab ${state.activeModule === 'subjects' ? 'active' : ''}" data-go-module="subjects">
          <span>七科進度</span>
        </button>
      </nav>

      ${
        state.watchingSubId
          ? `
        <div class="live-notice">
          <span>正在批改剛傳上來的照片，改完會自動更新課表與弱點...</span>
          <button type="button" class="btn btn-subtle btn-sm" id="btnPollNow">${ICONS.refresh} 檢查結果</button>
        </div>
      `
          : ''
      }

      <main>${moduleViewHtml}</main>
    </div>

    ${renderUploadModal(data, state)}
    ${renderSettingsModal(state)}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btnTopUpload')?.addEventListener('click', () => {
    const defaultSubj = state.activeModule === 'subjects' ? state.selectedSubjectId : 'science';
    openUploadModal(defaultSubj, 'homework', '');
  });

  document.getElementById('btnTopSettings')?.addEventListener('click', () => {
    state.settingsModalOpen = true;
    render();
  });

  document.getElementById('btnPollNow')?.addEventListener('click', () => checkLiveGradingResult(true));
  document.getElementById('btnRefreshCloud')?.addEventListener('click', () => checkLiveGradingResult(true));

  document.querySelectorAll('[data-go-module]').forEach(btn => {
    btn.addEventListener('click', () => setModule(btn.dataset.goModule));
  });

  document.getElementById('btnToggleAllQuizzes')?.addEventListener('click', () => {
    state.showAllQuizzes = !state.showAllQuizzes;
    render();
  });

  document.querySelectorAll('[data-select-day]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetDate = btn.dataset.selectDay;
      state.selectedTrackDate = targetDate;
      render();
      if (targetDate > getTodayStr()) {
        const row = document.querySelector(`[data-day-row="${targetDate}"]`);
        row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  document.querySelectorAll('[data-jump-weakness]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.jumpWeakness;
      state.weaknessFilter = ['history', 'civics', 'geography'].includes(sid) ? 'social' : sid;
      setModule('weaknesses');
    });
  });

  document.querySelectorAll('[data-weak-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.weaknessFilter = btn.dataset.weakFilter;
      render();
    });
  });

  document.querySelectorAll('[data-select-subject]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedSubjectId = btn.dataset.selectSubject;
      render();
    });
  });

  document.querySelectorAll('[data-history-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.historyTab = btn.dataset.historyTab;
      render();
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
    document.getElementById('upFiles')?.addEventListener('change', ev => {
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
    data = await loadAllModules();
    render();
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
