function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const params = new URLSearchParams(window.location.search);
let currentDate = params.get('date') || '';
let filterSheetId = params.get('id') || 'ALL';
let showAnswerKey = params.get('key') === '1';
let indexData = null;
let bundleData = null;

function pickOptionGridClass(options) {
  const maxLen = Math.max(...(options || []).map(o => String(o).length), 0);
  if (maxLen <= 13) return 'opts-cols-4';
  if (maxLen <= 27) return 'opts-cols-2';
  return 'opts-cols-1';
}

function renderSheet(sheet) {
  const qCount = (sheet.questions || []).length;
  const questionsHtml = (sheet.questions || [])
    .map(q => {
      const gridCls = pickOptionGridClass(q.options);
      const passageHtml = q.passage
        ? `<div class="passage-box">${escapeHtml(q.passage)}</div>`
        : '';
      const optsHtml = (q.options || [])
        .map(opt => `<div>${escapeHtml(opt)}</div>`)
        .join('');
      const keyHtml = showAnswerKey
        ? `<div class="ans-key-hint"><strong>正解：(${escapeHtml(q.answer)})</strong> ｜ 必圈：${escapeHtml((q.mustCircle || []).join('、'))}<br/>${escapeHtml(q.explanation || '')}</div>`
        : '';

      const innerQ = `
          ${passageHtml}
          <div class="q-stem-row">
            <span class="ans-slot">(&nbsp;&nbsp;&nbsp;) ${q.no}.</span>
            <div>
              ${q.tag ? `<span class="q-tag">${escapeHtml(q.tag)}</span>` : ''}
              <span>${escapeHtml(q.stem)}</span>
            </div>
          </div>
          <div class="opts-grid ${q.diagram ? 'opts-cols-2' : gridCls}">${optsHtml}</div>
          ${keyHtml}
      `;

      return `
        <div class="q-item">
          ${
            q.diagram
              ? `<div class="q-with-fig">
                  <div class="q-with-fig-body">${innerQ}</div>
                  <img class="q-fig-img" src="./${escapeHtml(q.diagram)}" alt="題目附圖" />
                </div>`
              : innerQ
          }
        </div>
      `;
    })
    .join('');

  const mw = sheet.microWrite;
  let microHtml = '';
  if (mw && Array.isArray(mw.items) && mw.items.length) {
    const singleCol = mw.items.length === 1;
    const itemsHtml = mw.items
      .map(
        it => `
        <div class="micro-item">
          <span>${escapeHtml(it.label)}</span>
          <span class="micro-line">${showAnswerKey ? `<span class="teacher-only">${escapeHtml(it.answer)}</span>` : ''}</span>
        </div>`
      )
      .join('');
    microHtml = `
      <div class="micro-box">
        <div class="micro-title">
          <span>✍️ ${escapeHtml(mw.title)}</span>
          <span class="mono" style="font-size:9.5px;font-weight:700;">預計作答：${escapeHtml(sheet.estimatedMinutes || 10)} 分鐘</span>
        </div>
        <div class="micro-grid ${singleCol ? 'single-col' : ''}">${itemsHtml}</div>
      </div>
    `;
  }

  return `
    <section class="pocket-sheet" data-sheet-id="${escapeHtml(sheet.id)}">
      <div class="sheet-top">
        <header class="sheet-header">
          <div class="head-left">
            <div class="kicker-row">
              <span class="badge-dark mono">CLASSROOM POCKET · ${escapeHtml(sheet.id)}</span>
              <span class="badge-outline">${escapeHtml(sheet.date)}（週${escapeHtml(sheet.weekday)}）${escapeHtml(sheet.period)}｜${escapeHtml(sheet.classLabel)}</span>
            </div>
            <h1 class="sheet-title">【${escapeHtml(sheet.subject)} ${escapeHtml(sheet.unitCode)}】${escapeHtml(sheet.title)}</h1>
            <div class="sheet-sub">🎯 目標：${escapeHtml(sheet.quizTarget || '')}</div>
          </div>
          <div class="score-box">
            <div class="score-box-head mono">CHECK &amp; SCORE</div>
            <div class="score-box-body">
              <div>□ 已圈題幹證據字</div>
              <div>得分：＿＿＿ / ${qCount} 題</div>
            </div>
          </div>
        </header>

        <div class="rule-banner">
          <div class="rule-line"><strong>★ 課堂動筆規矩：</strong>${escapeHtml(sheet.ruleBanner || '')}</div>
          <div class="rule-line"><strong>★ 回家抵扣獎勵：</strong>${escapeHtml(sheet.deductionRule || '')}</div>
        </div>
      </div>

      <div class="q-list">
        ${questionsHtml}
      </div>

      ${microHtml}

      <footer class="sheet-footer">
        <span>Jasmine 課堂隨身挑戰單 · 一堂課一張 A4（寫完老師課堂指定內容後再拿出來寫）</span>
        <span class="mono">回家拍照上傳選單號：<strong>${escapeHtml(sheet.id)}</strong></span>
      </footer>
    </section>
  `;
}

function renderAll() {
  const root = document.getElementById('sheetsRoot');
  if (!bundleData || !Array.isArray(bundleData.sheets)) {
    root.innerHTML = '<div style="max-width:210mm;margin:24px auto;background:#fff;padding:20px;border:1.5px solid #111;">找不到該日期的隨身挑戰單資料。</div>';
    return;
  }
  const sheets =
    filterSheetId === 'ALL'
      ? bundleData.sheets
      : bundleData.sheets.filter(s => s.id === filterSheetId);

  root.innerHTML = sheets.map(renderSheet).join('');
}

async function loadBundle(dateStr) {
  const bust = Date.now();
  const res = await fetch(`./data/pocket_quizzes/${encodeURIComponent(dateStr)}.json?t=${bust}`, {
    cache: 'no-store'
  });
  if (!res.ok) {
    bundleData = null;
  } else {
    bundleData = await res.json();
  }

  const selSheet = document.getElementById('selSheet');
  if (bundleData && Array.isArray(bundleData.sheets)) {
    const opts = [
      `<option value="ALL" ${filterSheetId === 'ALL' ? 'selected' : ''}>全部課堂單（共 ${bundleData.sheets.length} 張 A4）</option>`,
      ...bundleData.sheets.map(
        s =>
          `<option value="${escapeHtml(s.id)}" ${s.id === filterSheetId ? 'selected' : ''}>${escapeHtml(s.period)} · ${escapeHtml(s.subject)}（${escapeHtml(s.id)}）</option>`
      )
    ];
    selSheet.innerHTML = opts.join('');
  }
  renderAll();
}

async function init() {
  const bust = Date.now();
  const idxRes = await fetch(`./data/pocket_quizzes/index.json?t=${bust}`, { cache: 'no-store' });
  indexData = idxRes.ok ? await idxRes.json() : { availableDates: ['2026-12-08'], latestDate: '2026-12-08' };

  const dates = indexData.availableDates || ['2026-12-08'];
  if (!currentDate || !dates.includes(currentDate)) {
    currentDate = indexData.latestDate || dates[dates.length - 1];
  }

  const selDate = document.getElementById('selDate');
  selDate.innerHTML = dates
    .map(d => `<option value="${escapeHtml(d)}" ${d === currentDate ? 'selected' : ''}>${escapeHtml(d)}</option>`)
    .join('');

  selDate.addEventListener('change', e => {
    currentDate = e.target.value;
    filterSheetId = 'ALL';
    loadBundle(currentDate);
  });

  document.getElementById('selSheet').addEventListener('change', e => {
    filterSheetId = e.target.value;
    renderAll();
  });

  const btnToggleKey = document.getElementById('btnToggleKey');
  btnToggleKey.addEventListener('click', () => {
    showAnswerKey = !showAnswerKey;
    btnToggleKey.textContent = showAnswerKey
      ? '🙈 隱藏解答（回到學生版）'
      : '👁️ 螢幕預覽解答（列印自動隱藏）';
    renderAll();
  });

  document.getElementById('btnPrint').addEventListener('click', () => window.print());

  await loadBundle(currentDate);
}

init();
