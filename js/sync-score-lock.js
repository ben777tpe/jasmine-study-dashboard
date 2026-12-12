const RAW_HISTORY_URL =
  'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main/data/score_history.json';
const LOCAL_HISTORY_URL = './data/score_history.json';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const TARGET_VERSION = 'v12.17';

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

  // Update "（還差 +X.X）" gap text in target cell
  card.querySelectorAll('.meter-hero-cell .meter-hero-val span').forEach(span => {
    if (/還差\s*\+?\d+(?:\.\d+)?/.test(span.textContent || '')) {
      const nextText = `（還差 +${info.gapToTop3.toFixed(1)}）`;
      if (span.textContent !== nextText) {
        span.textContent = nextText;
      }
    }
  });

  // Update delta badge in trend toggle header if rendered
  const deltaBadge = card.querySelector('.trend-delta-badge');
  if (deltaBadge) {
    const sign = info.delta > 0 ? '+' : '';
    const nextBadge = `${info.delta >= 0 ? '▲' : '▼'} ${sign}${info.delta.toFixed(1)}`;
    if (deltaBadge.textContent.trim() !== nextBadge) {
      deltaBadge.textContent = nextBadge;
      deltaBadge.classList.toggle('is-up', info.delta >= 0);
      deltaBadge.classList.toggle('is-down', info.delta < 0);
    }
  }
}

function syncScheduleScoreStrip(info) {
  const deltaFill = document.querySelector('.techo-ruler-delta-fill');
  if (!deltaFill) return;

  const basePct = clampPct(info.baselineAvg);
  const estPct = clampPct(info.predictedAvg);
  const fillLeft = Math.min(basePct, estPct);
  const fillWidth = Math.max(2, Math.abs(estPct - basePct));
  const isDrop = info.predictedAvg < info.baselineAvg;

  deltaFill.style.left = `${fillLeft}%`;
  deltaFill.style.width = `${fillWidth}%`;
  deltaFill.classList.toggle('is-neg', isDrop);

  const strip =
    deltaFill.closest('.techo-score-strip, .score-alert-strip, .techo-strip, .card, section') ||
    deltaFill.parentElement?.parentElement;
  if (!strip) return;

  const nodes = strip.querySelectorAll('strong, span, div');
  for (const el of nodes) {
    if (el.children.length > 0) continue;
    const raw = el.textContent || '';
    if (/(?:預估|推估|目前均分|目前)\s*\d{2}(?:\.\d)?/.test(raw)) {
      const updated = raw.replace(
        /((?:預估|推估|目前均分|目前)\s*)\d{2}(?:\.\d)?/,
        `$1${info.predictedStr}`
      );
      if (updated !== raw) el.textContent = updated;
    } else if (/還差\s*\+?\d+(?:\.\d+)?/.test(raw)) {
      const updated = raw.replace(/還差\s*\+?\d+(?:\.\d+)?/, `還差 +${info.gapToTop3.toFixed(1)}`);
      if (updated !== raw) el.textContent = updated;
    }
  }
}

// Keep stage representation strictly on the left circle (✓ / ! / ⋯ / ○);
// remove redundant grading icon buttons and yellow dashed status boxes inside cards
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
  if (list && list.dataset.v1217Added !== '1') {
    list.dataset.v1217Added = '1';
    const entry = document.createElement('div');
    entry.className = 'changelog-entry';
    entry.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">${TARGET_VERSION}</span> 2026/12/12 — 簡化隨身單狀態圖示、強制重整同步 ＆ 跨裝置分數鎖定</div>
      <ul>
        <li><strong>單一圓圈代表階段</strong>：移除隨身單卡片內多餘的 <code>⏳ 批改中</code> 按鈕與黃色提示框，統一僅以左側圓圈（<code>✓</code>／<code>!</code>／<code>⋯</code>／<code>○</code>）與上方進度點呈現狀態，讓電腦與 iPad 畫面同樣乾淨一致。</li>
        <li><strong>「同步」按鈕強制重整</strong>：點選上方 <code>同步</code> 後自動清除過期快取與本機暫存上傳紀錄（保留 GitHub 上傳設定），並以防快取參數強制重新載入最新雲端資料，不再吃到舊的瀏覽紀錄。</li>
        <li><strong>跨裝置分數 100% 鎖定</strong>：電腦與 iPad 統一讀取雲端 <code>data/score_history.json</code> 最新推估分數，消除不同裝置因瀏覽器暫存造成的分數落差。</li>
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
    // Clear stale local upload residue (never touch jasmine_gh_upload_config_v5 token!)
    localStorage.removeItem(LOCAL_UPLOADS_KEY);
    sessionStorage.clear();
  } catch (_) {
    // ignore storage errors
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch (_) {
    // ignore cache storage errors
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch (_) {
    // ignore SW errors
  }

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('_refresh', String(Date.now()));
  window.location.replace(nextUrl.toString());
}

// Intercept #btnTopSync in capture phase so it ALWAYS does a clean force-refresh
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

// Prevent iPad / Safari bfcache from restoring stale history pages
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
