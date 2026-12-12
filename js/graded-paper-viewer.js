const RAW_BASE = 'https://raw.githubusercontent.com/ben777tpe/jasmine-study-dashboard/main';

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
  // 1. Update header version link from v12.4 -> v12.8
  const openBtn = document.getElementById('btnOpenChangelog');
  if (openBtn && openBtn.textContent.trim() !== 'v12.8 改版說明') {
    openBtn.textContent = 'v12.8 改版說明';
  }

  // 2. Ensure v12.7 & v12.8 entries appear at the top of the changelog modal
  const list = document.querySelector('#changelogBackdrop .changelog-list');
  if (!list) return;

  if (!list.querySelector('[data-cl-ver="v12.7"]')) {
    const entry127 = document.createElement('div');
    entry127.className = 'changelog-entry';
    entry127.dataset.clVer = 'v12.7';
    entry127.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">v12.7</span> 2026/12/12 — 七科水位／弱點評估預設科目左右同步</div>
      <ul>
        <li><strong>左右面板預設對齊</strong>：七科水位頁左側排名第一科與右側預設展開的弱點明細保持一致，不再出現左邊第一條是歷史、右邊預設跳理化的落差。</li>
        <li><strong>六日全科隨身卷規範上線</strong>：週末維持每天 3～4 科、兩天走完 7 科，弱項兩天都有且題目零重複，出題前同步核對每日聯絡簿進度與高頻段考陷阱。</li>
      </ul>
    `;
    list.insertBefore(entry127, list.firstChild);
  }

  if (!list.querySelector('[data-cl-ver="v12.8"]')) {
    const entry128 = document.createElement('div');
    entry128.className = 'changelog-entry';
    entry128.dataset.clVer = 'v12.8';
    entry128.innerHTML = `
      <div class="changelog-ver"><span class="code-badge mono">v12.8</span> 2026/12/12 — 老師紅筆批改考卷視圖 ＆ 頂部「功課批改」入口</div>
      <ul>
        <li><strong>老師紅筆批改考卷視圖</strong>：全對卷面自動打上大大的紅筆勾（✓）與印章；有錯題時以紅筆畫叉標記錯因，並在每題下方以紅筆批註「正確方向」，不曝光實拍原圖以保護校名與個資，支援一鍵列印。</li>
        <li><strong>隨身卷按鈕切換</strong>：已批改完成的課堂隨身卷，將「上傳作答」切換為醒目的 <code>🖍️ 查看批改結果</code>，點開即可逐題檢視紅筆批改卷。</li>
        <li><strong>頂部新增「功課批改」按鈕</strong>：位於「上傳考卷」與「設定」中間，獨立收納學校週考、家教考卷與講義／練習卷的批改紀錄，支援依類型篩選與點開細看。</li>
      </ul>
    `;
    list.insertBefore(entry128, list.firstChild);
  } else {
    // Keep v12.8 pinned at the very top even if v12.6 inserts after us
    const e128 = list.querySelector('[data-cl-ver="v12.8"]');
    const e127 = list.querySelector('[data-cl-ver="v12.7"]');
    if (e127 && list.firstChild !== e128 && list.firstChild !== e127) {
      list.insertBefore(e127, list.firstChild);
    }
    if (e128 && list.firstChild !== e128) {
      list.insertBefore(e128, list.firstChild);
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
