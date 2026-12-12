const RAW_HISTORY_URL =
  'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main/data/score_history.json';
const LOCAL_HISTORY_URL = './data/score_history.json';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const TARGET_VERSION = 'v12.19';

let authoritativeHistory = null;
let historyFetchPromise = null;

async function fetchAuthoritativeScoreHistory(forceFresh = false) {
  if (authoritativeHistory && !forceFresh) return authoritativeHistory;
  if (historyFetchPromise && !forceFresh) return historyFetchPromise;

  historyFetchPromise = (async () => {
    const bust = `t=${Date.now()}&r=${Math.random().toString(36).slice(2, 7)}`;
    for (const base of [RAW_HISTORY_URL, LOCAL_HISTORY_URL]) {
      try {
        const res = await fetch(`${base}?${bust}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.entries) && json.entries.length) {
            authoritativeHistory = json;
            return json;
          }
        }
      } catch (_) {
        // try next source
      }
    }
    return null;
  })();

  return historyFetchPromise;
}

function clampPct(val) {
  return Math.max(0, Math.min(100, ((val - 70) / 30) * 100));
}

function getLatestScoreSummary(history) {
  if (!history || !Array.isArray(history.entries) || !history.entries.length) return null;
  const latest = history.entries[history.entries.length - 1];
  const predictedAvg = Number(latest.predictedAvg);
  if (!Number.isFinite(predictedAvg)) return null;

  const baselineAvg = Number(history.baselineAvg || 82.39);
  const top3TargetAvg = Number(history.top3TargetAvg || 90.0);
  const delta = Number(latest.delta || 0);
  const gapToTop3 = Math.max(0, Number((top3TargetAvg - predictedAvg).toFixed(1)));
  const gainSoFar = Number((predictedAvg - baselineAvg).toFixed(1));

  return {
    predictedAvg,
    predictedStr: predictedAvg.toFixed(1),
    baselineAvg,
    top3TargetAvg,
    delta,
    gapToTop3,
    gainSoFar,
    updatedAt: history.updatedAt || ''
  };
}

function syncHeroMeterCard(info) {
  const liveScoreEl = document.querySelector('.meter-hero-cell.is-mid .meter-hero-val');
  if (!liveScoreEl) return;

  const card = liveScoreEl.closest('.meter-hero-card, .hero-meter-card, .card, section');
  if (liveScoreEl.textContent.trim() !== info.predictedStr) {
    liveScoreEl.textContent = info.predictedStr;
    if (info.gainSoFar >= 0) {
      liveScoreEl.style.color = '';
    }
  }

  if (!card) return;

  card.querySelectorAll('.meter-hero-cell .meter-hero-val span').forEach(span => {
    if (/還差\s*\+?\d+(?:\.\d+)?/.test(span.textContent || '')) {
      const nextText = `（還差 +${info.gapToTop3.toFixed(1)}）`;
      if (span.textContent !== nextText) {
        span.textContent = nextText;
      }
    }
  });
}

function syncScheduleScoreStrip(info) {
  const strip = document.querySelector('.techo-score-strip');
  if (!strip) return;

  const basePct = clampPct(info.baselineAvg);
  const estPct = clampPct(info.predictedAvg);
  const fillLeft = Math.min(basePct, estPct);
  const fillWidth = Math.max(2, Math.abs(estPct - basePct));
  const isDrop = info.predictedAvg < info.baselineAvg;

  const deltaFill = strip.querySelector('.techo-ruler-delta-fill');
  if (deltaFill) {
    deltaFill.style.left = `${fillLeft}%`;
    deltaFill.style.width = `${fillWidth}%`;
    deltaFill.classList.toggle('is-neg', isDrop);
  }

  const readout = strip.querySelector('.techo-score-readout');
  if (readout) {
    readout.querySelectorAll('span').forEach(span => {
      const txt = span.textContent || '';
      if (/預估|推估/.test(txt)) {
        const strong = span.querySelector('strong');
        if (strong) {
          if (strong.textContent.trim() !== info.predictedStr) {
            strong.textContent = info.predictedStr;
          }
        } else {
          const updated = txt.replace(/((?:預估|推估)\s*)\d{2}(?:\.\d)?/, `$1${info.predictedStr}`);
          if (updated !== txt) span.textContent = updated;
        }
        span.classList.toggle('text-coral', isDrop);
        span.classList.toggle('text-matcha', !isDrop);
      } else if (/還差/.test(txt)) {
        const strong = span.querySelector('strong');
        if (strong) {
          const gapText = `+${info.gapToTop3.toFixed(1)}`;
          if (strong.textContent.trim() !== gapText) strong.textContent = gapText;
        } else {
          const updated = txt.replace(/還差\s*\+?\d+(?:\.\d+)?/, `還差 +${info.gapToTop3.toFixed(1)}`);
          if (updated !== txt) span.textContent = updated;
        }
      }
    });
  }
}

function cleanRedundantPocketStageIcons() {
  document.querySelectorAll('.pocket-card').forEach(card => {
    card.querySelectorAll('.btn-pocket-grading, .pocket-grading-box, [data-pocket-check]').forEach(el => {
      el.remove();
    });
  });
}

function syncVersionAndChangelog() {
  document.querySelectorAll('#btnChangelog, #btnVersion, .version-pill, [data-open-changelog]').forEach(el => {
    if (/v12\.\d+/.test(el.textContent || '') && !el.textContent.includes(TARGET_VERSION)) {
      el.textContent = el.textContent.replace(/v12\.\d+/, TARGET_VERSION);
    }
  });

  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (list && list.dataset.v1219Added !== '1') {
    list.dataset.v1219Added = '1';
    const entry = document.createElement('div');
    entry.className = 'changelog-entry';
    entry.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">${TARGET_VERSION}</span> 2026/12/12 — 修正每日漲跌走勢圖標記壓字問題</div>
      <ul>
        <li><strong>左右參考線標籤獨立留白</strong>：將「目標 90.0／頂標 87.2／二段 82.4」移至折線圖右側獨立留白區，並在左右端點內縮間距，徹底消除 12/05 與 12/12 分數壓字。</li>
        <li><strong>智慧避開虛線＋白底描邊</strong>：接近頂標虛線下緣的分數自動改標於圓點下方並加上柔和白底描邊，讓每個日期的數字都清晰可讀。</li>
      </ul>
    `;
    list.insertBefore(entry, list.firstChild);
  }
}

function upgradeSyncButtonTooltip() {
  const syncBtn = document.getElementById('btnTopSync');
  if (syncBtn && syncBtn.dataset.forceRefreshBound !== '1') {
    syncBtn.dataset.forceRefreshBound = '1';
    syncBtn.title = '強制清除快取並重新載入最新雲端資料（不吃舊快取）';
  }
}

async function performHardRefresh(btn) {
  if (btn) {
    btn.disabled = true;
    btn.dataset.refreshing = '1';
    btn.textContent = '↻ 強制重整中…';
  }

  try {
    localStorage.removeItem(LOCAL_UPLOADS_KEY);
    sessionStorage.clear();
  } catch (_) {}

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch (_) {}

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch (_) {}

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('_refresh', String(Date.now()));
  window.location.replace(nextUrl.toString());
}

document.addEventListener(
  'click',
  event => {
    const syncBtn = event.target?.closest?.('#btnTopSync');
    if (!syncBtn) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (syncBtn.dataset.refreshing === '1') return;
    performHardRefresh(syncBtn);
  },
  true
);

window.addEventListener('pageshow', event => {
  if (event.persisted) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_refresh', String(Date.now()));
    window.location.replace(nextUrl.toString());
  }
});

let syncRafScheduled = false;
function scheduleSyncLock() {
  if (syncRafScheduled) return;
  syncRafScheduled = true;
  requestAnimationFrame(async () => {
    syncRafScheduled = false;
    upgradeSyncButtonTooltip();
    cleanRedundantPocketStageIcons();
    syncVersionAndChangelog();

    const history = await fetchAuthoritativeScoreHistory(false);
    const info = getLatestScoreSummary(history);
    if (!info) return;

    syncHeroMeterCard(info);
    syncScheduleScoreStrip(info);
  });
}

function initSyncScoreLock() {
  fetchAuthoritativeScoreHistory(true).then(() => scheduleSyncLock());
  const app = document.getElementById('app') || document.body;
  const observer = new MutationObserver(() => scheduleSyncLock());
  observer.observe(app, { childList: true, subtree: true });
  scheduleSyncLock();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSyncScoreLock, { once: true });
} else {
  initSyncScoreLock();
}
