const RAW_HISTORY_URL =
  'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main/data/score_history.json';
const LOCAL_HISTORY_URL = './data/score_history.json';
const LOCAL_UPLOADS_KEY = 'jasmine_local_uploads_v5';
const TARGET_VERSION = 'v12.24';

const EXTRA_CHANGELOG_ENTRIES = [
  {
    ver: 'v12.24',
    date: '2026/12/16',
    title: '修正上傳隨身單誤把同科每日課表任務標成已完成的跨裝置落差',
    items: [
      '<strong>隔離隨身單與課表任務比對</strong>：修正 <code>taskEffectiveStatus()</code> 模糊比對 <code>unitCode</code>（如 <code>4-2</code>、<code>5-3</code>）的漏洞，上傳 <code>PK-</code> 課堂隨身單不再誤把同科的課表講義作業（如 <code>T11</code>、<code>T11B</code>）標成已完成，確保 iPad 與電腦顯示 100% 一致。'
    ]
  },
  {
    ver: 'v12.23',
    date: '2026/12/15',
    title: '全站總體檢：修復國文週考扣分被舊均分抵銷、補齊 12/15–12/21 課表、統一模組版本',
    items: [
      '<strong>修正週考扣分引擎漏洞</strong>：當該科有最新週考分數且低於二段時（如 12/14 國文 77.5 分），不再誤套舊二段週考均分加分，並於「七科水位」明確顯示紅字扣分原因。',
      '<strong>補齊 12/15–12/21 每日進度課表</strong>：完整對齊 12/16 英語、12/17 數學、12/18 理化、12/22 歷史週考與聯絡簿，並全面更新各科最新進度摘要。',
      '<strong>統一全站模組版本與消除重複按鈕</strong>：所有頁面統一為 <code>v12.23</code> 避免快取混載舊邏輯，並修正頂部「功課批改」按鈕非同步重複插入問題。'
    ]
  },
  {
    ver: 'v12.22',
    date: '2026/12/13',
    title: '修正每日課表舊任務重複卡住今日進度，同步 12/07–12/12 已完成項目',
    items: [
      '<strong>每日課表依原定日期固定顯示</strong>：修改排程邏輯，舊日期的未驗收項目不再強制覆蓋或擠掉「今天要寫的進度」，徹底解決不同天看到相同舊任務（如理化 5-2 比熱 T-t 圖）重複出現的問題。',
      '<strong>新增近期未補傳收合抽屜</strong>：近 5 天尚未補傳的項目改收合於今日課表下方獨立區塊，不干擾今日新進度且隨時可補傳。',
      '<strong>同步補齊 12/07–12/12 已驗收狀態</strong>：將已上傳通過及已考完週考的 7 項任務（T03B、T04、T04B、T05、T06、T07、T08）更新為已完成。'
    ]
  },
  {
    ver: 'v12.21',
    date: '2026/12/12',
    title: '修正改版說明彈窗排序，確保最新版本永遠置頂',
    items: [
      '<strong>強制依版本號由新到舊排序</strong>：監聽整份頁面彈窗掛載，並自動依版本號（<code>v12.21</code> ➔ <code>v12.15</code> ➔ …）重新排序，徹底解決舊腳本後插導致 <code>v12.15</code> 蓋到最上面的問題。'
    ]
  },
  {
    ver: 'v12.20',
    date: '2026/12/12',
    title: '頁首版本按鈕與站內改版說明完整同步（v12.16–v12.20）',
    items: [
      '<strong>修正頁首版本按鈕停在 v12.15</strong>：解除與舊版腳本的文字覆寫衝突，讓頁首按鈕正確顯示最新版本號。',
      '<strong>補齊站內完整改版紀錄</strong>：於改版說明彈窗完整列出 <code>v12.16</code> 起每一次修正項目，不再漏版。'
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
    for (const base of [LOCAL_HISTORY_URL, RAW_HISTORY_URL]) {
      try {
        const res = await fetch(`${base}?${bust}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.entries) && json.entries.length) {
            authoritativeHistory = json;
            return json;
          }
        }
      } catch (_) {}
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

function parseChangelogVersionScore(el) {
  const txt = el.querySelector('.changelog-ver')?.textContent || el.textContent || '';
  const m = txt.match(/v(\d+)\.(\d+)/i);
  if (!m) return -1;
  return Number(m[1]) * 1000 + Number(m[2]);
}

function syncVersionAndChangelog() {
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
      liveBtn.addEventListener('click', () => {
        origBtn.click();
        setTimeout(() => syncVersionAndChangelog(), 60);
      });
      origBtn.parentNode?.insertBefore(liveBtn, origBtn.nextSibling);
    }
    const targetLabel = `${TARGET_VERSION} 改版說明`;
    if (liveBtn.textContent.trim() !== targetLabel) {
      liveBtn.textContent = targetLabel;
    }
  }

  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list) return;

  // Insert v12.16 -> v12.21 if missing
  for (let i = EXTRA_CHANGELOG_ENTRIES.length - 1; i >= 0; i--) {
    const item = EXTRA_CHANGELOG_ENTRIES[i];
    const flag = `sslAdded_${item.ver.replace(/\./g, '_')}`;
    if (list.dataset[flag] === '1') continue;
    list.dataset[flag] = '1';

    const entry = document.createElement('div');
    entry.className = 'changelog-entry';
    entry.dataset.sslVer = item.ver;
    entry.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">${item.ver}</span> ${item.date} — ${item.title}</div>
      <ul>${item.items.map(t => `<li>${t}</li>`).join('')}</ul>
    `;
    list.insertBefore(entry, list.firstChild);
  }

  // Strictly enforce descending version order (v12.21 -> v12.20 -> ... -> v12.15 -> ...)
  const children = Array.from(list.children).filter(el => el.classList.contains('changelog-entry'));
  const sorted = [...children].sort((a, b) => parseChangelogVersionScore(b) - parseChangelogVersionScore(a));
  let needsReorder = false;
  for (let i = 0; i < children.length; i++) {
    if (children[i] !== sorted[i]) {
      needsReorder = true;
      break;
    }
  }
  if (needsReorder) {
    sorted.forEach(node => list.appendChild(node));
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
  const root = document.body || document.getElementById('app');
  if (root) {
    const observer = new MutationObserver(() => scheduleSyncLock());
    observer.observe(root, { childList: true, subtree: true });
  }
  scheduleSyncLock();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSyncScoreLock, { once: true });
} else {
  initSyncScoreLock();
}
