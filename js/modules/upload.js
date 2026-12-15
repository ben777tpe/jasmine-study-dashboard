import {
  escapeHtml,
  formatDateLocal,
  getTodayStr,
  getGhConfig,
  saveGhConfig,
  getLocalUploads,
  addLocalUpload,
  computeRollingTasks,
  taskEffectiveStatus,
  pocketEffectiveStatus,
  showToast
} from '../utils.js?v=12.23';

const TYPE_LABELS = {
  homework: '課表講義／習作',
  exam: '學校考卷／練習卷',
  correction: '弱點錯題訂正',
  notes: '課堂筆記／其他練習'
};

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

async function compressImageIfNeeded(file) {
  if (!file.type.startsWith('image/')) {
    return {
      name: file.name,
      mime: file.type || 'application/octet-stream',
      base64: await fileToBase64(file)
    };
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
      resolve({ name: cleanName, mime: 'image/jpeg', base64: dataUrl.split(',')[1] });
    };
    img.onerror = async () => {
      URL.revokeObjectURL(url);
      try {
        resolve({ name: file.name, mime: file.type, base64: await fileToBase64(file) });
      } catch (e) {
        reject(e);
      }
    };
    img.src = url;
  });
}

async function probeRealWritePermission(owner, repo, branch, token) {
  const probeUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/submissions/.perm_probe`;
  const res = await fetch(probeUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: 'probe-write-permission',
      content: '',
      sha: '0000000000000000000000000000000000000000',
      branch: branch || 'main'
    })
  });

  if (res.status === 401) return { ok: false, reason: 'bad_token' };
  if (res.status === 403) return { ok: false, reason: 'read_only' };
  if (res.status === 404) return { ok: false, reason: 'not_found' };
  if (res.status === 422 || res.status === 409 || res.ok) return { ok: true, reason: 'ok' };
  return { ok: false, reason: `http_${res.status}` };
}

export async function resolveWritableConfig(cfg) {
  const cleanToken = String(cfg.token || '').trim();
  const owner = String(cfg.owner || 'ben777tpe').trim();
  const branch = String(cfg.branch || 'main').trim() || 'main';
  const primaryRepo = String(cfg.repo || 'jasmine-study-dashboard').trim();

  const first = await probeRealWritePermission(owner, primaryRepo, branch, cleanToken);
  if (first.reason === 'bad_token') {
    throw new Error('這組 GitHub Token 無效或已過期，請重新產生一組貼上。');
  }
  if (first.ok) {
    return { owner, repo: primaryRepo, branch, token: cleanToken };
  }

  const fallbackRepo =
    primaryRepo === 'jasmine-submissions' ? 'jasmine-study-dashboard' : 'jasmine-submissions';
  const second = await probeRealWritePermission(owner, fallbackRepo, branch, cleanToken);
  if (second.ok) {
    const updated = { owner, repo: fallbackRepo, branch, token: cleanToken };
    saveGhConfig(updated);
    return updated;
  }

  throw new Error(
    '目前這組 Token 只有「唯讀」權限（GitHub 回傳 403）。請點「打開設定」裡的綠色按鈕一鍵產生有寫入權限的新金鑰。'
  );
}

async function githubPutFile(cfg, path, base64Content, message) {
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ message, content: base64Content, branch: cfg.branch || 'main' })
  });
  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `金鑰沒有寫入權限（HTTP ${res.status}）。請在設定點「一鍵前往 GitHub 產生可用金鑰」重新貼上。`
      );
    }
    throw new Error(`GitHub API ${res.status}: ${errText.slice(0, 120)}`);
  }
  return res.json();
}

export function buildUploadDropdownCatalog(data) {
  const todayStr = getTodayStr();
  const localUploads = getLocalUploads();
  const remoteSubs = data.submissions || [];
  const rolling = computeRollingTasks(data.dailyTasks, data.dailyLogs);

  const todayItems = rolling
    .filter(t => t.effectiveDate === todayStr)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map(t => {
      const done = taskEffectiveStatus(t, localUploads, remoteSubs) === 'verified';
      return {
        key: `task:${t.id}`,
        group: 'today',
        subjectId: t.subjectId,
        type: 'homework',
        target: `${t.id} ${t.unitCode || ''} ${t.title}`.replace(/\s+/g, ' ').trim(),
        label: `${done ? '✓ ' : ''}${t.subject}｜${t.title}`
      };
    });

  const upcomingItems = rolling
    .filter(t => t.effectiveDate > todayStr)
    .map(t => ({
      key: `task:${t.id}`,
      group: 'upcoming',
      subjectId: t.subjectId,
      type: 'homework',
      target: `${t.id} ${t.unitCode || ''} ${t.title}`.replace(/\s+/g, ' ').trim(),
      label: `${t.effectiveDate.slice(5).replace('-', '/')} ${t.subject}｜${t.title}`
    }));

  const examItems = (data.practiceExams || []).map(ex => ({
    key: `exam:${ex.id}`,
    group: 'exam',
    subjectId: ex.subjectId,
    type: 'exam',
    target: `${ex.id} ${ex.title}`,
    label: `練習卷 ${ex.id}｜${ex.title}`
  }));

  const pocketItems = (data.pocketQuizzes?.sheets || []).map(s => {
    const st = pocketEffectiveStatus(s, localUploads, remoteSubs);
    const prefix = st === 'verified' ? '✓ ' : st === 'grading' ? '⏳ ' : st === 'retry' ? '! ' : '';
    return {
      key: `pocket:${s.id}`,
      group: 'pocket',
      subjectId: s.subjectId,
      type: 'exam',
      target: `${s.id} ${s.title}`,
      label: `${prefix}${s.date.slice(5).replace('-', '/')} ${s.subject}｜${s.title.replace(/^週[一二三四五]第\d+節・/, '')}`
    };
  });

  return { todayItems, upcomingItems, examItems, pocketItems };
}

export function renderUploadModal(data, state) {
  if (!state.uploadModalOpen) return '';
  const cfg = getGhConfig();
  const ready = Boolean(cfg.token && cfg.owner && cfg.repo);
  const { todayItems, upcomingItems, examItems, pocketItems } = buildUploadDropdownCatalog(data);
  const allCatalog = [...todayItems, ...pocketItems, ...upcomingItems, ...examItems];

  const selectedKey = state.uploadPreset.quickKey || '__custom__';
  const isCustom = selectedKey === '__custom__';
  const matchedItem = allCatalog.find(x => x.key === selectedKey);

  return `
    <div class="modal-backdrop" id="uploadBackdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="上傳作業或考卷照片">
        <div class="modal-head">
          <div class="modal-title">上傳作業或考卷照片</div>
          <button type="button" class="btn btn-subtle btn-sm" id="btnCloseUpload">關閉</button>
        </div>

        <div class="notice-box ${ready ? 'ok' : 'warn'}">
          ${
            ready
              ? `上傳後會先標為 <strong>⏳ AI 批改中</strong> 並歸檔備份，待批改 Agent 驗收通過並回寫後自動亮起 <strong>綠色 ✓</strong> 完成打勾。`
              : `還沒填寫上傳金鑰。請先點 <button type="button" class="btn btn-subtle btn-sm" id="btnJumpSettings" style="margin-left:6px;">設定金鑰</button>`
          }
        </div>

        ${
          state.uploadErrorMsg
            ? `<div class="notice-box warn" style="background:var(--alert-soft);border-color:var(--alert-border);color:var(--alert);line-height:1.55;">
                <strong>無法傳送：</strong>${escapeHtml(state.uploadErrorMsg)}
                <div style="margin-top:8px;">
                  <button type="button" class="btn btn-primary btn-sm" id="btnJumpSettingsFromErr">打開設定換金鑰</button>
                </div>
              </div>`
            : ''
        }

        <form id="uploadForm">
          <div class="field">
            <label for="upQuickSelect">這次要傳什麼？（直接下拉選擇，或選「其他」傳任何考卷／習作）</label>
            <select class="select" id="upQuickSelect">
              ${
                todayItems.length
                  ? `<optgroup label="📍 今日課表項目">
                      ${todayItems
                        .map(
                          it =>
                            `<option value="${escapeHtml(it.key)}" ${it.key === selectedKey ? 'selected' : ''}>${escapeHtml(it.label)}</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
              ${
                pocketItems.length
                  ? `<optgroup label="課堂隨身挑戰單">
                      ${pocketItems
                        .map(
                          it =>
                            `<option value="${escapeHtml(it.key)}" ${it.key === selectedKey ? 'selected' : ''}>${escapeHtml(it.label)}</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
              <optgroup label="➕ 其他考卷／習作／自己多寫的練習">
                <option value="__custom__" ${isCustom ? 'selected' : ''}>➕ 其他（學校小考卷、習作、額外講義或訂正）</option>
              </optgroup>
              ${
                examItems.length
                  ? `<optgroup label="🖨️ 弱點練習卷">
                      ${examItems
                        .map(
                          it =>
                            `<option value="${escapeHtml(it.key)}" ${it.key === selectedKey ? 'selected' : ''}>${escapeHtml(it.label)}</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
              ${
                upcomingItems.length
                  ? `<optgroup label="📅 提前交接下來課表">
                      ${upcomingItems
                        .map(
                          it =>
                            `<option value="${escapeHtml(it.key)}" ${it.key === selectedKey ? 'selected' : ''}>${escapeHtml(it.label)}</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
            </select>
          </div>

          ${
            isCustom
              ? `
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                <div class="field">
                  <label for="upSubject">科目</label>
                  <select class="select" id="upSubject">
                    ${(data.subjects || [])
                      .map(
                        s =>
                          `<option value="${escapeHtml(s.id)}" ${s.id === state.uploadPreset.subjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>

                <div class="field">
                  <label for="upType">類別</label>
                  <select class="select" id="upType">
                    <option value="exam" ${state.uploadPreset.type === 'exam' ? 'selected' : ''}>學校考卷／週考卷</option>
                    <option value="homework" ${state.uploadPreset.type === 'homework' ? 'selected' : ''}>習作／講義練習</option>
                    <option value="correction" ${state.uploadPreset.type === 'correction' ? 'selected' : ''}>錯題重算訂正</option>
                    <option value="notes" ${state.uploadPreset.type === 'notes' ? 'selected' : ''}>課堂筆記／其他</option>
                  </select>
                </div>
              </div>

              <div class="field">
                <label for="upTarget">範圍或名稱（可選填，不填也會自動依日期科目記錄）</label>
                <input class="input" id="upTarget" type="text"
                  placeholder="例如：理化習作 5-2、英文小考卷、成語練習"
                  value="${escapeHtml(state.uploadPreset.target)}" />
              </div>
            `
              : matchedItem
                ? `
                <input type="hidden" id="upSubject" value="${escapeHtml(matchedItem.subjectId)}" />
                <input type="hidden" id="upType" value="${escapeHtml(matchedItem.type)}" />
                <input type="hidden" id="upTarget" value="${escapeHtml(matchedItem.target)}" />
              `
                : ''
          }

          <div class="field">
            <div style="font-weight:600;margin-bottom:6px;font-size:15px;color:var(--ink);">選擇照片或 PDF（可一次選多張）</div>
            <div class="dropzone">
              <div style="font-weight:700;margin-bottom:3px;">點這裡拍照或從相簿選照片</div>
              <div style="font-size:14px;color:var(--ink-muted);">支援手機拍照、相簿多選、JPG、PNG、HEIC、PDF</div>
              <input id="upFiles" class="dropzone-input" type="file" accept="image/*,application/pdf,.pdf" multiple />
            </div>
            <div class="preview-list">
              ${state.selectedFiles
                .map(
                  (f, idx) => `
                  <span class="preview-chip">
                    <span>${escapeHtml(f.name)} #${idx + 1}</span>
                    <button type="button" data-remove-file="${idx}" style="border:none;background:none;cursor:pointer;font-weight:700;color:var(--alert);">✕</button>
                  </span>
                `
                )
                .join('')}
            </div>
          </div>

          <div class="field">
            <label for="upNote">想特別問老師哪一題或備註？（選填）</label>
            <textarea class="textarea" id="upNote" rows="2" placeholder="例如：第 4 題不確定怎麼列式">${escapeHtml(state.uploadPreset.note || '')}</textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn-subtle" id="btnCancelUpload">取消</button>
            <button type="submit" class="btn btn-primary" ${state.isUploading ? 'disabled' : ''}>
              ${state.isUploading ? '傳送中...' : state.selectedFiles.length ? `送出照片（已選 ${state.selectedFiles.length} 張）` : '送出照片'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderSettingsModal(state) {
  if (!state.settingsModalOpen) return '';
  const cfg = getGhConfig();

  return `
    <div class="modal-backdrop" id="settingsBackdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="上傳設定">
        <div class="modal-head">
          <div class="modal-title">GitHub 上傳設定</div>
          <button type="button" class="btn btn-subtle btn-sm" id="btnCloseSettings">關閉</button>
        </div>

        <div class="notice-box ok" style="line-height:1.6;">
          <div style="font-weight:700;margin-bottom:6px;">最快設定方式（已預勾寫入權限）：</div>
          <div>1. 點下方按鈕打開 GitHub，滑到最下面按綠色 <strong>Generate token</strong></div>
          <div>2. 複製產生的 <code class="mono">ghp_...</code> 金鑰貼回下方欄位按儲存即可。</div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
            <a class="btn btn-primary btn-sm"
              href="https://github.com/settings/tokens/new?description=Jasmine-Study-Upload&scopes=repo"
              target="_blank" rel="noopener">
              一鍵前往 GitHub 產生可用金鑰 ↗
            </a>
          </div>
        </div>

        ${
          state.settingsCheckMsg
            ? `<div class="notice-box ${state.settingsCheckOk ? 'ok' : 'warn'}" style="line-height:1.5;">
                ${escapeHtml(state.settingsCheckMsg)}
              </div>`
            : ''
        }

        <form id="settingsForm">
          <div class="field">
            <label for="cfgOwner">GitHub 帳號</label>
            <input class="input mono" id="cfgOwner" type="text" value="${escapeHtml(cfg.owner)}" required />
          </div>
          <div class="field">
            <label for="cfgRepo">儲存庫名稱</label>
            <input class="input mono" id="cfgRepo" type="text" value="${escapeHtml(cfg.repo)}" required />
          </div>
          <div class="field">
            <label for="cfgBranch">分支</label>
            <input class="input mono" id="cfgBranch" type="text" value="${escapeHtml(cfg.branch || 'main')}" required />
          </div>
          <div class="field">
            <label for="cfgToken">Personal Access Token</label>
            <input class="input mono" id="cfgToken" type="password" placeholder="貼上 ghp_... 或 github_pat_..." value="${escapeHtml(cfg.token)}" required />
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-subtle" id="btnTestToken">測試真實寫入權限</button>
            <div style="display:flex;gap:10px;">
              <button type="button" class="btn btn-subtle" id="btnCancelSettings">取消</button>
              <button type="submit" class="btn btn-primary">驗證並儲存</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

export async function submitUploadForm(e, data, state, callbacks) {
  e.preventDefault();
  if (state.isUploading) return;

  const rawCfg = getGhConfig();
  if (!rawCfg.token || !rawCfg.owner || !rawCfg.repo) {
    showToast('請先在設定裡填寫 GitHub Token');
    state.uploadModalOpen = false;
    state.settingsModalOpen = true;
    callbacks.render();
    return;
  }
  if (!state.selectedFiles.length) {
    state.uploadErrorMsg = '請先點上方虛線框，拍照或從相簿選擇照片後再送出。';
    callbacks.render();
    showToast('請先選擇照片或 PDF');
    return;
  }

  const quickKey = document.getElementById('upQuickSelect')?.value || '__custom__';
  const subjectId = document.getElementById('upSubject')?.value || 'science';
  const type = document.getElementById('upType')?.value || 'exam';
  const rawTarget = (document.getElementById('upTarget')?.value || '').trim();
  const note = (document.getElementById('upNote')?.value || '').trim();
  const subj = (data.subjects || []).find(s => s.id === subjectId);
  const subjName = subj ? subj.name : subjectId;

  const now = new Date();
  const dateStr = formatDateLocal(now);
  const autoLabel = `${dateStr.slice(5).replace('-', '/')} ${subjName}・${TYPE_LABELS[type] || '自主練習'}`;
  const target = rawTarget || autoLabel;

  state.isUploading = true;
  state.uploadErrorMsg = '';
  callbacks.render();

  try {
    const cfg = await resolveWritableConfig(rawCfg);

    const stamp = now.toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const rand = Math.random().toString(36).slice(2, 5);
    const subId = `SUB-${stamp}-${rand}-${subjectId}`;
    const uploadedPaths = [];

    for (let i = 0; i < state.selectedFiles.length; i++) {
      const processed = await compressImageIfNeeded(state.selectedFiles[i]);
      const ext = processed.name.includes('.') ? processed.name.split('.').pop().toLowerCase() : 'jpg';
      const filePath = `submissions/${dateStr}/${subId}_${i + 1}.${ext}`;
      await githubPutFile(cfg, filePath, processed.base64, `upload(${subjectId}): ${target} #${i + 1}`);
      uploadedPaths.push(filePath);
    }

    const pocketMatch = quickKey.startsWith('pocket:')
      ? quickKey.slice('pocket:'.length)
      : (target.match(/\b(PK-\d{4}-[A-Z]+)\b/i)?.[1] || '').toUpperCase();

    const manifest = {
      id: subId,
      uploadedAt: now.toISOString(),
      date: dateStr,
      subjectId,
      subjectName: subjName,
      type,
      isCustomExtra: quickKey === '__custom__',
      target,
      ...(pocketMatch ? { pocketId: pocketMatch } : {}),
      note,
      files: uploadedPaths,
      repo: `${cfg.owner}/${cfg.repo}`,
      status: 'uploaded',
      teacherReviewed: false
    };

    await githubPutFile(
      cfg,
      `submissions/${dateStr}/${subId}.json`,
      utf8ToBase64(JSON.stringify(manifest, null, 2)),
      `submission(${subjectId}): ${subId}`
    );

    addLocalUpload(manifest);
    state.isUploading = false;
    state.uploadModalOpen = false;
    state.uploadErrorMsg = '';
    state.selectedFiles = [];

    callbacks.startWatch(subId);
    showToast(`⏳ 已上傳「${target}」（AI 批改中），待批改 Agent 驗收通過後自動亮起綠色 ✓`, 4400);
  } catch (err) {
    state.isUploading = false;
    state.uploadErrorMsg = err.message;
    callbacks.render();
    showToast(err.message, 5000);
  }
}

export async function testOrSaveSettings(e, state, callbacks, shouldCloseOnSuccess = true) {
  if (e) e.preventDefault();
  const owner = document.getElementById('cfgOwner').value.trim();
  const repo = document.getElementById('cfgRepo').value.trim();
  const branch = document.getElementById('cfgBranch').value.trim() || 'main';
  const token = document.getElementById('cfgToken').value.trim();

  state.settingsCheckMsg = '正在實測寫入權限...';
  state.settingsCheckOk = true;
  callbacks.render();

  try {
    const resolved = await resolveWritableConfig({ owner, repo, branch, token });
    saveGhConfig(resolved);
    state.settingsCheckOk = true;
    state.settingsCheckMsg = `✓ 真實寫入權限測試通過！可上傳至 ${resolved.owner}/${resolved.repo}`;

    if (shouldCloseOnSuccess) {
      state.settingsModalOpen = false;
      state.uploadErrorMsg = '';
      showToast(`✓ 金鑰驗證通過`);
    }
    callbacks.render();
  } catch (err) {
    saveGhConfig({ owner, repo, branch, token });
    state.settingsCheckOk = false;
    state.settingsCheckMsg = err.message;
    callbacks.render();
  }
}
