// Shared Save tab UI, reset confirmation modal, and first-gesture audio unlock
// used by both Classic (main.js) and PvZ (mainPvz.js) entry points.

import { uiIcon, splitLeadingIcon } from './icons.js';
import { showInfoModal } from './infoModal.js';
import { openModal } from './sharedModal.js';

const RESET_MODAL_ID = 'reset-confirm-modal';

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
}) {
  const code = exportSaveCode(save);
  const parsedNotice = saveNotice ? splitLeadingIcon(saveNotice) : null;
  container.innerHTML = `
    <div class="panel">
      <div class="panel-header" style="margin-bottom:10px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('save', { size: 20 })}<span>存檔代碼</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-save-help" aria-label="存檔說明">?</button>
        </span>
      </div>
      <div style="margin-bottom:10px;">
        <div class="ui-inline" style="font-size:13px;font-weight:800;margin-bottom:4px;">${uiIcon('export_up', { size: 15 })}<span>匯出</span></div>
        <textarea class="save-box" id="export-box" readonly>${code}</textarea>
        <button class="btn-primary ui-inline" id="btn-copy-save" style="margin-top:6px;">${uiIcon('copy', { size: 16 })}<span>複製</span></button>
      </div>
      <hr style="border-color:#334155;margin:14px 0;" />
      <div>
        <div class="ui-inline" style="font-size:13px;font-weight:800;margin-bottom:4px;">${uiIcon('import_down', { size: 15 })}<span>匯入</span></div>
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
