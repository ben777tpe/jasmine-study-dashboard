const RAW_HISTORY_URL =
  'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main/data/score_history.json';
const LOCAL_HISTORY_URL = './data/score_history.json';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const TARGET_VERSION = 'v12.20';

const EXTRA_CHANGELOG_ENTRIES = [
  {
    ver: 'v12.20',
    date: '2026/12/12',
    title: '頁首版本按鈕與站內改版說明完整同步（v12.16–v12.20）',
    items: [
      '<strong>修正頁首版本按鈕停在 v12.15</strong>：解除與舊版腳本的文字覆寫衝突，讓頁首按鈕正確顯示 <code>v12.20 改版說明</code>。',
      '<strong>補齊站內完整改版紀錄</strong>：於改版說明彈窗完整列出 <code>v12.16</code>～<code>v12.20</code> 每一次修正項目，不再漏版。'
    ]
  },
  {
    ver: 'v12.19',
    date: '2026/12/12',
    title: '修正每日漲跌走勢圖標記壓字問題',
    items: [
      '<strong>右側參考線標籤移至圖外留白區</strong>：將「目標 90.0／頂標 87.2／二段 82.4」移到折線圖右側獨立留白區，並將左右端點內縮間距，徹底消除 12/05 與 12/12 壓字。',
      '<strong>避開頂標虛線＋白底描邊</strong>：落點緊貼頂標虛線下方的分數自動改標於圓點下方並加白底描邊，虛線不再切過數字。'
    ]
  },
  {
    ver: 'v12.18',
    date: '2026/12/12',
    title: '「每日課表」與「七科水位」整體水位分數 100% 同步',
    items: [
      '<strong>修正每日課表預估分數未同步</strong>：精準鎖定 <code>.techo-score-readout</code> 內的預估分數與刻度條，確保「每日課表」與「七科水位」兩頁顯示完全一致（86.6）。'
    ]
  },
  {
    ver: 'v12.17',
    date: '2026/12/12',
    title: '簡化隨身單狀態圖示（單一圓圈代表階段）與防快取標頭',
    items: [
      '<strong>移除卡片內多餘階段 icon</strong>：拿掉 iPad 卡片裡多餘的 <code>⏳ 批改中</code> 按鈕、黃色虛線提示框與重複檢查 icon，統一僅以左側圓圈（<code>✓</code>／<code>!</code>／<code>⋯</code>／<code>○</code>）與右上進度點代表階段。',
      '<strong>加入頁面防快取標頭</strong>：於 <code>index.html</code> 補上 <code>no-cache</code> 標頭減少瀏覽器咬住舊頁面的機率。'
    ]
  },
  {
    ver: 'v12.16',
    date: '2026/12/12',
    title: '「同步」按鈕強制重整 ＆ 跨裝置分數鎖定',
    items: [
      '<strong>「同步」按鈕強制清快取重整</strong>：點選上方 <code>同步</code> 後自動清除本機過期上傳暫存（保留 GitHub 上傳 Token 設定）、Cache Storage 與歷史快取，並以時間戳強制重載最新頁面。',
      '<strong>跨裝置分數 100% 一致</strong>：電腦與 iPad 統一讀取雲端 <code>data/score_history.json</code> 最新推估分數，消除不同裝置因瀏覽器暫存造成的分數落差。'
    ]
  }
];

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
  // Replace header button visually without triggering graded-paper-viewer.js text mutation loop
  const origBtn = document.getElementById('btnOpenChangelog');
  if (origBtn) {
    origBtn.style.display = 'none';
    let liveBtn = document.getElementById('btnOpenChangelogLive');
    if (!liveBtn) {
      liveBtn = document.createElement('button');
      liveBtn.type = 'button';
      liveBtn.id = 'btnOpenChangelogLive';
      liveBtn.className = origBtn.className || 'btn btn-subtle';
      liveBtn.title = origBtn.title || '查看版本改版說明';
      liveBtn.addEventListener('click', () => origBtn.click());
      origBtn.parentNode?.insertBefore(liveBtn, origBtn.nextSibling);
    }
    const targetLabel = `${TARGET_VERSION} 改版說明`;
    if (liveBtn.textContent.trim() !== targetLabel) {
      liveBtn.textContent = targetLabel;
    }
  }

  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list) return;

  // Insert v12.16 -> v12.20 at the top in order (newest first) without duplicates
  for (let i = EXTRA_CHANGELOG_ENTRIES.length - 1; i >= 0; i--) {
    const item = EXTRA_CHANGELOG_ENTRIES[i];
    const flag = `sslAdded_${item.ver.replace(/\./g, '_')}`;
    if (list.dataset[flag] === '1') continue;
    list.dataset[flag] = '1';

    const entry = document.createElement('div');
    entry.className = 'changelog-entry';
    entry.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">${item.ver}</span> ${item.date} — ${item.title}</div>
      <ul>${item.items.map(t => `<li>${t}</li>`).join('')}</ul>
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
