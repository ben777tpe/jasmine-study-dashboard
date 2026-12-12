import { getGhConfig } from './utils.js?v=12.4';

const RAW_BASE = 'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main';

let gradedDataCache = null;
let pocketBundleCache = new Map();
let pocketIndexCache = null;
let currentFilter = 'all';

// Cache authenticated Blob URLs for private jasmine-submissions photos
const privateImgCache = new Map();

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchJsonSafe(localPath, rawPath) {
  const bust = Date.now();
  try {
    const r = await fetch(`${localPath}?t=${bust}`, { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch (_) {}
  try {
    const r2 = await fetch(`${RAW_BASE}/${rawPath}?t=${bust}`, { cache: 'no-store' });
    if (r2.ok) return await r2.json();
  } catch (_) {}
  return null;
}

async function loadGradedData() {
  if (gradedDataCache) return gradedDataCache;
  gradedDataCache = (await fetchJsonSafe('./data/graded_papers.json', 'data/graded_papers.json')) || {
    pocketPapers: {},
    schoolPapers: []
  };
  return gradedDataCache;
}

async function loadPocketIndex() {
  if (pocketIndexCache) return pocketIndexCache;
  pocketIndexCache = (await fetchJsonSafe('./data/pocket_quizzes/index.json', 'data/pocket_quizzes/index.json')) || {
    sheets: []
  };
  return pocketIndexCache;
}

async function loadPocketBundle(dateStr) {
  if (!dateStr) return null;
  if (pocketBundleCache.has(dateStr)) return pocketBundleCache.get(dateStr);
  const data = await fetchJsonSafe(
    `./data/pocket_quizzes/${encodeURIComponent(dateStr)}.json`,
    `data/pocket_quizzes/${encodeURIComponent(dateStr)}.json`
  );
  pocketBundleCache.set(dateStr, data);
  return data;
}

async function fetchPrivateRepoImage(path) {
  if (!path) return { status: 'missing', url: null };
  const cfg = getGhConfig?.() || {};
  if (!cfg.token) return { status: 'no-token', url: null };

  const owner = cfg.owner || 'ben777tpe';
  const repo = cfg.repo || 'jasmine-submissions';
  const cacheKey = `${owner}/${repo}/${path}`;
  if (privateImgCache.has(cacheKey)) {
    return privateImgCache.get(cacheKey);
  }

  const encodedPath = path
    .split('/')
    .map(seg => encodeURIComponent(seg))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`;

  try {
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github.raw+json'
      }
    });
    if (res.status === 404) {
      const result = { status: 'not-found', url: null };
      privateImgCache.set(cacheKey, result);
      return result;
    }
    if (!res.ok) {
      return { status: 'error', url: null, code: res.status };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const result = { status: 'ok', url };
    privateImgCache.set(cacheKey, result);
    return result;
  } catch (_) {
    return { status: 'error', url: null };
  }
}

function redCheckSvg(cls = 'gp-big-check-svg') {
  return `
    <svg class="${cls}" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <path d="M18 62 C32 76, 44 92, 50 100 C64 70, 86 38, 108 16"
        stroke="#D11F1A" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M22 65 C34 77, 45 90, 50 97 C64 68, 86 39, 106 19"
        stroke="#E83B35" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65" />
    </svg>
  `;
}

function smallRedTickSvg() {
  return `
    <svg class="gp-q-mark-icon" viewBox="0 0 36 36" fill="none" aria-label="答對">
      <path d="M6 19 C11 24, 14 28, 16 30 C21 20, 27 11, 33 5"
        stroke="#D11F1A" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `;
}

function smallRedCrossSvg(cls = 'gp-red-x-mark') {
  return `
    <svg class="${cls}" viewBox="0 0 36 36" fill="none" aria-label="答錯">
      <circle cx="18" cy="18" r="14" stroke="#D11F1A" stroke-width="2.6" stroke-dasharray="60 6" opacity="0.85" />
      <path d="M11 11 L25 25 M25 11 L11 25"
        stroke="#D11F1A" stroke-width="3.6" stroke-linecap="round" />
    </svg>
  `;
}

function scoreUnderlineSvg() {
  return `
    <svg class="gp-score-underline" viewBox="0 0 120 14" fill="none" aria-hidden="true">
      <path d="M4 5 Q60 1 116 4" stroke="#D11F1A" stroke-width="3" stroke-linecap="round" />
      <path d="M12 11 Q62 8 108 10" stroke="#D11F1A" stroke-width="2.2" stroke-linecap="round" opacity="0.85" />
    </svg>
  `;
}

function ensureModalRoot() {
  let root = document.getElementById('gpModalRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'gpModalRoot';
    document.body.appendChild(root);
  }
  return root;
}

function closeLightbox() {
  const lb = document.getElementById('gpLightbox');
  if (lb) lb.remove();
}

function openLightbox(src, caption) {
  closeLightbox();
  const lb = document.createElement('div');
  lb.id = 'gpLightbox';
  lb.className = 'gp-lightbox';
  lb.innerHTML = `
    <div class="gp-lightbox-bar">
      <span class="gp-lightbox-cap">${esc(caption || '點擊任意空白處或按 ESC 關閉')}</span>
      <button type="button" class="btn btn-subtle btn-sm" id="btnGpLbClose">關閉放大</button>
    </div>
    <div class="gp-lightbox-stage">
      <img src="${esc(src)}" alt="${esc(caption || '考卷批改原圖')}" />
    </div>
  `;
  document.body.appendChild(lb);
  document.getElementById('btnGpLbClose')?.addEventListener('click', closeLightbox);
  lb.addEventListener('click', ev => {
    if (ev.target === lb || ev.target.classList.contains('gp-lightbox-stage')) {
      closeLightbox();
    }
  });
}

function closeGpModal() {
  closeLightbox();
  const root = document.getElementById('gpModalRoot');
  if (root) root.innerHTML = '';
  document.body.classList.remove('modal-open');
}

function renderPhotoStageSkeleton(paper) {
  const originals = paper.originalImages || [];
  const gradeds = paper.gradedImages || [];
  const totalPages = Math.max(originals.length, gradeds.length);
  if (!totalPages) return '';

  const pageAnns = paper.pageAnnotations || [];
  const pageTabsHtml =
    totalPages > 1
      ? `
        <div class="gp-page-tabs" id="gpPageTabs">
          ${Array.from({ length: totalPages })
            .map((_, idx) => {
              const pInfo = pageAnns[idx];
              const label = pInfo?.label || `第 ${idx + 1} 頁`;
              const cls = pInfo ? (pInfo.allCorrect ? 'is-ok' : 'is-wrong') : '';
              return `<button type="button" class="gp-page-tab ${idx === 0 ? 'is-active' : ''} ${cls}" data-gp-page="${idx}">${esc(label)}</button>`;
            })
            .join('')}
        </div>
      `
      : '';

  return `
    <div class="gp-photo-stage" id="gpPhotoStage">
      <div class="gp-photo-toolbar">
        <div class="gp-photo-modes">
          <button type="button" class="gp-photo-mode-btn is-active" data-gp-mode="graded">🖍️ 老師紅筆批改原圖</button>
          <button type="button" class="gp-photo-mode-btn" data-gp-mode="original">📷 原始作答照</button>
        </div>
        <div class="gp-photo-hint">點擊圖片可全螢幕放大</div>
      </div>
      ${pageTabsHtml}
      <div class="gp-photo-banner" id="gpPhotoBanner" style="display:none;"></div>
      <div class="gp-photo-frame" id="gpPhotoFrame">
        <div class="gp-photo-loading">正在從私人考卷庫載入作答照片…</div>
      </div>
    </div>
  `;
}

function bindPhotoStage(paper) {
  const stage = document.getElementById('gpPhotoStage');
  if (!stage) return;

  const originals = paper.originalImages || [];
  const gradeds = paper.gradedImages || [];
  const pageAnns = paper.pageAnnotations || [];

  let activeMode = 'graded';
  let activePage = 0;

  const frame = document.getElementById('gpPhotoFrame');
  const banner = document.getElementById('gpPhotoBanner');

  async function renderActivePhoto() {
    if (!frame || !banner) return;
    frame.innerHTML = `<div class="gp-photo-loading">正在載入第 ${activePage + 1} 頁照片…</div>`;
    banner.style.display = 'none';
    banner.textContent = '';

    const gradedPath = gradeds[activePage] || null;
    const origPath = originals[activePage] || null;
    const pageNote = pageAnns[activePage]?.note || '';

    let res = null;
    let showingFallbackOriginal = false;

    if (activeMode === 'graded' && gradedPath) {
      res = await fetchPrivateRepoImage(gradedPath);
      if (res.status === 'not-found' && origPath) {
        showingFallbackOriginal = true;
        res = await fetchPrivateRepoImage(origPath);
      }
    } else if (origPath) {
      res = await fetchPrivateRepoImage(origPath);
    }

    if (!res || res.status === 'no-token') {
      frame.innerHTML = `
        <div class="gp-photo-empty">
          <strong>🔒 私人考卷照片保護中</strong>
          <p>實拍照片與 Nano Banana 紅筆批改圖皆存放在私密倉庫，請先點儀表板右上角「設定」填入 GitHub Token，即可在此直接檢視原圖。</p>
        </div>
      `;
      return;
    }

    if (res.status !== 'ok' || !res.url) {
      frame.innerHTML = `
        <div class="gp-photo-empty">
          <strong>尚未找到此頁照片</strong>
          <p>確認私人倉庫 <code>jasmine-submissions</code> 的檔案路徑或 Token 權限後重新整理即可。</p>
        </div>
      `;
      return;
    }

    if (showingFallbackOriginal) {
      banner.style.display = 'block';
      banner.className = 'gp-photo-banner is-warn';
      banner.innerHTML = `⏳ 尚未產出 Nano Banana 紅筆批改圖，目前先顯示原始上傳照；在電腦執行 <code>scripts/annotate_graded_photo.py --id ${esc(paper.id)}</code> 後會自動顯示紅筆原圖。`;
    } else if (activeMode === 'graded') {
      banner.style.display = 'block';
      banner.className = 'gp-photo-banner is-graded';
      banner.textContent = pageNote
        ? `🖍️ Nano Banana 老師紅筆原圖｜${pageNote}`
        : `🖍️ Nano Banana 老師紅筆原圖（直接標記於上傳照片）`;
    } else if (pageNote) {
      banner.style.display = 'block';
      banner.className = 'gp-photo-banner';
      banner.textContent = `📷 原始作答照｜${pageNote}`;
    }

    const caption = `${paper.subject || ''} ${paper.id} 第 ${activePage + 1} 頁（${showingFallbackOriginal || activeMode === 'original' ? '原始作答照' : '老師紅筆批改原圖'}）`;
    frame.innerHTML = `<img class="gp-photo-img" src="${esc(res.url)}" alt="${esc(caption)}" />`;
    frame.querySelector('.gp-photo-img')?.addEventListener('click', () => openLightbox(res.url, caption));
  }

  stage.querySelectorAll('[data-gp-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeMode = btn.dataset.gpMode || 'graded';
      stage.querySelectorAll('[data-gp-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
      renderActivePhoto();
    });
  });

  stage.querySelectorAll('[data-gp-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      activePage = Number(btn.dataset.gpPage || 0);
      stage.querySelectorAll('[data-gp-page]').forEach(b => b.classList.toggle('is-active', b === btn));
      renderActivePhoto();
    });
  });

  renderActivePhoto();
}

function renderWrongItemsHtml(wrongItems = []) {
  if (!wrongItems.length) return '';
  return `
    <div class="gp-section-label">✏️ 紅筆錯題標記 ＆ 正確方向指引（共 ${wrongItems.length} 處）</div>
    <div class="gp-wrong-list">
      ${wrongItems
        .map(
          w => `
          <div class="gp-wrong-item">
            ${smallRedCrossSvg('gp-red-x-mark')}
            <div class="gp-wrong-head">
              <div class="gp-wrong-qno">
                <span class="mono">${esc(w.no || '錯題')}</span>
                <span>${esc(w.label || '')}</span>
              </div>
              ${w.correctAnswer ? `<span class="gp-wrong-ans-pill">正解：${esc(w.correctAnswer)}</span>` : ''}
            </div>
            ${w.studentMistake ? `<div class="gp-wrong-mistake"><strong>紅筆標錯：</strong>${esc(w.studentMistake)}</div>` : ''}
            <div class="gp-red-direction">➜ 正確方向：${esc(w.direction || '')}</div>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}

function renderPocketQuestionsWithMarks(sheetData, paperRecord) {
  const questions = sheetData?.questions || [];
  if (!questions.length) return '';
  const wrongMap = new Map();
  for (const w of paperRecord.wrongItems || []) {
    const m = String(w.no || '').match(/(\d+)/);
    if (m) wrongMap.set(Number(m[1]), w);
  }

  return `
    <div class="gp-section-label">📄 卷面逐題紅筆批改紀錄（共 ${questions.length} 題）</div>
    <div class="gp-q-list">
      ${questions
        .map(q => {
          const wItem = wrongMap.get(Number(q.no));
          const isWrong = Boolean(wItem);
          const optsHtml = (q.options || [])
            .map(opt => {
              const optClean = String(opt);
              const isAns =
                q.answer &&
                (optClean.startsWith(`(${q.answer})`) || optClean.startsWith(`${q.answer}.`) || optClean.startsWith(`${q.answer} `));
              return `<span class="${isAns ? 'gp-q-opt-correct' : ''}">${esc(optClean)}</span>`;
            })
            .join('');
          return `
            <div class="gp-q-row ${isWrong ? 'is-wrong' : ''}">
              ${isWrong ? smallRedCrossSvg('gp-q-mark-icon') : smallRedTickSvg()}
              <div class="gp-q-stem">
                <span class="mono" style="color:#555;margin-right:4px;">Q${esc(q.no)}.</span>
                ${esc(q.stem)}
              </div>
              <div class="gp-q-opts">${optsHtml}</div>
              ${
                isWrong
                  ? `<div class="gp-red-direction" style="margin-top:8px;">✗ ${esc(wItem.studentMistake || '此題答錯')}　➜ 正確方向：${esc(wItem.direction || q.explanation || '')}</div>`
                  : ''
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderTeacherPaperHtml(paper, sheetData = null) {
  const isAllCorrect = Boolean(paper.allCorrect);
  const displayScore =
    typeof paper.scoreNum === 'number'
      ? `${paper.scoreNum}`
      : paper.scoreText || (isAllCorrect ? '100' : '批改');

  const topHeroHtml = isAllCorrect
    ? `
      <div class="gp-big-check-banner">
        ${redCheckSvg('gp-big-check-svg')}
        <div>
          <div class="gp-big-check-stamp">${esc(paper.stampText || '整面全對！')}</div>
          <div class="gp-big-check-text">${esc(paper.teacherSummary || '整面全部答對，紅筆打大勾過關！')}</div>
        </div>
      </div>
    `
    : `
      <div class="gp-teacher-comment-box">
        <div class="gp-teacher-comment-head">🖍️ 老師紅筆總評 · ${esc(paper.stampText || '請看紅筆訂正方向')}</div>
        <div class="gp-teacher-comment-body">${esc(paper.teacherSummary || '')}</div>
      </div>
      ${
        paper.correctSummary
          ? `
          <div class="gp-correct-strip">
            <span class="gp-correct-strip-tick">✓</span>
            <span><strong>答對表現：</strong>${esc(paper.correctSummary)}</span>
          </div>
        `
          : ''
      }
    `;

  const microMarksHtml =
    Array.isArray(paper.microWriteMarks) && paper.microWriteMarks.length
      ? `
        <div class="gp-section-label">✍️ 底部手寫／默寫批改</div>
        <div class="gp-q-list" style="margin-bottom:14px;">
          ${paper.microWriteMarks
            .map(
              m => `
              <div class="gp-q-row ${m.correct ? '' : 'is-wrong'}">
                ${m.correct ? smallRedTickSvg() : smallRedCrossSvg('gp-q-mark-icon')}
                <div class="gp-q-stem">${esc(m.label)}</div>
                <div style="font-size:13.5px;color:${m.correct ? '#24522D' : '#A81F1A'};font-weight:700;">${esc(m.note || '')}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `
      : '';

  return `
    <div class="gp-paper">
      ${isAllCorrect ? redCheckSvg('gp-paper-watermark-check') : ''}
      <div class="gp-paper-header">
        <div>
          <div class="gp-paper-meta">
            <span class="gp-cat-badge ${paper.category === 'school_exam' ? 'is-exam' : paper.category === 'tutor_exam' ? 'is-tutor' : ''}">${esc(paper.categoryLabel || '課堂隨身卷')}</span>
            <span class="code-badge mono">${esc(paper.subject || '')}</span>
            <span class="mono" style="font-size:13px;font-weight:700;color:#555;">${esc(paper.date || '')}</span>
          </div>
          <div class="gp-paper-title">${esc(paper.title || '')}</div>
        </div>
        <div class="gp-score-box">
          <div class="gp-score-num">${esc(displayScore)}</div>
          ${scoreUnderlineSvg()}
          <div class="gp-score-sub mono">${esc(paper.scoreText || '')}</div>
        </div>
      </div>

      ${renderPhotoStageSkeleton(paper)}
      ${topHeroHtml}
      ${renderWrongItemsHtml(paper.wrongItems || [])}
      ${microMarksHtml}
      ${sheetData ? renderPocketQuestionsWithMarks(sheetData, paper) : ''}
      ${
        paper.generalDirection
          ? `<div class="gp-general-tip"><strong>📌 下次考前這樣做就不會錯：</strong>${esc(paper.generalDirection)}</div>`
          : ''
      }
    </div>
  `;
}

async function openPocketGradedModal(pocketId) {
  const [gradedData, pocketIndex] = await Promise.all([loadGradedData(), loadPocketIndex()]);
  const idxSheet = (pocketIndex.sheets || []).find(s => String(s.id).toUpperCase() === String(pocketId).toUpperCase());
  let paper = gradedData.pocketPapers?.[pocketId];

  if (!paper && idxSheet) {
    const wrongQs = Array.isArray(idxSheet.wrongQuestions) ? idxSheet.wrongQuestions : [];
    const hasWrong = idxSheet.status === 'retry' || wrongQs.length > 0;
    paper = {
      id: idxSheet.id,
      date: idxSheet.date,
      subjectId: idxSheet.subjectId,
      subject: idxSheet.subject,
      title: String(idxSheet.title || '').replace(/^週[一二三四五六日](?:第\d+節)?・/, ''),
      scoreText: idxSheet.scoreText || (hasWrong ? '待訂正' : '8/8'),
      scoreNum: hasWrong ? null : 100,
      allCorrect: !hasWrong,
      stampText: hasWrong ? '紅筆訂正' : '全對過關！',
      teacherSummary: idxSheet.feedback || '批改完成！',
      generalDirection: idxSheet.conceptCorrection || '',
      wrongItems: wrongQs.map(q => ({
        no: q,
        label: '待訂正題目',
        studentMistake: '此題作答有誤',
        correctAnswer: '',
        direction: idxSheet.conceptCorrection || '請對照詳解重新核對解題步驟。'
      }))
    };
  }

  if (!paper) return;

  const bundleDate = paper.date || idxSheet?.date || '';
  const bundle = bundleDate ? await loadPocketBundle(bundleDate) : null;
  const sheetData = bundle?.sheets?.find(s => String(s.id).toUpperCase() === String(pocketId).toUpperCase()) || null;

  const root = ensureModalRoot();
  document.body.classList.add('modal-open');
  root.innerHTML = `
    <div class="gp-backdrop" id="gpBackdrop">
      <div class="gp-modal" role="dialog" aria-modal="true" aria-label="隨身卷老師批改結果">
        <div class="gp-modal-head">
          <div class="gp-modal-head-left">
            <span class="gp-modal-title">🖍️ 隨身卷批改結果｜${esc(paper.subject)} ${esc(paper.id)}</span>
          </div>
          <div class="gp-head-actions">
            <button type="button" class="btn btn-subtle btn-sm" id="btnGpPrint">🖨️ 列印批改卷</button>
            <button type="button" class="btn btn-subtle btn-sm" id="btnGpClose">關閉</button>
          </div>
        </div>
        <div class="gp-modal-body">
          ${renderTeacherPaperHtml(paper, sheetData)}
        </div>
      </div>
    </div>
  `;

  bindPhotoStage(paper);
  document.getElementById('btnGpClose')?.addEventListener('click', closeGpModal);
  document.getElementById('btnGpPrint')?.addEventListener('click', () => window.print());
  document.getElementById('gpBackdrop')?.addEventListener('click', ev => {
    if (ev.target.id === 'gpBackdrop') closeGpModal();
  });
}

async function openSchoolArchiveModal(selectedPaperId = null) {
  const gradedData = await loadGradedData();
  const papers = gradedData.schoolPapers || [];

  const root = ensureModalRoot();
  document.body.classList.add('modal-open');

  if (selectedPaperId) {
    const paper = papers.find(p => p.id === selectedPaperId);
    if (!paper) return;
    root.innerHTML = `
      <div class="gp-backdrop" id="gpBackdrop">
        <div class="gp-modal" role="dialog" aria-modal="true" aria-label="學校與家教功課批改結果">
          <div class="gp-modal-head">
            <div class="gp-modal-head-left">
              <button type="button" class="btn btn-subtle btn-sm" id="btnGpBackList">← 返回全部功課清單</button>
              <span class="gp-modal-title">${esc(paper.categoryLabel)}｜${esc(paper.subject)}</span>
            </div>
            <div class="gp-head-actions">
              <button type="button" class="btn btn-subtle btn-sm" id="btnGpPrint">🖨️ 列印批改卷</button>
              <button type="button" class="btn btn-subtle btn-sm" id="btnGpClose">關閉</button>
            </div>
          </div>
          <div class="gp-modal-body">
            ${renderTeacherPaperHtml(paper, null)}
          </div>
        </div>
      </div>
    `;
    bindPhotoStage(paper);
    document.getElementById('btnGpBackList')?.addEventListener('click', () => openSchoolArchiveModal(null));
    document.getElementById('btnGpClose')?.addEventListener('click', closeGpModal);
    document.getElementById('btnGpPrint')?.addEventListener('click', () => window.print());
    document.getElementById('gpBackdrop')?.addEventListener('click', ev => {
      if (ev.target.id === 'gpBackdrop') closeGpModal();
    });
    return;
  }

  const filtered =
    currentFilter === 'all' ? papers : papers.filter(p => p.category === currentFilter);

  const countAll = papers.length;
  const countExam = papers.filter(p => p.category === 'school_exam').length;
  const countTutor = papers.filter(p => p.category === 'tutor_exam').length;
  const countHw = papers.filter(p => p.category === 'school_hw').length;

  root.innerHTML = `
    <div class="gp-backdrop" id="gpBackdrop">
      <div class="gp-modal" role="dialog" aria-modal="true" aria-label="學校與家教功課批改成果">
        <div class="gp-modal-head">
          <div class="gp-modal-head-left">
            <span class="gp-modal-title">🖍️ 學校／家教功課批改成果</span>
          </div>
          <div class="gp-head-actions">
            <button type="button" class="btn btn-subtle btn-sm" id="btnGpClose">關閉</button>
          </div>
        </div>
        <div class="gp-modal-body">
          <div class="gp-filter-bar">
            <button type="button" class="gp-filter-pill ${currentFilter === 'all' ? 'is-active' : ''}" data-gp-filter="all">全部 (${countAll})</button>
            <button type="button" class="gp-filter-pill ${currentFilter === 'school_exam' ? 'is-active' : ''}" data-gp-filter="school_exam">學校週考 (${countExam})</button>
            <button type="button" class="gp-filter-pill ${currentFilter === 'tutor_exam' ? 'is-active' : ''}" data-gp-filter="tutor_exam">家教考卷 (${countTutor})</button>
            <button type="button" class="gp-filter-pill ${currentFilter === 'school_hw' ? 'is-active' : ''}" data-gp-filter="school_hw">講義與練習卷 (${countHw})</button>
          </div>
          <div class="gp-archive-grid">
            ${filtered
              .map(p => {
                const catCls = p.category === 'school_exam' ? 'is-exam' : p.category === 'tutor_exam' ? 'is-tutor' : '';
                const redStatus = p.allCorrect
                  ? '✓ 整面全對・大紅勾'
                  : `✗ 紅筆標記 ${(p.wrongItems || []).length} 處方向`;
                const hasPhotoBadge =
                  (p.gradedImages?.length || p.originalImages?.length)
                    ? `<span class="gp-photo-chip">📷 含實拍批改圖 (${Math.max(p.gradedImages?.length || 0, p.originalImages?.length || 0)}頁)</span>`
                    : '';
                return `
                  <button type="button" class="gp-archive-card ${p.allCorrect ? 'is-all-correct' : ''}" data-open-school-paper="${esc(p.id)}">
                    <div class="gp-archive-top">
                      <div class="gp-archive-tags">
                        <span class="gp-cat-badge ${catCls}">${esc(p.categoryLabel)}</span>
                        <span class="code-badge mono">${esc(p.subject)}</span>
                        <span class="mono" style="font-size:12px;color:#666;">${esc(p.date)}</span>
                      </div>
                      <span class="gp-archive-score">${esc(p.scoreText)}</span>
                    </div>
                    <div class="gp-archive-title">${esc(p.title)}</div>
                    <div class="gp-archive-summary">${esc(p.teacherSummary)}</div>
                    ${hasPhotoBadge}
                    <div class="gp-archive-foot">
                      <span class="gp-mini-red-status">${esc(redStatus)}</span>
                      <span class="gp-open-hint">打開紅筆批改卷 →</span>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btnGpClose')?.addEventListener('click', closeGpModal);
  document.getElementById('gpBackdrop')?.addEventListener('click', ev => {
    if (ev.target.id === 'gpBackdrop') closeGpModal();
  });
  root.querySelectorAll('[data-gp-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.gpFilter || 'all';
      openSchoolArchiveModal(null);
    });
  });
  root.querySelectorAll('[data-open-school-paper]').forEach(card => {
    card.addEventListener('click', () => {
      openSchoolArchiveModal(card.dataset.openSchoolPaper);
    });
  });
}

async function enhanceHeaderSchoolButton() {
  const headerActions = document.querySelector('.header-actions');
  if (!headerActions || headerActions.querySelector('#btnSchoolGradedArchive')) return;

  const gradedData = await loadGradedData();
  const count = (gradedData.schoolPapers || []).length;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnSchoolGradedArchive';
  btn.className = 'btn btn-subtle btn-school-graded';
  btn.innerHTML = `🖍️ 學校功課批改成果 <span class="btn-school-graded-count">${count}</span>`;
  btn.addEventListener('click', () => openSchoolArchiveModal(null));

  headerActions.insertBefore(btn, headerActions.firstChild);
}

async function enhancePocketCards() {
  const cards = document.querySelectorAll('.pocket-card[data-pocket-id]');
  if (!cards.length) return;

  const gradedData = await loadGradedData();

  cards.forEach(card => {
    if (card.dataset.gpEnhanced === '1') return;
    const pocketId = card.dataset.pocketId;
    const isGradedCard =
      card.classList.contains('is-verified') ||
      card.classList.contains('is-retry') ||
      Boolean(gradedData.pocketPapers?.[pocketId]);

    if (!isGradedCard) return;
    card.dataset.gpEnhanced = '1';

    const actionRight = card.querySelector('.pocket-action-right');
    if (!actionRight) return;

    const oldLink = actionRight.querySelector('[data-view-pocket-review]');
    if (oldLink) oldLink.remove();

    const uploadBtn = actionRight.querySelector('[data-upload-preset]');
    if (card.classList.contains('is-verified') && uploadBtn) {
      uploadBtn.remove();
    }

    if (!actionRight.querySelector('.btn-pocket-graded')) {
      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'btn btn-sm btn-pocket-graded';
      viewBtn.dataset.openGradedPocket = pocketId;
      viewBtn.innerHTML = '🖍️ 查看批改結果';
      actionRight.insertBefore(viewBtn, actionRight.firstChild);
    }
  });
}

function enhanceChangelog() {
  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list || list.dataset.v129Added === '1') return;
  list.dataset.v129Added = '1';

  const v129 = document.createElement('div');
  v129.className = 'changelog-entry';
  v129.innerHTML = `
    <div class="changelog-ver"><span class="code-badge mono">v12.9</span> 2026/12/12 — Nano Banana 上傳原圖紅筆批改視圖</div>
    <ul>
      <li><strong>實拍原圖紅筆批改</strong>：批改結果視窗最上方直接載入私密考卷庫中的 <strong>Nano Banana 老師紅筆原圖</strong>，支援一鍵切換「老師紅筆批改原圖／原始作答照」、多頁切換與點擊全螢幕放大。</li>
      <li><strong>隱私安全載入</strong>：實拍照片與紅筆批改原圖皆留存於私密倉庫，透過儀表板既有 Token 安全載入瀏覽，不公開外流。</li>
    </ul>
  `;

  const v128 = document.createElement('div');
  v128.className = 'changelog-entry';
  v128.innerHTML = `
    <div class="changelog-ver"><span class="code-badge mono">v12.8</span> 2026/12/12 — 老師紅筆批改考卷視覺化 ＆ 頂部「學校功課批改成果」入口</div>
    <ul>
      <li><strong>老師紅筆批改考卷視圖</strong>：全對的卷面自動打上大大的紅筆勾（✓）與印章；有錯題時以紅筆畫叉標記錯因，並在每題下方以紅筆批註「正確方向」，支援一鍵列印。</li>
      <li><strong>隨身卷按鈕切換</strong>：已批改完成的課堂隨身卷，按鈕改為醒目的 <code>🖍️ 查看批改結果</code>，點開即可逐題檢視紅筆批改卷。</li>
      <li><strong>頂部新增「學校功課批改成果」按鈕</strong>：獨立收納學校週考、家教考卷與講義／練習卷的紅筆批改紀錄，支援依類型篩選與點開細看。</li>
    </ul>
  `;

  list.insertBefore(v128, list.firstChild);
  list.insertBefore(v129, list.firstChild);
}

document.addEventListener(
  'click',
  ev => {
    const target = ev.target?.closest?.('[data-open-graded-pocket], [data-view-pocket-review]');
    if (!target) return;
    const pocketId = target.dataset.openGradedPocket || target.dataset.viewPocketReview;
    if (!pocketId) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    openPocketGradedModal(pocketId);
  },
  true
);

window.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') {
    if (document.getElementById('gpLightbox')) {
      closeLightbox();
    } else if (document.getElementById('gpBackdrop')) {
      closeGpModal();
    }
  }
});

let gpScheduled = false;
function scheduleGpEnhance() {
  if (gpScheduled) return;
  gpScheduled = true;
  requestAnimationFrame(() => {
    gpScheduled = false;
    enhanceHeaderSchoolButton();
    enhancePocketCards();
    enhanceChangelog();
  });
}

function bootGradedViewer() {
  scheduleGpEnhance();
  const app = document.getElementById('app');
  if (app) {
    const obs = new MutationObserver(() => scheduleGpEnhance());
    obs.observe(app, { childList: true, subtree: true });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootGradedViewer);
} else {
  bootGradedViewer();
}
