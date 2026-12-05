import {
  escapeHtml,
  formatDateLocal,
  getGhConfig,
  saveGhConfig,
  addLocalUpload,
  showToast
} from '../utils.js?v=7.6';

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

async function checkRepoWriteAccess(owner, repo, token) {
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json'
      },
      cache: 'no-store'
    }
  );
  if (res.status === 401) {
    return { ok: false, reason: 'bad_token' };
  }
  if (!res.ok) {
    return { ok: false, reason: 'not_found', status: res.status };
  }
  const info = await res.json();
  const canPush = Boolean(info.permissions && (info.permissions.push || info.permissions.admin));
  return { ok: canPush, reason: canPush ? 'ok' : 'read_only', defaultBranch: info.default_branch || 'main' };
}

/**
 * 檢查目前設定的 repo 是否有寫入權限；
 * 若舊預設值 jasmine-submissions 無權限（404），自動切換測試 jasmine-study-dashboard（已綁定即時批改）。
 */
export async function resolveWritableConfig(cfg) {
  const cleanToken = String(cfg.token || '').trim();
  const owner = String(cfg.owner || 'ben777tpe').trim();
  const primaryRepo = String(cfg.repo || 'jasmine-study-dashboard').trim();

  const first = await checkRepoWriteAccess(owner, primaryRepo, cleanToken);
  if (first.reason === 'bad_token') {
    throw new Error('GitHub 金鑰無效或已過期，請點右上角「設定」重新貼上 Token。');
  }
  if (first.ok) {
    return { ...cfg, owner, repo: primaryRepo, branch: cfg.branch || first.defaultBranch || 'main', token: cleanToken };
  }

  // Try automatic fallback to the sibling repo
  const fallbackRepo =
    primaryRepo === 'jasmine-submissions' ? 'jasmine-study-dashboard' : 'jasmine-submissions';
  const second = await checkRepoWriteAccess(owner, fallbackRepo, cleanToken);
  if (second.ok) {
    const updated = {
      owner,
      repo: fallbackRepo,
      branch: second.defaultBranch || 'main',
      token: cleanToken
    };
    saveGhConfig(updated);
    return updated;
  }

  if (first.reason === 'read_only' || second.reason === 'read_only') {
    throw new Error(
      `這組 Token 只有唯讀權限，無法上傳檔案。請到 GitHub → Fine-grained tokens 編輯此金鑰，將 Repository permissions → Contents 改為「Read and write」。`
    );
  }

  throw new Error(
    `這組 Token 沒有存取 ${primaryRepo} 的權限（GitHub 回傳 404）。請到 GitHub → Fine-grained tokens 確認有勾選「jasmine-study-dashboard」且 Contents 權限設為「Read and write」。`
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
    if (res.status === 404 || res.status === 403) {
      throw new Error(
        `金鑰缺少「Contents: Read and write」寫入權限（HTTP ${res.status}）。請到 GitHub Fine-grained tokens 開啟 Contents 讀寫權限。`
      );
    }
    const errText = await res.text();
    throw new Error(`GitHub API ${res.status}: ${errText.slice(0, 120)}`);
  }
  return res.json();
}

export function renderUploadModal(data, state) {
  if (!state.uploadModalOpen) return '';
  const cfg = getGhConfig();
  const ready = Boolean(cfg.token && cfg.owner && cfg.repo);

  return `
    <div class="modal-backdrop" id="uploadBackdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="傳照片驗收">
        <div class="modal-head">
          <div class="modal-title">傳作業／考卷照片</div>
          <button type="button" class="btn btn-subtle btn-sm" id="btnCloseUpload">關閉</button>
        </div>

        <div class="notice-box ${ready ? 'ok' : 'warn'}">
          ${
            ready
              ? `將傳送至 <strong class="mono">${escapeHtml(cfg.owner)}/${escapeHtml(cfg.repo)}</strong> 批改並更新進度（若原庫無權限會自動切換可用庫）。`
              : `還沒填寫上傳金鑰。請先點 <button type="button" class="btn btn-subtle btn-sm" id="btnJumpSettings" style="margin-left:6px;">設定金鑰</button>`
          }
        </div>

        ${
          state.uploadErrorMsg
            ? `<div class="notice-box warn" style="background:var(--alert-soft);border-color:var(--alert-border);color:var(--alert);line-height:1.55;">
                <strong>無法傳送：</strong>${escapeHtml(state.uploadErrorMsg)}
                <div style="margin-top:8px;">
                  <button type="button" class="btn btn-subtle btn-sm" id="btnJumpSettingsFromErr">打開設定檢查</button>
                </div>
              </div>`
            : ''
        }

        <form id="uploadForm">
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
            <label for="upType">類型</label>
            <select class="select" id="upType">
              <option value="homework" ${state.uploadPreset.type === 'homework' ? 'selected' : ''}>今日課表講義頁數</option>
              <option value="exam" ${state.uploadPreset.type === 'exam' ? 'selected' : ''}>學校考卷／練習卷</option>
              <option value="correction" ${state.uploadPreset.type === 'correction' ? 'selected' : ''}>弱點錯題重算</option>
              <option value="notes" ${state.uploadPreset.type === 'notes' ? 'selected' : ''}>講義範圍／課堂筆記</option>
            </select>
          </div>

          <div class="field">
            <label for="upTarget">頁碼或考卷名稱</label>
            <input class="input" id="upTarget" type="text"
              placeholder="例如：寰宇 p.215 溫標重算 或 國文 L7 注釋默寫"
              value="${escapeHtml(state.uploadPreset.target)}" required />
          </div>

          <div class="field">
            <label for="upFiles">選擇照片或 PDF（可多張）</label>
            <label class="dropzone" for="upFiles">
              <div style="font-weight:700;margin-bottom:3px;">點這裡直接拍照或選照片</div>
              <div style="font-size:14px;color:var(--ink-muted);">支援手機拍照、JPG、PNG、HEIC、PDF</div>
              <input id="upFiles" type="file" accept="image/*,.pdf" multiple style="display:none;" />
            </label>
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
            <label for="upNote">哪一題卡住？（選填）</label>
            <textarea class="textarea" id="upNote" rows="2" placeholder="例如：第 4 題不確定怎麼列式"></textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn-subtle" id="btnCancelUpload">取消</button>
            <button type="submit" class="btn btn-primary" ${state.isUploading ? 'disabled' : ''}>
              ${state.isUploading ? '傳送中...' : '送出照片'}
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

        <div class="notice-box ok" style="line-height:1.55;">
          <strong>即時批改預設庫：</strong><code class="mono">jasmine-study-dashboard</code>（已設定好 AI 批改金鑰）。<br/>
          請確認 GitHub Fine-Grained Token 有勾選該儲存庫，且 <strong>Repository permissions → Contents</strong> 設為 <strong>Read and write</strong>。
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-subtle btn-sm" data-repo-preset="jasmine-study-dashboard">選即時批改庫 jasmine-study-dashboard</button>
          <button type="button" class="btn btn-subtle btn-sm" data-repo-preset="jasmine-submissions">選私有收件庫 jasmine-submissions</button>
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
            <label for="cfgToken">Fine-Grained Personal Access Token</label>
            <input class="input mono" id="cfgToken" type="password" placeholder="github_pat_... 或 ghp_..." value="${escapeHtml(cfg.token)}" required />
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-subtle" id="btnTestToken">測試連線權限</button>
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
    showToast('請先選擇照片或 PDF');
    return;
  }

  const subjectId = document.getElementById('upSubject').value;
  const type = document.getElementById('upType').value;
  const target = document.getElementById('upTarget').value.trim();
  const note = document.getElementById('upNote').value.trim();
  const subj = (data.subjects || []).find(s => s.id === subjectId);

  state.isUploading = true;
  state.uploadErrorMsg = '';
  callbacks.render();

  try {
    const cfg = await resolveWritableConfig(rawCfg);

    const now = new Date();
    const dateStr = formatDateLocal(now);
    const stamp = now.toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const rand = Math.random().toString(36).slice(2, 5);
    const subId = `SUB-${stamp}-${rand}-${subjectId}`;
    const uploadedPaths = [];

    for (let i = 0; i < state.selectedFiles.length; i++) {
      const processed = await compressImageIfNeeded(state.selectedFiles[i]);
      const ext = processed.name.includes('.') ? processed.name.split('.').pop().toLowerCase() : 'jpg';
      const filePath = `submissions/${dateStr}/${subId}_${i + 1}.${ext}`;
      await githubPutFile(cfg, filePath, processed.base64, `upload(${subjectId}): ${target || type} #${i + 1}`);
      uploadedPaths.push(filePath);
    }

    const manifest = {
      id: subId,
      uploadedAt: now.toISOString(),
      date: dateStr,
      subjectId,
      subjectName: subj ? subj.name : subjectId,
      type,
      target: target || '未填寫頁碼',
      note,
      files: uploadedPaths,
      repo: `${cfg.owner}/${cfg.repo}`,
      status: 'pending_review'
    };

    await githubPutFile(
      cfg,
      `submissions/${dateStr}/${subId}.json`,
      utf8ToBase64(JSON.stringify(manifest, null, 2)),
      `trigger-ai-grade(${subjectId}): ${subId}`
    );

    addLocalUpload(manifest);
    state.isUploading = false;
    state.uploadModalOpen = false;
    state.uploadErrorMsg = '';
    state.selectedFiles = [];

    if (cfg.repo === 'jasmine-study-dashboard') {
      callbacks.startWatch(subId);
    } else {
      callbacks.render();
    }
    showToast(`✓ 已送出 ${uploadedPaths.length} 張照片至 ${cfg.repo} 開始批改`, 4200);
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

  state.settingsCheckMsg = '正在檢查 GitHub 金鑰權限...';
  state.settingsCheckOk = true;
  callbacks.render();

  try {
    const resolved = await resolveWritableConfig({ owner, repo, branch, token });
    saveGhConfig(resolved);
    const switchedNote =
      resolved.repo !== repo ? `（原 ${repo} 無權限，已自動切換為 ${resolved.repo}）` : '';
    state.settingsCheckOk = true;
    state.settingsCheckMsg = `✓ 連線成功！可寫入 ${resolved.owner}/${resolved.repo}${switchedNote}`;

    if (shouldCloseOnSuccess) {
      state.settingsModalOpen = false;
      state.uploadErrorMsg = '';
      showToast(`✓ 設定完成（將上傳至 ${resolved.repo}）`);
    }
    callbacks.render();
  } catch (err) {
    saveGhConfig({ owner, repo, branch, token });
    state.settingsCheckOk = false;
    state.settingsCheckMsg = err.message;
    callbacks.render();
  }
}
