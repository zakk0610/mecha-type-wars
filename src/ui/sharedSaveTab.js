// Shared Save tab UI, reset confirmation modal, cloud save + invite panel,
// and first-gesture audio unlock used by both Classic (main.js) and PvZ (mainPvz.js).

import { uiIcon, splitLeadingIcon } from './icons.js';
import { showInfoModal } from './infoModal.js';
import { openModal, escapeHtml } from './sharedModal.js';
import { refreshHoverTooltipIfActive } from './hoverTooltip.js';
import { expForNextLevel } from '../engine/saveCodec.js';
import {
  CLOUD_INVITE_UNLOCK_LEVEL,
  CLOUD_INVITE_QUOTA,
  CLOUD_MAX_ACTIVE_INVITES,
  getCloudAvailability,
  loadCloudSession,
  registerCloudAccount,
  loginCloudAccount,
  pullCloudSave,
  listMyInvites,
  createInviteCode,
  logoutCloudAccount,
} from '../engine/cloudSave.js';

const RESET_MODAL_ID = 'reset-confirm-modal';
const LOGOUT_FALLBACK_MODAL_ID = 'cloud-logout-confirm-modal';

// Ephemeral UI state preserved across Save tab re-renders
let cloudFormMode = 'login'; // 'login' | 'register'
let cloudDraftHandle = '';
let cloudDraftInvite = '';
let cloudDraftShared = false;
let cloudBusy = false;
let cloudMessage = '';
let cloudMessageTone = 'ok'; // 'ok' | 'warn'
let cachedInviteState = null; // { uid, fetchedAt, data }
let inviteLoadingUid = '';

const STATUS_BADGE_MAP = {
  synced: { label: '已同步', cls: 'is-synced' },
  syncing: { label: '同步中…', cls: 'is-syncing' },
  pending: { label: '待同步', cls: 'is-pending' },
  offline: { label: '離線', cls: 'is-offline' },
  conflict: { label: '待選擇', cls: 'is-conflict' },
  idle: { label: '未登入', cls: 'is-idle' },
};

/**
 * Unlocks Web Audio on the first user gesture and removes all 3 listeners immediately
 * so no dangling listeners remain after unlock.
 */
export function bindFirstGestureAudioUnlock({ sound, getSave, isInBattle }) {
  if (typeof window === 'undefined') return () => {};
  let unlocked = false;
  const events = ['pointerdown', 'keydown', 'touchstart'];

  const cleanup = () => {
    for (const ev of events) {
      window.removeEventListener(ev, onFirstGesture);
    }
  };

  const onFirstGesture = () => {
    if (unlocked) return;
    unlocked = true;
    cleanup();
    sound.unlockAudio();
    const save = getSave();
    if (!isInBattle() && !save.settings.muted && save.settings.bgm) {
      sound.startBgm('lobby', 'lobby');
    }
  };

  for (const ev of events) {
    window.addEventListener(ev, onFirstGesture, { passive: true });
  }
  return cleanup;
}

export function showResetConfirmModal({
  resetSave,
  sound,
  onSaveChange,
  onNoticeChange,
  onAfterReset,
  renderHome,
}) {
  const handle = openModal({
    id: RESET_MODAL_ID,
    html: `
      <div class="modal-card modal-danger" role="dialog" aria-modal="true" aria-labelledby="reset-modal-title">
        <h2 id="reset-modal-title" class="ui-inline ui-inline-center" style="color:#f87171;">${uiIcon('warn', { size: 22 })}<span>要重新開始嗎？</span></h2>
        <p class="modal-desc">等級、金幣、機甲與關卡都會清空，建議先複製存檔代碼備份。</p>
        <div class="modal-actions">
          <button class="btn-ghost" id="btn-cancel-reset">取消</button>
          <button class="btn-danger ui-inline" id="btn-confirm-reset">${uiIcon('trash', { size: 16 })}<span>確定重新開始</span></button>
        </div>
      </div>
    `,
  });
  if (!handle) return;

  const { modal, close } = handle;
  modal.querySelector('#btn-cancel-reset').onclick = close;
  modal.querySelector('#btn-confirm-reset').onclick = () => {
    close();
    const nextSave = resetSave();
    onSaveChange(nextSave);
    sound.setMuted(nextSave.settings.muted);
    sound.setBgmEnabled(nextSave.settings.bgm);
    sound.ttsEnabled = nextSave.settings.tts;
    if (nextSave.settings.bgm && !nextSave.settings.muted) {
      sound.startBgm('lobby', 'lobby');
    }
    if (typeof onAfterReset === 'function') {
      onAfterReset(nextSave);
    }
    onNoticeChange('✅ 已重新開始遊戲');
    renderHome();
  };
}

function showForceLogoutModal({ reason, onConfirmLogout }) {
  const handle = openModal({
    id: LOGOUT_FALLBACK_MODAL_ID,
    html: `
      <div class="modal-card modal-danger" role="dialog" aria-modal="true" aria-labelledby="logout-modal-title">
        <h2 id="logout-modal-title" class="ui-inline ui-inline-center" style="color:#fbbf24;">${uiIcon('warn', { size: 22 })}<span>雲端尚未存好</span></h2>
        <p class="modal-desc">${escapeHtml(reason)}。確定直接登出並清空這台電腦的進度嗎？</p>
        <div class="modal-actions">
          <button class="btn-ghost" id="btn-cancel-logout">先留下</button>
          <button class="btn-danger ui-inline" id="btn-force-logout">${uiIcon('logout', { size: 16 })}<span>仍要登出</span></button>
        </div>
      </div>
    `,
  });
  if (!handle) return;
  const { modal, close } = handle;
  modal.querySelector('#btn-cancel-logout').onclick = close;
  modal.querySelector('#btn-force-logout').onclick = () => {
    close();
    onConfirmLogout();
  };
}

function formatShortTime(isoStr) {
  if (!isoStr) return '';
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

function renderCloudPanelHtml({ save, cloud }) {
  const avail = getCloudAvailability();
  if (!avail.available) {
    return `
      <div class="panel cloud-panel">
        <div class="panel-header" style="margin-bottom:8px;">
          <span class="panel-title-wrap">
            <h3 class="panel-title ui-inline">${uiIcon('cloud', { size: 20 })}<span>雲端存檔</span></h3>
            <button type="button" class="help-btn help-btn-sm" id="btn-cloud-help" aria-label="雲端存檔說明">?</button>
          </span>
          <span class="cloud-status-pill is-offline">${escapeHtml(avail.label)}</span>
        </div>
        <div class="cloud-muted-note">這台裝置仍會自動保存進度，下方存檔代碼也能跨裝置使用。</div>
      </div>
    `;
  }

  const session = loadCloudSession();
  const statusKey = cloud.cloudSync?.getStatus?.() || (session ? 'synced' : 'idle');
  const badge = STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.idle;
  const msgHtml = cloudMessage
    ? `<div class="save-notice cloud-msg ${cloudMessageTone === 'warn' ? 'is-warn' : ''}">${escapeHtml(cloudMessage)}</div>`
    : '';

  if (!session) {
    const isReg = cloudFormMode === 'register';
    return `
      <div class="panel cloud-panel">
        <div class="panel-header" style="margin-bottom:10px;">
          <span class="panel-title-wrap">
            <h3 class="panel-title ui-inline">${uiIcon('cloud', { size: 20 })}<span>雲端存檔</span></h3>
            <button type="button" class="help-btn help-btn-sm" id="btn-cloud-help" aria-label="雲端存檔說明">?</button>
          </span>
        </div>
        <div class="cloud-mode-tabs" role="tablist">
          <button type="button" class="cloud-mode-btn ${!isReg ? 'active' : ''}" id="btn-cloud-tab-login" role="tab" aria-selected="${!isReg}">登入讀取</button>
          <button type="button" class="cloud-mode-btn ${isReg ? 'active' : ''}" id="btn-cloud-tab-register" role="tab" aria-selected="${isReg}">建立新雲端檔</button>
        </div>
        <div class="cloud-form-grid">
          <label class="cloud-field">
            <span>機師代號（2–12 字）</span>
            <input class="cloud-input" id="cloud-handle" type="text" maxlength="12" autocomplete="off" placeholder="例如：小宇77" value="${escapeHtml(cloudDraftHandle)}" ${cloudBusy ? 'disabled' : ''} />
          </label>
          <label class="cloud-field">
            <span>數字暗號（4–12 碼）</span>
            <input class="cloud-input" id="cloud-pin" type="password" inputmode="numeric" maxlength="12" autocomplete="off" placeholder="至少 4 個數字" ${cloudBusy ? 'disabled' : ''} />
          </label>
          ${isReg ? `
          <label class="cloud-field cloud-field-full">
            <span>邀請碼</span>
            <input class="cloud-input cloud-input-code" id="cloud-invite" type="text" maxlength="12" autocomplete="off" placeholder="例如：K7M-9P2" value="${escapeHtml(cloudDraftInvite)}" ${cloudBusy ? 'disabled' : ''} />
          </label>
          ` : ''}
        </div>
        <label class="cloud-check-row">
          <input type="checkbox" id="cloud-shared-check" ${cloudDraftShared ? 'checked' : ''} ${cloudBusy ? 'disabled' : ''} />
          <span>這是共用電腦（關掉分頁就登出）</span>
        </label>
        <div class="cloud-actions">
          <button type="button" class="btn-primary ui-inline" id="btn-cloud-submit" ${cloudBusy ? 'disabled' : ''}>
            ${uiIcon('cloud', { size: 16 })}
            <span>${cloudBusy ? '處理中…' : (isReg ? '建立並存到雲端' : '登入讀取進度')}</span>
          </button>
        </div>
        ${msgHtml}
      </div>
    `;
  }

  const lastSyncIso = session.lastSyncedAt?.[cloud.mode];
  const lastSyncText = lastSyncIso ? `上次同步：${formatShortTime(lastSyncIso)}` : '';
  const invData = cachedInviteState && cachedInviteState.uid === session.uid ? cachedInviteState.data : null;
  const maxLv = Math.max(Number(save.level) || 1, Number(session.profile?.maxLevel) || 1);
  const isAdmin = Boolean(session.profile?.isAdmin || invData?.isAdmin);
  const inviteUnlocked = maxLv >= CLOUD_INVITE_UNLOCK_LEVEL || isAdmin;
  const quota = invData?.inviteQuota ?? session.profile?.inviteQuota ?? CLOUD_INVITE_QUOTA;
  const created = invData?.invitesCreated ?? session.profile?.invitesCreated ?? 0;
  const remaining = Math.max(0, quota - created);
  const unusedList = invData?.unused || [];
  const canGenerate = inviteUnlocked && remaining > 0 && unusedList.length < CLOUD_MAX_ACTIVE_INVITES && !cloudBusy;

  const inviteChipsHtml = unusedList.length > 0
    ? unusedList.slice(0, CLOUD_MAX_ACTIVE_INVITES).map((item) => `
      <div class="cloud-invite-chip">
        <span class="cloud-invite-code">${escapeHtml(item.formattedCode)}</span>
        <button type="button" class="btn-ghost cloud-copy-invite" data-copy-invite="${escapeHtml(item.formattedCode)}">複製</button>
      </div>
    `).join('')
    : '<div class="cloud-muted-note">目前沒有未領用的邀請碼</div>';

  return `
    <div class="panel cloud-panel">
      <div class="panel-header" style="margin-bottom:10px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('cloud', { size: 20 })}<span>雲端存檔</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-cloud-help" aria-label="雲端存檔說明">?</button>
        </span>
        <span class="cloud-status-pill ${badge.cls}" id="cloud-status-pill">${escapeHtml(badge.label)}</span>
      </div>
      <div class="cloud-status-bar">
        <div class="cloud-account-info">
          <span class="cloud-handle-badge ui-inline">${uiIcon('pilot', { size: 16 })}<span>${escapeHtml(session.handle)}</span></span>
          ${session.sharedDevice ? '<span class="cloud-shared-tag">共用電腦</span>' : ''}
        </div>
        ${lastSyncText ? `<div class="cloud-sync-time">${escapeHtml(lastSyncText)}</div>` : ''}
      </div>
      <div class="cloud-actions">
        <button type="button" class="btn-primary ui-inline" id="btn-cloud-push" ${cloudBusy ? 'disabled' : ''}>${uiIcon('export_up', { size: 16 })}<span>存檔</span></button>
        <button type="button" class="btn-gold ui-inline" id="btn-cloud-pull" ${cloudBusy ? 'disabled' : ''}>${uiIcon('import_down', { size: 16 })}<span>讀取</span></button>
        <button type="button" class="btn-danger ui-inline" id="btn-cloud-logout" ${cloudBusy ? 'disabled' : ''}>${uiIcon('logout', { size: 16 })}<span>存檔登出</span></button>
      </div>
      ${msgHtml}
      <div class="cloud-invite-box">
        <div class="panel-header" style="margin-bottom:6px;">
          <span class="ui-inline" style="font-size:13px;font-weight:700;">${uiIcon('ticket', { size: 16 })}<span>邀請好友</span></span>
          ${inviteUnlocked ? `<span class="cloud-quota-text">剩餘 ${remaining} / ${quota} 次</span>` : ''}
        </div>
        ${inviteUnlocked ? `
          <div class="cloud-invite-actions">
            <button type="button" class="btn-ghost ui-inline" id="btn-cloud-gen-invite" ${canGenerate ? '' : 'disabled'}>${uiIcon('ticket', { size: 15 })}<span>產生邀請碼</span></button>
            <span class="cloud-muted-note">最多同時留 ${CLOUD_MAX_ACTIVE_INVITES} 組未領用</span>
          </div>
          <div class="cloud-invite-list">${inviteChipsHtml}</div>
        ` : `
          <div class="cloud-muted-note">機師達 ${CLOUD_INVITE_UNLOCK_LEVEL} 級就能產生邀請碼（目前 ${save.level} 級）</div>
        `}
      </div>
    </div>
  `;
}

export function renderSaveTab(container, {
  save,
  saveNotice,
  exportSaveCode,
  importSaveCode,
  resetSave,
  sound,
  onSaveChange,
  onNoticeChange,
  onAfterReset,
  renderHome,
  cloud = null,
}) {
  const code = exportSaveCode(save);
  const parsedNotice = saveNotice ? splitLeadingIcon(saveNotice) : null;
  const cloudHtml = cloud ? renderCloudPanelHtml({ save, cloud }) : '';

  container.innerHTML = `
    ${cloudHtml}
    <div class="panel">
      <div class="panel-header" style="margin-bottom:10px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('save', { size: 20 })}<span>存檔代碼</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-save-help" aria-label="存檔說明">?</button>
        </span>
      </div>
      <div style="margin-bottom:10px;">
        <div class="ui-inline" style="font-size:13px;font-weight:700;margin-bottom:4px;">${uiIcon('export_up', { size: 15 })}<span>匯出</span></div>
        <textarea class="save-box" id="export-box" readonly>${code}</textarea>
        <button class="btn-primary ui-inline" id="btn-copy-save" style="margin-top:6px;">${uiIcon('copy', { size: 16 })}<span>複製</span></button>
      </div>
      <hr style="border-color:#334155;margin:14px 0;" />
      <div>
        <div class="ui-inline" style="font-size:13px;font-weight:700;margin-bottom:4px;">${uiIcon('import_down', { size: 15 })}<span>匯入</span></div>
        <textarea class="save-box" id="import-box" placeholder="貼上存檔代碼"></textarea>
        <button class="btn-gold ui-inline" id="btn-import-save" style="margin-top:6px;">${uiIcon('check', { size: 16 })}<span>匯入</span></button>
      </div>
      ${parsedNotice ? `<div class="save-notice ui-inline">${parsedNotice.iconKey ? uiIcon(parsedNotice.iconKey, { size: 15 }) : ''}<span>${parsedNotice.text}</span></div>` : ''}
    </div>

    <div class="panel panel-danger">
      <div class="panel-header" style="margin-bottom:0;">
        <h3 class="panel-title danger-title ui-inline">${uiIcon('warn', { size: 20 })}<span>清空進度</span></h3>
        <button class="btn-danger ui-inline" id="btn-reset-save">${uiIcon('trash', { size: 16 })}<span>重新開始</span></button>
      </div>
    </div>
  `;

  if (cloud) {
    bindCloudHandlers({ save, cloud, resetSave, sound, onSaveChange, onAfterReset, renderHome });
  }

  document.getElementById('btn-save-help').onclick = () => {
    showInfoModal({
      title: '💾 存檔說明',
      accent: '#38bdf8',
      summary: '這台裝置會自動保存遊戲進度，不用每次手動存檔。',
      items: [
        { label: '跨裝置接續遊玩', text: '先按「複製」保存代碼，再到新裝置貼上並按「匯入」就能接續遊玩。', state: 'accent' },
      ],
    });
  };

  document.getElementById('btn-copy-save').onclick = () => {
    const box = document.getElementById('export-box');
    box.select();
    navigator.clipboard?.writeText(box.value).catch(() => {});
    onNoticeChange('✅ 已複製存檔代碼！');
    renderHome();
  };

  document.getElementById('btn-import-save').onclick = () => {
    const raw = document.getElementById('import-box').value;
    try {
      const nextSave = importSaveCode(raw);
      onSaveChange(nextSave);
      sound.setMuted(nextSave.settings.muted);
      sound.setBgmEnabled(nextSave.settings.bgm);
      sound.ttsEnabled = nextSave.settings.tts;
      if (cloud?.cloudSync) {
        cloud.cloudSync.markDirtyAndSchedule(nextSave, { immediate: false });
      }
      onNoticeChange('✅ 存檔匯入成功！');
      renderHome();
    } catch (err) {
      onNoticeChange('⚠️ 匯入失敗：' + err.message);
      renderHome();
    }
  };

  document.getElementById('btn-reset-save').onclick = () => {
    showResetConfirmModal({
      resetSave,
      sound,
      onSaveChange,
      onNoticeChange,
      onAfterReset,
      renderHome,
    });
  };
}

export function buildTopbarPilotTooltip({
  save,
  session = null,
  status = '',
  mode = 'classic',
  cloudAvailable = false,
} = {}) {
  const level = Math.max(1, Math.floor(Number(save?.level) || 1));
  const exp = Math.max(0, Math.floor(Number(save?.exp) || 0));
  const remaining = Math.max(1, expForNextLevel(level) - exp);
  const nextLine = `再 ${remaining} 點升到 ${level + 1} 級`;

  if (cloudAvailable && session?.handle) {
    const statusKey = status || 'synced';
    const badge = STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.synced;
    const syncTime = formatShortTime(session.lastSyncedAt?.[mode]);
    const headerLine = `${session.handle}・${badge.label}${syncTime ? `（${syncTime}）` : ''}`;
    const lines = [headerLine, nextLine];
    if (session.sharedDevice) {
      lines.push('共用電腦（關分頁登出）');
    }
    return lines.join('\n');
  }
  return nextLine;
}

export function renderTopbarPilotPillHtml({
  save,
  badgeIcon = 'pilot',
  mode = 'classic',
  cloudStatus,
  cloudAvailable,
  session,
} = {}) {
  const avail = cloudAvailable !== undefined
    ? { available: Boolean(cloudAvailable) }
    : getCloudAvailability();
  const activeSession = session !== undefined
    ? session
    : (avail.available ? loadCloudSession() : null);
  const statusKey = cloudStatus || (activeSession ? 'synced' : 'idle');
  const level = Math.max(1, Math.floor(Number(save?.level) || 1));
  const tip = buildTopbarPilotTooltip({
    save,
    session: activeSession,
    status: statusKey,
    mode,
    cloudAvailable: avail.available,
  });
  const tipAttr = escapeHtml(tip).replace(/\n/g, '&#10;');

  if (avail.available && activeSession?.handle) {
    const badge = STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.synced;
    return `<span class="pill pill-lv has-cloud-handle" id="topbar-pilot-pill" data-tip="${tipAttr}">${uiIcon(badgeIcon, { size: 16 })}<span class="pilot-sync-dot ${badge.cls}" id="topbar-cloud-dot" aria-hidden="true"></span><span class="pilot-handle-text">${escapeHtml(activeSession.handle)}</span><span class="pilot-lv-sep" aria-hidden="true">·</span><span class="pilot-lv-text">${level} 級</span></span>`;
  }
  return `<span class="pill pill-lv" id="topbar-pilot-pill" data-tip="${tipAttr}">${uiIcon(badgeIcon, { size: 16 })}<span class="pilot-lv-text">${level} 級</span></span>`;
}

export function updateTopbarPilotCloudStatus({ status, save, mode = 'classic' } = {}) {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('topbar-pilot-pill');
  if (!pill) return;
  const avail = getCloudAvailability();
  const session = avail.available ? loadCloudSession() : null;
  const dot = document.getElementById('topbar-cloud-dot');
  if (dot && avail.available && session?.handle) {
    const badge = STATUS_BADGE_MAP[status || 'synced'] || STATUS_BADGE_MAP.synced;
    dot.className = `pilot-sync-dot ${badge.cls}`;
  }
  const tip = buildTopbarPilotTooltip({
    save,
    session,
    status,
    mode,
    cloudAvailable: avail.available,
  });
  pill.setAttribute('data-tip', tip);
  refreshHoverTooltipIfActive(pill);
}

export function updateCloudStatusPill(status) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('cloud-status-pill');
  if (!el) return;
  const badge = STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.idle;
  el.textContent = badge.label;
  el.className = `cloud-status-pill ${badge.cls}`;
}

function setCloudMsg(msg, tone = 'ok') {
  cloudMessage = msg;
  cloudMessageTone = tone;
}

function applyRemoteAndNotify({ cloud, remoteSave, msg }) {
  const nextSave = cloud.importSaveObject(remoteSave);
  cloud.applySave(nextSave);
  setCloudMsg(msg, 'ok');
}

function completeLogoutClear({ resetSave, sound, onSaveChange, onAfterReset, renderHome }) {
  cachedInviteState = null;
  cloudDraftHandle = '';
  cloudDraftInvite = '';
  const nextSave = resetSave();
  onSaveChange(nextSave);
  sound.setMuted(nextSave.settings.muted);
  sound.setBgmEnabled(nextSave.settings.bgm);
  sound.ttsEnabled = nextSave.settings.tts;
  if (nextSave.settings.bgm && !nextSave.settings.muted) {
    sound.startBgm('lobby', 'lobby');
  }
  if (typeof onAfterReset === 'function') {
    onAfterReset(nextSave);
  }
  setCloudMsg('已存檔並登出，這台電腦的進度已清空', 'ok');
  renderHome();
}

function bindCloudHandlers({ save, cloud, resetSave, sound, onSaveChange, onAfterReset, renderHome }) {
  const helpBtn = document.getElementById('btn-cloud-help');
  if (helpBtn) {
    helpBtn.onclick = () => {
      showInfoModal({
        title: '☁️ 雲端存檔說明',
        accent: '#38bdf8',
        summary: '換電腦或平板都能用同一組代號與數字暗號接續遊玩，不用輸入信箱。',
        items: [
          { label: '共用電腦保護', text: '共用電腦請勾選「關掉分頁就登出」，離開前按「存檔登出」會先存好再清空這台資料。', state: 'accent' },
          { label: '經典與守城共用', text: '同組代號會同時保存經典模式與守城模式兩邊的進度。', state: 'ok' },
          { label: '邀請好友', text: `機師達 ${CLOUD_INVITE_UNLOCK_LEVEL} 級就能產生邀請碼，每組碼限用 1 次。`, state: 'gold' },
        ],
      });
    };
  }

  const avail = getCloudAvailability();
  if (!avail.available) return;

  const session = loadCloudSession();
  if (!session) {
    const loginTab = document.getElementById('btn-cloud-tab-login');
    const regTab = document.getElementById('btn-cloud-tab-register');
    const handleEl = document.getElementById('cloud-handle');
    const pinEl = document.getElementById('cloud-pin');
    const inviteEl = document.getElementById('cloud-invite');
    const sharedEl = document.getElementById('cloud-shared-check');
    const submitBtn = document.getElementById('btn-cloud-submit');

    const syncDraft = () => {
      if (handleEl) cloudDraftHandle = handleEl.value;
      if (inviteEl) cloudDraftInvite = inviteEl.value;
      if (sharedEl) cloudDraftShared = Boolean(sharedEl.checked);
    };

    if (loginTab) {
      loginTab.onclick = () => {
        syncDraft();
        cloudFormMode = 'login';
        setCloudMsg('');
        renderHome();
      };
    }
    if (regTab) {
      regTab.onclick = () => {
        syncDraft();
        cloudFormMode = 'register';
        setCloudMsg('');
        renderHome();
      };
    }
    if (submitBtn) {
      submitBtn.onclick = async () => {
        syncDraft();
        const pin = pinEl?.value || '';
        cloudBusy = true;
        setCloudMsg('');
        renderHome();
        try {
          if (cloudFormMode === 'register') {
            await registerCloudAccount({
              handle: cloudDraftHandle,
              pin,
              inviteCode: cloudDraftInvite,
              mode: cloud.mode,
              save,
              sharedDevice: cloudDraftShared,
            });
            cachedInviteState = null;
            cloud.cloudSync?.setStatus?.('synced');
            setCloudMsg('已建立雲端存檔並上傳目前進度', 'ok');
          } else {
            const res = await loginCloudAccount({
              handle: cloudDraftHandle,
              pin,
              mode: cloud.mode,
              localSave: save,
              sharedDevice: cloudDraftShared,
            });
            cachedInviteState = null;
            if (res.action === 'auto_pull') {
              cloud.cloudSync?.setStatus?.('synced');
              applyRemoteAndNotify({ cloud, remoteSave: res.remoteSave, msg: '已登入並載入雲端進度' });
            } else if (res.action === 'conflict') {
              cloud.cloudSync?.setStatus?.('conflict');
              setCloudMsg('找到兩份不同進度，請選擇要保留哪一份', 'warn');
              cloudBusy = false;
              renderHome();
              cloud.onCloudConflict(res);
              return;
            } else if (res.action === 'pushed_initial') {
              cloud.cloudSync?.setStatus?.('synced');
              setCloudMsg('已登入並把目前進度存到雲端', 'ok');
            } else {
              cloud.cloudSync?.setStatus?.('synced');
              setCloudMsg('已登入，目前與雲端進度相同', 'ok');
            }
          }
        } catch (err) {
          setCloudMsg(err?.message || '操作失敗，請稍後再試', 'warn');
        } finally {
          cloudBusy = false;
          renderHome();
        }
      };
    }
    return;
  }

  // Logged-in handlers
  const pushBtn = document.getElementById('btn-cloud-push');
  if (pushBtn) {
    pushBtn.onclick = async () => {
      cloudBusy = true;
      setCloudMsg('');
      renderHome();
      try {
        const res = await cloud.cloudSync.syncNow(save);
        if (res.status === 'saved') {
          setCloudMsg('已存到雲端', 'ok');
        } else if (res.status === 'conflict') {
          setCloudMsg('雲端有較新進度，請選擇要保留哪一份', 'warn');
        } else {
          setCloudMsg(res.error || '上傳失敗，請稍後再試', 'warn');
        }
      } finally {
        cloudBusy = false;
        renderHome();
      }
    };
  }

  const pullBtn = document.getElementById('btn-cloud-pull');
  if (pullBtn) {
    pullBtn.onclick = async () => {
      cloudBusy = true;
      setCloudMsg('');
      renderHome();
      try {
        const res = await pullCloudSave({ mode: cloud.mode, force: true });
        if (res.status === 'empty') {
          setCloudMsg('雲端目前沒有這個模式的進度', 'warn');
        } else if (res.status === 'pulled') {
          cloud.cloudSync?.setStatus?.('synced');
          applyRemoteAndNotify({ cloud, remoteSave: res.remoteSave, msg: '已讀取雲端進度' });
        } else {
          setCloudMsg('目前已經是雲端最新進度', 'ok');
        }
      } catch (err) {
        setCloudMsg(err?.message || '讀取失敗，請稍後再試', 'warn');
      } finally {
        cloudBusy = false;
        renderHome();
      }
    };
  }

  const logoutBtn = document.getElementById('btn-cloud-logout');
  if (logoutBtn) {
    logoutBtn.onclick = async () => {
      cloudBusy = true;
      setCloudMsg('');
      renderHome();
      try {
        cloud.cloudSync?.cancelPending?.();
        const res = await logoutCloudAccount({ mode: cloud.mode, save, uploadFirst: true });
        if (res.ok) {
          cloudBusy = false;
          cloud.cloudSync?.setStatus?.('idle');
          completeLogoutClear({ resetSave, sound, onSaveChange, onAfterReset, renderHome });
          return;
        }
        cloudBusy = false;
        if (res.conflict) {
          setCloudMsg('雲端有較新進度，請先選擇要保留哪一份', 'warn');
          renderHome();
          cloud.onCloudConflict(res.conflict);
          return;
        }
        renderHome();
        showForceLogoutModal({
          reason: res.error || '暫時無法連上雲端',
          onConfirmLogout: async () => {
            await logoutCloudAccount({ mode: cloud.mode, save, uploadFirst: false });
            cloud.cloudSync?.setStatus?.('idle');
            completeLogoutClear({ resetSave, sound, onSaveChange, onAfterReset, renderHome });
          },
        });
      } finally {
        cloudBusy = false;
      }
    };
  }

  // Invite list background fetch (cached briefly per uid)
  const needsFetch =
    !cachedInviteState
    || cachedInviteState.uid !== session.uid
    || Date.now() - cachedInviteState.fetchedAt > 30_000;
  if (needsFetch && inviteLoadingUid !== session.uid) {
    inviteLoadingUid = session.uid;
    listMyInvites()
      .then((data) => {
        cachedInviteState = { uid: session.uid, fetchedAt: Date.now(), data };
        if (inviteLoadingUid === session.uid) inviteLoadingUid = '';
        if (document.getElementById('btn-cloud-gen-invite') || document.querySelector('.cloud-invite-box')) {
          renderHome();
        }
      })
      .catch(() => {
        if (inviteLoadingUid === session.uid) inviteLoadingUid = '';
      });
  }

  const genBtn = document.getElementById('btn-cloud-gen-invite');
  if (genBtn) {
    genBtn.onclick = async () => {
      cloudBusy = true;
      setCloudMsg('');
      renderHome();
      try {
        const res = await createInviteCode({ mode: cloud.mode, currentSave: save });
        cachedInviteState = null;
        navigator.clipboard?.writeText(res.formattedCode).catch(() => {});
        setCloudMsg(`已產生並複製邀請碼：${res.formattedCode}`, 'ok');
      } catch (err) {
        setCloudMsg(err?.message || '產生邀請碼失敗', 'warn');
      } finally {
        cloudBusy = false;
        renderHome();
      }
    };
  }

  document.querySelectorAll('[data-copy-invite]').forEach((btn) => {
    btn.onclick = () => {
      const val = btn.dataset.copyInvite || '';
      navigator.clipboard?.writeText(val).catch(() => {});
      setCloudMsg(`已複製邀請碼：${val}`, 'ok');
      renderHome();
    };
  });
}
