const RAW_BASE = 'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main';
const APP_VERSION = 'v12.15';

let gradedDataCache = null;
let pocketBundleCache = new Map();
let pocketIndexCache = null;
let currentFilter = 'all';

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

function closeGpModal() {
  const root = document.getElementById('gpModalRoot');
  if (root) root.innerHTML = '';
  document.body.classList.remove('modal-open');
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
  if (!questions.length || paperRecord.pendingReview) return '';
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
  const isPending = Boolean(paper.pendingReview);
  const isAllCorrect = !isPending && Boolean(paper.allCorrect);
  const displayScore = isPending
    ? '批改中'
    : typeof paper.scoreNum === 'number'
      ? `${paper.scoreNum}`
      : paper.scoreText || (isAllCorrect ? '全對' : '批改');

  const topHeroHtml = isPending
    ? `
      <div class="gp-teacher-comment-box">
        <div class="gp-teacher-comment-head">⏳ 批改中・等待老師人工批改</div>
        <div class="gp-teacher-comment-body">${esc(paper.teacherSummary || '作答照片已上傳，目前狀態為「批改中」，老師尚未完成逐題批改前不會自動給分，批改完成後會在這裡顯示紅筆分數與詳解。')}</div>
      </div>
    `
    : isAllCorrect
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
    !isPending && Array.isArray(paper.microWriteMarks) && paper.microWriteMarks.length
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
          ${isPending ? '' : scoreUnderlineSvg()}
          <div class="gp-score-sub mono">${esc(paper.scoreText || '')}</div>
        </div>
      </div>

      ${topHeroHtml}
      ${isPending ? '' : renderWrongItemsHtml(paper.wrongItems || [])}
      ${microMarksHtml}
      ${sheetData ? renderPocketQuestionsWithMarks(sheetData, paper) : ''}
      ${
        !isPending && paper.generalDirection
          ? `<div class="gp-general-tip"><strong>📌 下次考前這樣做就不會錯：</strong>${esc(paper.generalDirection)}</div>`
          : ''
      }
    </div>
  `;
}

async function openPocketGradedModal(pocketId, forcePending = false) {
  const [gradedData, pocketIndex] = await Promise.all([loadGradedData(), loadPocketIndex()]);
  const idxSheet = (pocketIndex.sheets || []).find(s => String(s.id).toUpperCase() === String(pocketId).toUpperCase());
  let paper = forcePending ? null : gradedData.pocketPapers?.[pocketId];

  if (!paper && idxSheet) {
    const isActuallyGraded = !forcePending && (idxSheet.status === 'verified' || idxSheet.status === 'retry');
    if (isActuallyGraded) {
      const wrongQs = Array.isArray(idxSheet.wrongQuestions) ? idxSheet.wrongQuestions : [];
      const hasWrong = idxSheet.status === 'retry' || wrongQs.length > 0;
      paper = {
        id: idxSheet.id,
        date: idxSheet.date,
        subjectId: idxSheet.subjectId,
        subject: idxSheet.subject,
        title: String(idxSheet.title || '').replace(/^週[一二三四五六日](?:第\d+節)?・/, ''),
        scoreText: idxSheet.scoreText || (hasWrong ? '待訂正' : '已驗收'),
        scoreNum: null,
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
    } else {
      paper = {
        id: idxSheet.id,
        date: idxSheet.date,
        subjectId: idxSheet.subjectId,
        subject: idxSheet.subject,
        title: String(idxSheet.title || '').replace(/^週[一二三四五六日](?:第\d+節)?・/, ''),
        scoreText: '等待老師批改',
        scoreNum: null,
        allCorrect: false,
        pendingReview: true,
        teacherSummary: '這份隨身卷剛上傳，目前狀態為「批改中」，老師人工批改完成後才會顯示分數與紅筆結果。'
      };
    }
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
            <span class="gp-modal-title">${paper.pendingReview ? '⏳ 批改中' : '🖍️ 隨身卷批改結果'}｜${esc(paper.subject)} ${esc(paper.id)}</span>
          </div>
          <div class="gp-head-actions">
            ${paper.pendingReview ? '' : '<button type="button" class="btn btn-subtle btn-sm" id="btnGpPrint">🖨️ 列印批改卷</button>'}
            <button type="button" class="btn btn-subtle btn-sm" id="btnGpClose">關閉</button>
          </div>
        </div>
        <div class="gp-modal-body">
          ${renderTeacherPaperHtml(paper, sheetData)}
        </div>
      </div>
    </div>
  `;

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
      <div class="gp-modal" role="dialog" aria-modal="true" aria-label="功課批改">
        <div class="gp-modal-head">
          <div class="gp-modal-head-left">
            <span class="gp-modal-title">功課批改（學校／家教）</span>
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
  if (!document.body.contains(headerActions) || headerActions.querySelector('#btnSchoolGradedArchive')) return;
  const count = (gradedData.schoolPapers || []).length;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnSchoolGradedArchive';
  btn.className = 'btn btn-subtle btn-school-graded';
  btn.innerHTML = `功課批改 <span class="btn-school-graded-count">${count}</span>`;
  btn.addEventListener('click', () => openSchoolArchiveModal(null));

  const buttons = Array.from(headerActions.querySelectorAll('button'));
  const uploadBtn = buttons.find(b => /上傳/.test(b.textContent || '') || /upload/i.test(b.id || ''));
  const settingsBtn = buttons.find(b => /設定/.test(b.textContent || '') || /setting/i.test(b.id || ''));

  if (uploadBtn) {
    uploadBtn.insertAdjacentElement('afterend', btn);
  } else if (settingsBtn) {
    headerActions.insertBefore(btn, settingsBtn);
  } else {
    headerActions.appendChild(btn);
  }
}

function applyCircleState(circleEl, mode) {
  if (!circleEl) return;
  circleEl.classList.remove('is-done', 'is-verified', 'is-retry', 'is-grading', 'is-pending');
  if (mode === 'verified') {
    circleEl.classList.add('is-done', 'is-verified');
    circleEl.textContent = '✓';
    circleEl.style.background = '#2E6B3E';
    circleEl.style.borderColor = '#2E6B3E';
    circleEl.style.color = '#FFFFFF';
    circleEl.style.fontWeight = '900';
  } else if (mode === 'retry') {
    circleEl.classList.add('is-retry');
    circleEl.textContent = '!';
    circleEl.style.background = '#FFF5F3';
    circleEl.style.borderColor = '#C4231E';
    circleEl.style.color = '#C4231E';
    circleEl.style.fontWeight = '900';
  } else if (mode === 'grading') {
    circleEl.classList.add('is-grading');
    circleEl.textContent = '⋯';
    circleEl.style.background = '#FFFBEB';
    circleEl.style.borderColor = '#D97706';
    circleEl.style.color = '#B45309';
    circleEl.style.fontWeight = '900';
  }
}

async function enhancePocketCards() {
  const cards = Array.from(document.querySelectorAll('.pocket-card[data-pocket-id]'));
  if (!cards.length) return;

  const [gradedData, pocketIndex] = await Promise.all([loadGradedData(), loadPocketIndex()]);
  const idxMap = new Map(
    (pocketIndex.sheets || []).map(s => [String(s.id).toUpperCase(), s])
  );

  let verifiedCount = 0;
  const cardStates = [];

  cards.forEach(card => {
    const pocketId = card.dataset.pocketId;
    const actionRight = card.querySelector('.pocket-action-right');
    const circleEl = card.querySelector('.pocket-check-circle');
    const isGradingNow =
      card.classList.contains('is-grading') || Boolean(card.querySelector('.pocket-grading-box'));
    const idxSheet = idxMap.get(String(pocketId).toUpperCase());
    const gradedPaper = gradedData.pocketPapers?.[pocketId];
    const hasGradedRecord = Boolean(gradedPaper);

    // 1. Freshly uploaded & awaiting grading -> 「⏳ 批改中」
    if (isGradingNow && !hasGradedRecord) {
      cardStates.push('grading');
      applyCircleState(circleEl, 'grading');
      if (actionRight && card.dataset.gpState !== 'grading') {
        card.dataset.gpState = 'grading';
        actionRight.querySelector('.btn-pocket-graded')?.remove();
        actionRight.querySelector('[data-view-pocket-review]')?.remove();
        actionRight.querySelector('[data-upload-preset]')?.remove();
        if (!actionRight.querySelector('.btn-pocket-grading')) {
          const gradingBtn = document.createElement('button');
          gradingBtn.type = 'button';
          gradingBtn.className = 'btn btn-subtle btn-sm btn-pocket-grading';
          gradingBtn.dataset.openPendingPocket = pocketId;
          gradingBtn.innerHTML = '⏳ 批改中';
          actionRight.insertBefore(gradingBtn, actionRight.firstChild);
        }
      }
      return;
    }

    // 2. Officially graded
    const isActuallyGraded =
      hasGradedRecord ||
      idxSheet?.status === 'verified' ||
      idxSheet?.status === 'retry';

    if (!isActuallyGraded) {
      cardStates.push('pending');
      return;
    }

    const isFullyVerified =
      (hasGradedRecord && Boolean(gradedPaper.allCorrect)) ||
      (!hasGradedRecord && idxSheet?.status === 'verified');

    if (isFullyVerified) {
      verifiedCount += 1;
      cardStates.push('verified');
      card.classList.remove('is-pending', 'is-grading', 'is-retry');
      card.classList.add('is-verified', 'is-done');
      applyCircleState(circleEl, 'verified');
    } else {
      cardStates.push('retry');
      card.classList.remove('is-pending', 'is-grading', 'is-verified', 'is-done');
      card.classList.add('is-retry');
      applyCircleState(circleEl, 'retry');
    }

    if (actionRight && card.dataset.gpState !== (isFullyVerified ? 'verified' : 'retry')) {
      card.dataset.gpState = isFullyVerified ? 'verified' : 'retry';
      actionRight.querySelector('.btn-pocket-grading')?.remove();
      actionRight.querySelector('[data-view-pocket-review]')?.remove();

      const uploadBtn = actionRight.querySelector('[data-upload-preset]');
      if (isFullyVerified && uploadBtn) {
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
    }
  });

  // Sync top summary dots and "今日 X / N 完成" counter in the same panel
  const panel = cards[0].closest('.pocket-panel, .panel, section, .card');
  if (panel) {
    const headerDots = Array.from(panel.querySelectorAll('.pocket-dot')).filter(
      d => !d.closest('.pocket-legend-item')
    );
    headerDots.forEach((dot, idx) => {
      const st = cardStates[idx];
      if (!st) return;
      dot.classList.remove('is-verified', 'is-retry', 'is-grading', 'is-pending');
      dot.classList.add(`is-${st}`);
      if (st === 'verified') dot.textContent = '✓';
      else if (st === 'retry') dot.textContent = '!';
      else if (st === 'grading') dot.textContent = '⋯';
      else dot.textContent = '';
    });

    const summaryNodes = panel.querySelectorAll('span, div');
    for (const el of summaryNodes) {
      if (el.children.length <= 1 && /今日\s*\d+\s*\/\s*\d+\s*完成/.test(el.textContent || '')) {
        const total = cards.length;
        const targetHtml = `今日 <strong style="color:#2E6B3E;">${verifiedCount}</strong> / ${total} 完成`;
        if (el.dataset.gpCountSynced !== `${verifiedCount}/${total}`) {
          el.dataset.gpCountSynced = `${verifiedCount}/${total}`;
          el.innerHTML = targetHtml;
        }
        break;
      }
    }
  }
}

async function syncCompletedSchoolTasks() {
  const gradedData = await loadGradedData();
  const doneIds = new Set();
  for (const p of gradedData.schoolPapers || []) {
    if (p.allCorrect) {
      const m = String(p.id || '').match(/T\d+[A-Z]?/i) || String(p.title || '').match(/T\d+[A-Z]?/i);
      if (m) doneIds.add(m[0].toUpperCase());
    }
  }
  if (!doneIds.size) return;

  document.querySelectorAll('[data-task-id]').forEach(el => {
    const tid = String(el.dataset.taskId || '').toUpperCase();
    if (!doneIds.has(tid) || el.dataset.gpTaskSynced === '1') return;
    el.dataset.gpTaskSynced = '1';
    el.classList.add('is-done', 'is-verified');
    const circle = el.querySelector('.techo-check-circle');
    applyCircleState(circle, 'verified');
  });
}

const CHANGELOG_ENTRIES = [
  {
    ver: 'v12.15',
    date: '2026/12/12',
    title: '批改通過自動點亮綠色圈勾與完成計數',
    items: [
      '<strong>綠色圈勾同步</strong>：隨身卷經老師批改確認全對過關後，卡片左側圓圈與右上進度點會自動點亮綠色 <code>✓</code> 並同步更新「今日 X / 4 完成」；待補拍或需訂正的卷面則顯示紅色 <code>!</code>。',
      '<strong>家教／學校任務完成連動</strong>：已完成批改過關的排程任務（如數學 T04B）同步打上綠色完成勾。'
    ]
  },
  {
    ver: 'v12.14',
    date: '2026/12/12',
    title: '隨身卷上傳後自動切換為「批改中」狀態',
    items: [
      '<strong>上傳即顯示「⏳ 批改中」</strong>：隨身卷剛上傳作答後，按鈕立即切換為 <code>⏳ 批改中</code>，點開也明確顯示批改中與等待老師批改提示，待老師人工批改回寫後才切換為批改結果與分數。'
    ]
  },
  {
    ver: 'v12.13',
    date: '2026/12/12',
    title: '嚴格批改門檻：剛上傳未批改不再自動給 100 分',
    items: [
      '<strong>防誤判滿分機制</strong>：剛上傳作答但老師尚未人工批改的隨身卷，一律維持「批改中」狀態，絕不再自動顯示 100 分或全對大紅勾；未拍完整或待補寫的卷面亦不直接給滿分。'
    ]
  },
  {
    ver: 'v12.12',
    date: '2026/12/12',
    title: '站內版號與 Commit 編號完全對齊',
    items: [
      '<strong>版號一致化</strong>：頂部改版說明按鈕與彈窗紀錄全面與 GitHub Commit 版號對齊（<code>v12.12</code>），並補齊 <code>v12.7</code>～<code>v12.12</code> 完整改版履歷。'
    ]
  },
  {
    ver: 'v12.11',
    date: '2026/12/12',
    title: '頂部「功課批改」按鈕樣式與位置微調',
    items: [
      '<strong>精簡名稱與統一風格</strong>：將頂部按鈕縮短為 <code>功課批改</code>、改為與其他頂部按鈕一致的柔和灰底樣式，並移至「上傳考卷」與「設定」中間。'
    ]
  },
  {
    ver: 'v12.10',
    date: '2026/12/12',
    title: '批改視窗隱私保護定案（不曝光實拍原圖）',
    items: [
      '<strong>保護校名與個資</strong>：移除原圖照片區塊，改以純淨去識別化的老師紅筆批改頁呈現錯題原因、正解與正確方向。'
    ]
  },
  {
    ver: 'v12.8',
    date: '2026/12/12',
    title: '老師紅筆批改考卷視圖 ＆ 頂部「功課批改」入口',
    items: [
      '<strong>老師紅筆批改考卷視圖</strong>：全對卷面自動打上大大的紅筆勾（✓）與印章；有錯題時以紅筆畫叉標記錯因，並在每題下方批註「正確方向」，支援一鍵列印。',
      '<strong>隨身卷按鈕切換</strong>：已批改完成的課堂隨身卷，按鈕切換為 <code>🖍️ 查看批改結果</code>，點開即可逐題檢視紅筆批改卷。',
      '<strong>獨立學校／家教批改清單</strong>：頂部入口收納學校週考、家教考卷與講義／練習卷的批改紀錄，支援依類型篩選與點開細看。'
    ]
  },
  {
    ver: 'v12.7',
    date: '2026/12/12',
    title: '七科水位／弱點評估預設科目左右同步',
    items: [
      '<strong>左右面板預設對齊</strong>：七科水位頁左側排名第一科與右側預設展開的弱點明細保持一致。',
      '<strong>六日全科隨身卷規範上線</strong>：週末維持每天 3～4 科、兩天走完 7 科，弱項兩天都有且題目零重複，出題前核對每日聯絡簿進度與高頻段考陷阱。'
    ]
  }
];

function enhanceChangelog() {
  const openBtn = document.getElementById('btnOpenChangelog');
  if (openBtn && openBtn.textContent.trim() !== `${APP_VERSION} 改版說明`) {
    openBtn.textContent = `${APP_VERSION} 改版說明`;
  }

  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list) return;

  for (let i = CHANGELOG_ENTRIES.length - 1; i >= 0; i--) {
    const item = CHANGELOG_ENTRIES[i];
    let el = list.querySelector(`[data-cl-ver="${item.ver}"]`);
    if (!el) {
      el = document.createElement('div');
      el.className = 'changelog-entry';
      el.dataset.clVer = item.ver;
      el.innerHTML = `
        <div class="changelog-ver"><span class="code-badge mono">${esc(item.ver)}</span> ${esc(item.date)} — ${esc(item.title)}</div>
        <ul>${item.items.map(li => `<li>${li}</li>`).join('')}</ul>
      `;
    }
    if (list.firstChild !== el) {
      list.insertBefore(el, list.firstChild);
    }
  }
}

document.addEventListener(
  'click',
  ev => {
    if (ev.target?.closest?.('#btnOpenChangelog')) {
      setTimeout(enhanceChangelog, 0);
      setTimeout(enhanceChangelog, 80);
    }
    const pendingTarget = ev.target?.closest?.('[data-open-pending-pocket]');
    if (pendingTarget) {
      const pocketId = pendingTarget.dataset.openPendingPocket;
      if (pocketId) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        openPocketGradedModal(pocketId, true);
      }
      return;
    }
    const target = ev.target?.closest?.('[data-open-graded-pocket], [data-view-pocket-review]');
    if (!target) return;
    const pocketId = target.dataset.openGradedPocket || target.dataset.viewPocketReview;
    if (!pocketId) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    openPocketGradedModal(pocketId, false);
  },
  true
);

window.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && document.getElementById('gpBackdrop')) {
    closeGpModal();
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
    syncCompletedSchoolTasks();
    enhanceChangelog();
  });
}

function bootGradedViewer() {
  scheduleGpEnhance();
  const obs = new MutationObserver(() => scheduleGpEnhance());
  obs.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootGradedViewer);
} else {
  bootGradedViewer();
}
