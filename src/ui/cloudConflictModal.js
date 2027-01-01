// Side-by-side comparison modal when local save and cloud save diverge.

import { uiIcon } from './icons.js';
import { escapeHtml, openModal, closeModalById } from './sharedModal.js';
import { summarizeSaveForCompare } from '../engine/cloudSave.js';

const CONFLICT_MODAL_ID = 'cloud-conflict-modal';

function formatSyncTime(isoStr) {
  if (!isoStr) return '未知時間';
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return '未知時間';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

export function closeCloudConflictModal() {
  closeModalById(CONFLICT_MODAL_ID);
}

export function showCloudConflictModal({
  localSave,
  remoteSave,
  remoteUpdatedAt = null,
  onChooseCloud,
  onChooseLocal,
  onCancel = null,
}) {
  const localSum = summarizeSaveForCompare(localSave);
  const remoteSum = summarizeSaveForCompare(remoteSave);
  const timeLabel = formatSyncTime(remoteUpdatedAt);

  let chosen = false;
  const handle = openModal({
    id: CONFLICT_MODAL_ID,
    closeOnBackdrop: false,
    onClose: () => {
      if (!chosen && typeof onCancel === 'function') onCancel();
    },
    html: `
      <div class="modal-card cloud-conflict-card" role="dialog" aria-modal="true" aria-labelledby="cloud-conflict-title">
        <h2 id="cloud-conflict-title" class="ui-inline ui-inline-center">${uiIcon('cloud', { size: 22 })}<span>找到兩份不同的進度</span></h2>
        <p class="modal-desc">請選一份要留下來的進度，另一份會被替換掉。</p>
        <div class="cloud-conflict-grid">
          <div class="cloud-compare-card">
            <div class="cloud-compare-title">這台電腦</div>
            <div class="cloud-compare-stat">${localSum.level} 級</div>
            <div class="cloud-compare-row">${uiIcon('star', { size: 15 })}<span>${localSum.totalStars} 顆星</span></div>
            <div class="cloud-compare-row">${uiIcon('gold', { size: 15 })}<span>${localSum.gold} 金幣</span></div>
            <div class="cloud-compare-time">${escapeHtml(localSum.pilotName)}</div>
          </div>
          <div class="cloud-compare-card is-cloud">
            <div class="cloud-compare-title">雲端存檔</div>
            <div class="cloud-compare-stat">${remoteSum.level} 級</div>
            <div class="cloud-compare-row">${uiIcon('star', { size: 15 })}<span>${remoteSum.totalStars} 顆星</span></div>
            <div class="cloud-compare-row">${uiIcon('gold', { size: 15 })}<span>${remoteSum.gold} 金幣</span></div>
            <div class="cloud-compare-time">${escapeHtml(timeLabel)} 儲存</div>
          </div>
        </div>
        <div class="modal-actions cloud-conflict-actions">
          <button class="btn-primary ui-inline" id="btn-conflict-cloud">${uiIcon('import_down', { size: 16 })}<span>載入雲端進度</span></button>
          <button class="btn-gold ui-inline" id="btn-conflict-local">${uiIcon('export_up', { size: 16 })}<span>用這台覆蓋雲端</span></button>
        </div>
      </div>
    `,
  });
  if (!handle) return;

  const { modal, close } = handle;
  modal.querySelector('#btn-conflict-cloud').onclick = () => {
    chosen = true;
    close();
    if (typeof onChooseCloud === 'function') onChooseCloud();
  };
  modal.querySelector('#btn-conflict-local').onclick = () => {
    chosen = true;
    close();
    if (typeof onChooseLocal === 'function') onChooseLocal();
  };
}
