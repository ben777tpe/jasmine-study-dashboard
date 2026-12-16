import {
  ICONS,
  LOCAL_UPLOADS_KEY,
  escapeHtml,
  getTodayStr,
  getGhConfig,
  getLocalUploads,
  computeRollingTasks,
  taskEffectiveStatus,
  getPocketEvaluation,
  renderDualReviewHtml,
  computeExamReadiness,
  daysBetween,
  showToast
} from './utils.js?v=12.24';
import { renderScheduleModule } from './modules/schedule.js?v=12.24';
import { renderQuizPrepModule } from './modules/quiz-prep.js?v=12.24';
import { renderWeaknessesModule } from './modules/weaknesses.js?v=12.24';
import { renderSubjectsModule } from './modules/subjects.js?v=12.24';
import {
  renderUploadModal,
  renderSettingsModal,
  buildUploadDropdownCatalog,
  submitUploadForm,
  testOrSaveSettings
} from './modules/upload.js?v=12.24';

const VALID_MODULES = ['schedule', 'quiz', 'weaknesses', 'subjects'];
const PUBLIC_REPO_API = 'https://api.github.com/repos/ben777tpe/jasmine-study-dashboard';
const PUBLIC_RAW_BASE = 'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main';

let data = null;
let lastSyncSignature = '';

const state = {
  activeModule: 'schedule',
  selectedTrackDate: null,
  selectedQuizId: null,
  prevReviewOpen: false,
  showAllQuizzes: false,
  weaknessFilter: 'all',
  weaknessCategory: 'all',
  selectedSubjectId: 'science',
  historyTab: 'units',
  uploadModalOpen: false,
  settingsModalOpen: false,
  changelogModalOpen: false,
  pocketReviewSheetId: null,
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
  } else if (hash === 'strategy') {
    state.activeModule = 'subjects';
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
 * 直接向 GitHub API 讀取今日最新上傳清單（支援公開庫與已設定 token 的私人提交庫），
 * 繞過 GitHub Pages 45～60 秒靜態部署延遲，讓手機上傳後即時呈現「⏳ AI 批改中」並在 Agent 回寫後自動打勾！
 */
async function fetchRepoDaySubmissions(apiBase, todayStr, token = '') {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${apiBase}/contents/submissions/${todayStr}?t=${Date.now()}`, {
      headers,
      cache: 'no-store'
    });
    if (!res.ok) return [];
    const files = await res.json();
    if (!Array.isArray(files)) return [];

    const jsonFiles = files.filter(f => f.name && f.name.endsWith('.json') && (f.download_url || f.url));
    if (!jsonFiles.length) return [];

    const fetched = await Promise.all(
      jsonFiles.map(async jf => {
        try {
          if (token && jf.url) {
            const r = await fetch(jf.url, { headers, cache: 'no-store' });
            if (!r.ok) return null;
            const payload = await r.json();
            if (payload && payload.content) {
              const raw = atob(String(payload.content).replace(/\n/g, ''));
              const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
              return JSON.parse(new TextDecoder().decode(bytes));
            }
          }
          if (jf.download_url) {
            const r = await fetch(`${jf.download_url}?t=${Date.now()}`, { cache: 'no-store' });
            return r.ok ? await r.json() : null;
          }
          return null;
        } catch (_) {
          return null;
        }
      })
    );
    return fetched.filter(Boolean);
  } catch (_) {
    return [];
  }
}

async function fetchLiveTodaySubmissions(existingSubs = []) {
  const todayStr = getTodayStr();
  try {
    const cfg = getGhConfig();
    const sources = [fetchRepoDaySubmissions(PUBLIC_REPO_API, todayStr, '')];
    if (cfg && cfg.token && cfg.owner && cfg.repo) {
      const cfgApi = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}`;
      if (cfgApi !== PUBLIC_REPO_API) {
        sources.push(fetchRepoDaySubmissions(cfgApi, todayStr, cfg.token));
      }
    }
    const lists = await Promise.all(sources);
    const fetched = lists.flat();

    const byId = new Map();
    for (const item of existingSubs) {
      if (item && item.id) byId.set(item.id, item);
    }
    for (const item of fetched) {
      if (item && item.id) {
        const prev = byId.get(item.id);
        const prevReviewed = Boolean(prev && prev.teacherReviewed === true);
        const itemReviewed = Boolean(item.teacherReviewed === true);
        const prevGraded = String(prev?.gradedAt || '');
        const itemGraded = String(item.gradedAt || '');
        if (prevReviewed && !itemReviewed) {
          byId.set(item.id, prev);
        } else if (prevReviewed && itemReviewed && prevGraded > itemGraded) {
          byId.set(item.id, prev);
        } else if (prev && (prev.feedback || prev.conceptCorrection) && !item.feedback && !item.conceptCorrection) {
          byId.set(item.id, prev);
        } else {
          byId.set(item.id, item);
        }
      }
    }
    return [...byId.values()].sort((a, b) =>
      String(b.gradedAt || b.uploadedAt || '').localeCompare(String(a.gradedAt || a.uploadedAt || ''))
    );
  } catch (_) {
    return existingSubs;
  }
}

async function fetchModuleSet(baseUrl, bust) {
  const [metaRes, schedRes, stratRes, weakRes, subjRes, pocketRes, ttRes] = await Promise.all([
    fetch(`${baseUrl}/data/meta.json?t=${bust}`, { cache: 'no-store' }),
    fetch(`${baseUrl}/data/schedule.json?t=${bust}`, { cache: 'no-store' }),
    fetch(`${baseUrl}/data/strategy.json?t=${bust}`, { cache: 'no-store' }),
    fetch(`${baseUrl}/data/weaknesses.json?t=${bust}`, { cache: 'no-store' }),
    fetch(`${baseUrl}/data/subjects.json?t=${bust}`, { cache: 'no-store' }),
    fetch(`${baseUrl}/data/pocket_quizzes/index.json?t=${bust}`, { cache: 'no-store' }).catch(() => null),
    fetch(`${baseUrl}/data/timetable.json?t=${bust}`, { cache: 'no-store' }).catch(() => null)
  ]);
  if (!(metaRes.ok && schedRes.ok && stratRes.ok && weakRes.ok && subjRes.ok)) return null;
  const [meta, sched, strategy, weakData, subjBundle, pocketQuizzes, timetable] = await Promise.all([
    metaRes.json(),
    schedRes.json(),
    stratRes.json(),
    weakRes.json(),
    subjRes.json(),
    pocketRes && pocketRes.ok ? pocketRes.json().catch(() => null) : Promise.resolve(null),
    ttRes && ttRes.ok ? ttRes.json().catch(() => null) : Promise.resolve(null)
  ]);
  const weakPayload = Array.isArray(weakData)
    ? { weeklyReport: null, rootPatterns: [], weaknesses: weakData }
    : {
        weeklyReport: weakData.weeklyReport || null,
        rootPatterns: weakData.rootPatterns || [],
        weaknesses: weakData.weaknesses || []
      };
  return {
    meta,
    weeklyQuizzes: sched.weeklyQuizzes || [],
    dailyTasks: sched.dailyTasks || [],
    dailyLogs: sched.dailyLogs || [],
    strategy,
    weeklyReport: weakPayload.weeklyReport,
    rootPatterns: weakPayload.rootPatterns,
    weaknesses: weakPayload.weaknesses,
    subjects: subjBundle.subjects || [],
    units: subjBundle.units || [],
    practiceExams: subjBundle.practiceExams || [],
    submissions: subjBundle.submissions || [],
    pocketQuizzes,
    timetable
  };
}

async function loadAllModules(includeLiveApi = true, preferRaw = false) {
  const bust = Date.now();
  let bundle = null;

  if (preferRaw) {
    try {
      bundle = await fetchModuleSet(PUBLIC_RAW_BASE, bust);
    } catch (_) {}
  }

  if (!bundle) {
    try {
      bundle = await fetchModuleSet('.', bust);
    } catch (_) {}
  }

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
  const metaSig = `${d.meta?.updatedAt || ''}:${(d.units || []).length}:${(d.weaknesses || []).length}:${(d.weeklyQuizzes || []).length}`;
  const taskSig = (d.dailyTasks || []).map(t => `${t.id}:${t.title}:${t.status}:${t.feedback || ''}:${t.conceptCorrection || ''}`).join('|');
  const subSig = (d.submissions || []).map(s => `${s.id}:${s.status}:${s.teacherReviewed ? 1 : 0}:${s.gradedAt || ''}:${s.feedback || ''}:${s.conceptCorrection || ''}`).join('|');
  const pocketSig = (d.pocketQuizzes?.sheets || [])
    .map(s => `${s.id}:${s.status || ''}:${s.gradedAt || ''}:${s.scoreText || ''}:${s.feedback || ''}:${s.conceptCorrection || ''}`)
    .join('|');
  return `${metaSig}##${taskSig}##${subSig}##${pocketSig}`;
}

async function syncCloudNow(manual = false) {
  // Don't disrupt open modals while user is typing/selecting files
  if (!manual && (state.uploadModalOpen || state.settingsModalOpen || state.isUploading)) return;
  try {
    const fresh = await loadAllModules(true, manual);
    const newSig = computeSignature(fresh);
    const changed = newSig !== lastSyncSignature;
    data = fresh;
    lastSyncSignature = newSig;

    // Clean up local uploads that are already persisted in remote submissions (with same or newer review state)
    const remoteById = new Map((fresh.submissions || []).map(s => [s.id, s]));
    if (remoteById.size) {
      const remainingLocal = getLocalUploads().filter(u => !remoteById.has(u.id));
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
  // Poll a few times over the next minute to pick up AI feedback once grading Agent finishes
  let count = 0;
  clearInterval(window.__liveSyncTimerFast);
  window.__liveSyncTimerFast = setInterval(async () => {
    count += 1;
    await syncCloudNow(false);
    if (count >= 10) clearInterval(window.__liveSyncTimerFast);
  }, 8000);
}

function openUploadModal(subjectId = 'science', type = 'homework', target = '') {
  const { todayItems, upcomingItems, examItems, pocketItems = [] } = buildUploadDropdownCatalog(data);
  const allCatalog = [...todayItems, ...pocketItems, ...upcomingItems, ...examItems];

  let quickKey = '__custom__';
  if (target) {
    const idPrefix = target.split(/\s+/)[0];
    const found = allCatalog.find(
      it =>
        it.key === `task:${idPrefix}` ||
        it.key === `pocket:${idPrefix}` ||
        it.key === `exam:${idPrefix}` ||
        it.target === target
    );
    if (found) quickKey = found.key;
  } else {
    const firstPendingToday = todayItems.find(it => !it.label.startsWith('✓ '));
    quickKey = firstPendingToday ? firstPendingToday.key : '__custom__';
  }

  state.uploadPreset = { quickKey, subjectId, type, target, note: '' };
  state.selectedFiles = [];
  state.uploadErrorMsg = '';
  state.pocketReviewSheetId = null;
  state.uploadModalOpen = true;
  render();
}

function renderPocketReviewModal() {
  if (!state.pocketReviewSheetId || !data) return '';
  const sheet = (data.pocketQuizzes?.sheets || []).find(s => s.id === state.pocketReviewSheetId);
  if (!sheet) return '';
  const ev = getPocketEvaluation(sheet, getLocalUploads(), data.submissions || []);
  const cleanTitle = sheet.title.replace(/^週[一二三四五]第\d+節・/, '');
  const isVerified = ev.state === 'verified';
  const isRetry = ev.state === 'retry';
  const badgeHtml = isVerified
    ? `<span class="pocket-badge-verified">✓ 批改通過${ev.scoreText ? ` · ${escapeHtml(ev.scoreText)}` : ''}</span>`
    : isRetry
      ? `<span class="pocket-badge-retry">需重算${ev.scoreText ? ` · ${escapeHtml(ev.scoreText)}` : ''}</span>`
      : `<span class="pocket-badge-grading">⏳ AI 批改中</span>`;

  return `
    <div class="modal-backdrop" id="pocketReviewBackdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="隨身單批改詳情" style="max-width:640px;">
        <div class="modal-head">
          <div class="modal-title">${escapeHtml(sheet.subject)}｜${escapeHtml(sheet.id)} 批改詳情</div>
          <button type="button" class="btn btn-subtle btn-sm" id="btnClosePocketReview">關閉</button>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div style="font-size:16px;font-weight:800;color:#181E1A;">${escapeHtml(cleanTitle)}</div>
          ${badgeHtml}
        </div>
        ${
          ev.wrongQuestions.length
            ? `<div style="margin-bottom:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-size:13px;font-weight:700;color:#B8432E;">待訂正題號：</span>
                ${ev.wrongQuestions.map(q => `<span class="pocket-q-chip mono">${escapeHtml(q)}</span>`).join('')}
              </div>`
            : ''
        }
        ${renderDualReviewHtml(ev.feedback, ev.conceptCorrection)}
        <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
          ${
            isRetry
              ? `<button type="button" class="btn btn-sm btn-retry-upload" id="btnModalRetryUpload"
                  data-upload-preset="${escapeHtml(sheet.subjectId)}|exam|${escapeHtml(sheet.id)} ${escapeHtml(sheet.title)}">
                  ${ICONS.camera} 上傳重算
                </button>`
              : ''
          }
          <button type="button" class="btn btn-subtle btn-sm" id="btnClosePocketReviewFoot">關閉</button>
        </div>
      </div>
    </div>
  `;
}

function renderChangelogModal() {
  if (!state.changelogModalOpen) return '';
  return `
    <div class="modal-backdrop" id="changelogBackdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="改版說明文件" style="max-width:640px;">
        <div class="modal-head">
          <div class="modal-title">改版說明文件（Changelog）</div>
          <button type="button" class="btn btn-subtle btn-sm" id="btnCloseChangelog">關閉</button>
        </div>
        <div class="changelog-list">
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v12.4</span> 2026/12/08 — 課堂隨身挑戰單四態視覺（綠色圓形打勾 ✓）與 Agent 批改回寫全鏈路打通</div>
            <ul>
              <li><strong>綠色圓形打勾 ＆ 四態狀態卡</strong>：隨身挑戰單改為與每日課表一致的左側圓形狀態（<code>verified</code> 亮起綠色圓形白色 <code>✓</code>＋批改摘要與「查看批改 ›」、<code>retry</code> 顯示紅框＋珊瑚便利貼與錯題題號標籤＋紅色「上傳重算」、<code>grading</code> 顯示黃色虛線框＋「⏳ AI 批改中」與「檢查結果」、<code>pending</code> 為空心圓），標題列同步顯示進度圓點與「今日 X / N 完成」。</li>
              <li><strong>修正「上傳即顯示 OK」誤判</strong>：<code>upload.js</code> 上傳改寫入 <code>status: "uploaded"</code>、<code>teacherReviewed: false</code> 與 <code>pocketId</code>；<code>utils.js</code> 新增 <code>getPocketEvaluation()</code> 並修正 <code>statusBadgeHtml()</code>／<code>taskEffectiveStatus()</code>，嚴格要求 <code>teacherReviewed === true</code> 且 <code>status === "verified"</code> 才計入完成並亮起綠勾。</li>
              <li><strong>Agent 收件批改 ➔ 回寫網頁鏈路打通</strong>：同步升級 <code>scripts/list_unreviewed_submissions.py</code>（自動帶出 <code>PK-*</code> 標準答案與 <code>mustCircle</code>）、<code>scripts/grade_submission.py</code>（注入隨身單標準答案並回寫 <code>data/pocket_quizzes/index.json</code>）與 <code>scripts/sync_from_obsidian.py</code>（同步 <code>submissions/</code> 最新批改狀態、評語、分數與錯題回寫至 <code>data/pocket_quizzes/index.json</code>）。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v12.3</span> 2026/12/08 — 內生 SVG 全分頁內嵌、自動過濾已結案弱點、每日換色手帳列印單與頂部隨身單入口</div>
            <ul>
              <li><strong>圖解卡自動汰舊換新</strong>：<code>print-weakness.html</code> 與四大分頁（每日課表摺疊抽屜、週考備戰、弱點與補強、七科水位）預設僅顯示 <code>status !== 'resolved'</code> 進行中弱點圖解，並支援 Obsidian <code>圖解SVG/</code> 自動同步。</li>
              <li><strong>每日換色手帳 A4 列印單</strong>：<code>print-today.html</code> 與每日 07:00 PDF 套用週一～週日 7 色柔和主題（專為彩色連供印表機最佳化），頂部新增「課堂隨身單」快速入口。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v12.2</span> 2026/12/08 — 整合「課堂隨身挑戰單」與 8 張全科弱點 SVG 圖解</div>
            <ul>
              <li><strong>課堂隨身挑戰單整合</strong>：「每日課表」自動讀取 <code>data/pocket_quizzes/</code> 與學校課表節次，當天有隨身挑戰單時直接顯示分科卡片，支援單張／全套 A4 黑白網點列印與詳解版切換。</li>
              <li><strong>上傳彈窗連動</strong>：上傳作答選單新增「課堂隨身挑戰單」清單，寫完拍照即可直接對號歸檔與批改。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v12.1</span> 2026/12/08 — 動態全寬大螢幕適配、移除貼紙與綠色按鈕、全寬大字日曆與圓環週考備戰</div>
            <ul>
              <li><strong>寬螢幕動態滿版</strong>：解除固定 1220px 寬度上限，大螢幕動態延伸至 <code>min(96vw, 1840px)</code>，iPad 與桌機皆充分利用畫面寬度。</li>
              <li><strong>乾淨手帳細節修正</strong>：頁首資訊盒與主卡片左緣切齊、四個分頁標籤改為四邊封閉黑框、移除綠色按鈕底色與所有紙膠帶／傾斜貼紙效果，並讓 10 日手帳日曆獨享 100% 寬度大幅放大字體。</li>
              <li><strong>週考備戰全面改版</strong>：上方改為帶圓形百分比進度環的精簡切換列，下方 100% 全寬只顯示選中單場週考的準備重點與雙欄抓題。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v12.0</span> 2026/12/07 — 日式手繪高校手帳風（Techo Study）＋ 純黑白網點 A4 列印單</div>
            <ul>
              <li><strong>日本高校手帳視覺升級</strong>：套用 5mm 方眼格紙底紋、抹茶綠 Mildliner 螢光筆標題、粉彩紙質分頁索引標籤、紙膠帶點綴、紅墨「済」完成印章與珊瑚粉便利貼警訊，並整合 10 日橫向長條日曆與 70–100 目標水位尺。</li>
              <li><strong>純黑白網點 A4 每日任務單</strong>：<code>print-today.html</code> 與每日 07:00 自動產生的 PDF 全面改為專為黑白雷射列印設計的日式點陣／斜線網點手帳版，零色彩依賴、對比更銳利。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v11.3</span> 2026/12/06 — 弱點觀念圖解卡（5 張向量 SVG）、地端自動批改與手機選圖修正</div>
            <ul>
              <li><strong>模組化向量圖解</strong>：於理化（溫標雙線段比例、比熱斜率與熱散失）、地理（冬季日本海迎風坡與氣候判讀）、公民（地方政府 6 都 3 市層級）與歷史（晚清戰爭條約改革時間軸）加入 5 張高解析 SVG 圖解，網頁與 A4 列印單同步顯示，並移除列印單多餘空白筆記格。</li>
              <li><strong>地端雙庫自動批改與手機上傳修正</strong>：修正 iOS Safari 從「今天要寫」上傳選圖問題，並整合公開與私人儲存庫實現本機定時自動批改與 Obsidian 即時同步。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v11.1</span> 2026/12/06 — 七科水位加入雙向扣分機制、警戒底色與自動置頂提醒</div>
            <ul>
              <li><strong>真實扣分規則</strong>：週考逼近（10 天內）尚無上傳作答、任務逾期未交、前次作答留有待補觀念，或最新週考成績下滑時，會即時扣減該科推估水位並標示扣分原因。</li>
              <li><strong>負向自動置頂＋底色提醒</strong>：淨變化轉負的科目自動套用暖紅警戒底色並拉到七科最前排，一目了然最急需補救的科目。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v11.0</span> 2026/12/06 — 精簡為四頁大字版、視覺化七科水位與每日自動 PDF</div>
            <ul>
              <li><strong>標題更直白</strong>：改為「Jasmine 八上期末考計畫」，目標對齊「班排前 5（加權約 90 分｜各科踩穩頂標）」。</li>
              <li><strong>砍掉靜態「提分策略」、獨立「週考備戰」</strong>：讓「每日課表」與「週考備戰」各自擁有完整寬螢幕與統一大字，全面取消多餘小標。</li>
              <li><strong>每日課表日曆化</strong>：點選上方任一日期直接切換當日進度，移除底部重複的 13 項預排表格；練習卷直接掛在當天任務卡。</li>
              <li><strong>弱點與補強（單次上傳＋可列印整理）</strong>：放大「本週上傳作業弱點彙整」字級，新增可列印弱點觀念整理單（<code>print-weakness.html</code>），建立「改完再上傳一次」原則。</li>
              <li><strong>七科水位視覺化</strong>：新增總體與各科「二段 ➔ 目前推估 ➔ 目標」視覺化分數刻度條。</li>
              <li><strong>每日單頁 PDF 升級</strong>：放大「不會／卡住題號記錄格」，並支援本機每日自動產生單頁 A4 PDF 存至聯絡簿資料夾。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v10.2</span> 2026/12/06 — 整合英文、數學與社會三科實拍講義盤點與診斷</div>
            <ul>
              <li><strong>社會（歷・地・公）</strong>：盤點三科講義共 390 題空白頁，拆為 6 個進度單元（含無週考盲區三科 U6）；升級 <code>12/22 歷史</code>、<code>12/29 地理</code>、<code>1/5 公民</code> 週考頁碼與抓題（註：僅缺公民 U6 <code>p.106–109</code> 兩張待補拍）。</li>
              <li><strong>數學（家教 KB 雙軌）</strong>：週二 <code>T04B</code> 直接鎖定家教 <code>KB1141 第 11 回</code> 提前抓出的 7 處盲點；拆細為 4 個單元與兩張習慣弱點卡（<code>W07</code>、<code>W07B</code>）。</li>
              <li><strong>英文（9 份卷＋L5–L6）</strong>：今日新增 <code>T02C</code>（訂正英講 L5 6 處筆誤＋補寫 <code>p.163, 166–169</code>）與 12/07～12/13 排程；拆出 <code>W06/W06B/W06C</code> 與 3 個單元。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v10.0</span> 2026/12/06 — 保留四頁骨架，融入學生兩層次與週考抓題</div>
            <ul>
              <li><strong>保留四頁主分頁</strong>：「今日課表」、「提分策略」、「弱點與改法」、「七科進度」與電腦寬螢幕雙欄佈局。</li>
              <li><strong>今日課表右側升級「週考備戰 ＆ 考前抓題」</strong>：點任一場週考即看範圍、八上高頻抓題與陷阱、已做哪些、還缺什麼、之前習題沒準備好的地方。</li>
              <li><strong>提分策略補上三張學生總進度卡</strong>：「目前進度走到哪」、「離段考目標還差多少」、「我最近的進步程度」。</li>
              <li><strong>弱點與改法升級「跨段考根本改善」</strong>：從一段、二段與日常作業抓出根本解題習慣與大單元觀念，並追蹤最近改善進度。</li>
              <li><strong>新增改版說明</strong>：建立 <code>CHANGELOG.md</code> 並可在頂部隨時點開查看。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v9.0–9.1</span> 2026/12/06 — 學生兩層次探索與防誤判修正</div>
            <ul>
              <li>驗證「三張段考總進度卡」與「週考備戰四面向」設計（已整合回 v10.0）。</li>
              <li>修正過去上傳紀錄誤把未來預排任務標為已完成的判斷邏輯，並修正手機頂部按鈕換行。</li>
            </ul>
          </div>
          <div class="changelog-entry">
            <div class="changelog-ver"><span class="code-badge mono">v8.1–8.3</span> 2026/12/06 — 抽屜收合、寬螢幕自適應與精簡標籤</div>
            <ul>
              <li>前次講評與每週分析改為預設收合抽屜，展開採左右雙框並排（手機上下拉齊）與柔和配色。</li>
              <li>放寬電腦版容器寬度至 <code>1760px</code>，修正今日進度左側雙重色條重疊並移除多餘的 <code>✓ OK</code>／<code>待驗收</code> 標籤。</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `;
}

function render() {
  document.body.classList.toggle(
    'modal-open',
    state.uploadModalOpen || state.settingsModalOpen || state.changelogModalOpen || Boolean(state.pocketReviewSheetId)
  );

  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const remoteSubs = data.submissions || [];
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);
  const todayList = rolling.filter(t => t.effectiveDate === todayStr);
  const doneToday = todayList.filter(
    t => taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified'
  ).length;
  const activeWeakCount = (data.weaknesses || []).filter(w => w.status !== 'resolved').length;
  const examStats = computeExamReadiness(data, rolling, localUploads);
  const nearQuizzesCount = (data.weeklyQuizzes || []).filter(
    q => q.date >= todayStr && daysBetween(todayStr, q.date) <= 13
  ).length;

  const diffDays = Math.max(0, Math.ceil((new Date(data.meta.examDate) - new Date()) / 86400000));
  const updatedShort = String(data.meta.updatedAt || data.meta.lastUpdated || '').slice(5, 16).replace('-', '/');

  let moduleViewHtml = '';
  if (state.activeModule === 'schedule') {
    moduleViewHtml = renderScheduleModule(data, state);
  } else if (state.activeModule === 'quiz') {
    moduleViewHtml = renderQuizPrepModule(data, state);
  } else if (state.activeModule === 'weaknesses') {
    moduleViewHtml = renderWeaknessesModule(data, state);
  } else {
    moduleViewHtml = renderSubjectsModule(data, state);
  }

  document.getElementById('app').innerHTML = `
    <div class="page-shell">
      <header class="site-header techo-header">
        <div class="techo-header-left">
          <h1 class="brand-title techo-hl-title">${escapeHtml(data.meta.studentName || 'Jasmine')} 八上期末考手帳</h1>
          <div class="brand-meta techo-meta-pill">
            <span class="countdown-text mono">距離期末考 ${diffDays} 天</span>
            <span class="meta-dot">·</span>
            <span>目標：班排前 5（加權約 90 分）</span>
            ${updatedShort ? `<span class="meta-dot">·</span><span class="mono">${escapeHtml(updatedShort)} 更新</span>` : ''}
            <span class="meta-dot">·</span>
            <button type="button" class="changelog-link mono" id="btnOpenChangelog">v12.4 改版說明</button>
          </div>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-subtle" id="btnTopSync" title="立即同步手機上傳進度">
            ${ICONS.refresh} 同步
          </button>
          <a class="btn btn-subtle" href="./print-today.html">
            ${ICONS.printer} 列印今日單
          </a>
          <a class="btn btn-subtle" href="./print-pocket.html">
            ${ICONS.printer} 課堂隨身單
          </a>
          <button type="button" class="btn btn-subtle btn-upload-key" id="btnTopUpload">
            ${ICONS.camera} 上傳考卷／作業
          </button>
          <button type="button" class="btn btn-subtle" id="btnTopSettings" title="上傳設定">
            ${ICONS.settings} 設定
          </button>
        </div>
      </header>

      <nav class="module-nav techo-tabs" role="tablist" aria-label="學習頁四大分頁">
        <button type="button" role="tab" aria-selected="${state.activeModule === 'schedule'}"
          class="module-tab techo-tab-schedule ${state.activeModule === 'schedule' ? 'active' : ''}" data-go-module="schedule">
          <span>每日課表</span>
          <span class="tab-count mono">${doneToday}/${todayList.length}</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'quiz'}"
          class="module-tab techo-tab-quiz ${state.activeModule === 'quiz' ? 'active' : ''}" data-go-module="quiz">
          <span>週考備戰</span>
          <span class="tab-count mono">${nearQuizzesCount} 場</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'weaknesses'}"
          class="module-tab techo-tab-weak ${state.activeModule === 'weaknesses' ? 'active' : ''}" data-go-module="weaknesses">
          <span>弱點與補強</span>
          <span class="tab-count mono">${activeWeakCount}</span>
        </button>
        <button type="button" role="tab" aria-selected="${state.activeModule === 'subjects'}"
          class="module-tab techo-tab-subjects ${state.activeModule === 'subjects' ? 'active' : ''}" data-go-module="subjects">
          <span>七科水位</span>
          <span class="tab-count mono">${Number(data.meta.baselineAvg || 82.4).toFixed(1)} → ${Number(data.meta.top3TargetAvg || 90).toFixed(1)}</span>
        </button>
      </nav>

      <main>${moduleViewHtml}</main>
    </div>

    ${renderUploadModal(data, state)}
    ${renderSettingsModal(state)}
    ${renderChangelogModal()}
    ${renderPocketReviewModal()}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btnTopSync')?.addEventListener('click', () => syncCloudNow(true));

  document.querySelectorAll('[data-check-grading]').forEach(btn => {
    btn.addEventListener('click', () => syncCloudNow(true));
  });

  document.querySelectorAll('[data-view-pocket-review]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.pocketReviewSheetId = btn.dataset.viewPocketReview;
      render();
    });
  });

  if (state.pocketReviewSheetId) {
    const closeReview = () => {
      state.pocketReviewSheetId = null;
      render();
    };
    document.getElementById('btnClosePocketReview')?.addEventListener('click', closeReview);
    document.getElementById('btnClosePocketReviewFoot')?.addEventListener('click', closeReview);
    document.getElementById('pocketReviewBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'pocketReviewBackdrop') closeReview();
    });
  }

  document.getElementById('btnOpenChangelog')?.addEventListener('click', () => {
    state.changelogModalOpen = true;
    render();
  });

  if (state.changelogModalOpen) {
    const closeLog = () => {
      state.changelogModalOpen = false;
      render();
    };
    document.getElementById('btnCloseChangelog')?.addEventListener('click', closeLog);
    document.getElementById('changelogBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'changelogBackdrop') closeLog();
    });
  }

  document.getElementById('btnTopUpload')?.addEventListener('click', () => {
    const defaultSubj = state.activeModule === 'subjects' ? state.selectedSubjectId : 'science';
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

  document.getElementById('btnTogglePrevReview')?.addEventListener('click', () => {
    state.prevReviewOpen = !state.prevReviewOpen;
    render();
  });

  document.getElementById('btnToggleWeeklyReport')?.addEventListener('click', () => {
    state.weeklyReportOpen = !state.weeklyReportOpen;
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

  document.querySelectorAll('[data-weak-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.weaknessCategory = btn.dataset.weakCat;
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
      const [subjectId, type, ...rest] = btn.dataset.uploadPreset.split('|');
      openUploadModal(subjectId, type, rest.join('|').trim());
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
    if (state.pocketReviewSheetId) {
      state.pocketReviewSheetId = null;
      render();
    } else if (state.changelogModalOpen) {
      state.changelogModalOpen = false;
      render();
    } else if (state.uploadModalOpen) {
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
