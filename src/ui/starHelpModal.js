import { uiIcon, uiStars, splitLeadingIcon } from './icons.js';

const MODAL_ID = 'star-help-modal';

let activeCleanup = null;

function renderHeadingHtml(raw, size = 18) {
  const { iconKey, text } = splitLeadingIcon(raw);
  return iconKey ? `${uiIcon(iconKey, { size })}${text}` : text;
}

function renderStarBadgeHtml(badge) {
  if (/^⭐+$/.test(badge)) {
    return uiStars(badge.length, badge.length, 15);
  }
  if (badge === '+1 ⭐') {
    return `<span>+1</span>${uiIcon('star', { size: 15 })}`;
  }
  return badge;
}

function renderInlineWheel(text) {
  return text.replace(/🛞/g, uiIcon('wheel', { size: 15 }));
}

/**
 * Returns structured, kid-friendly copy explaining the two star indicators
 * shown on the 出擊 lobby screen (typing difficulty vs. stage clear rating).
 * @param {'classic'|'pvz'} mode
 */
export function getStarHelpContent(mode = 'classic') {
  const isPvz = mode === 'pvz';
  return {
    title: '⭐ 兩種星星有什麼不同？',
    difficulty: {
      heading: '🎯 打字難度',
      note: '免切輸入法，不影響關卡星數；難度越高、金幣與經驗越多！',
      items: [
        { badge: '⭐', label: '單鍵入門', desc: '一個注音或英文字母（金幣 ×1.0、經驗 ×0.5）' },
        { badge: '⭐⭐', label: '短詞練習', desc: '兩鍵注音或 2～3 字母短字（獎勵 ×1.35）' },
        { badge: '⭐⭐⭐', label: '詞語挑戰', desc: '完整詞語或英文單字（獎勵 ×1.75）' },
      ],
    },
    stage: {
      heading: '⭐ 關卡星數',
      note: isPvz ? '過關時看有沒有出動 🛞 清道輪' : '過關先拿 1 顆，下面條件達成各再加 1 顆',
      items: isPvz
        ? [
            { badge: '⭐⭐⭐', label: '完美守城', desc: '🛞 清道輪都沒出動' },
            { badge: '⭐⭐', label: '穩健過關', desc: '只出動 1 台 🛞 清道輪' },
            { badge: '⭐', label: '驚險過關', desc: '出動 2 台以上仍過關' },
          ]
        : [
            { badge: '+1 ⭐', label: '成功過關', desc: '擊破敵方基地就獲得' },
            { badge: '+1 ⭐', label: '守護基地', desc: '基地血量剩 60% 以上' },
            { badge: '+1 ⭐', label: '精準打字', desc: '準確率達 75% 以上' },
          ],
    },
  };
}

export function closeStarHelpModal() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

/**
 * Opens an accessible modal explaining both star meanings on the 出擊 screen.
 * @param {{ mode?: 'classic'|'pvz', focus?: 'difficulty'|'stage' }} [options]
 */
export function openStarHelpModal({ mode = 'classic', focus = 'difficulty' } = {}) {
  if (typeof document === 'undefined') return;
  closeStarHelpModal();

  const content = getStarHelpContent(mode);
  const renderRows = (items) =>
    items
      .map(
        (it) => `
          <li class="star-help-row">
            <span class="star-help-badge ui-inline">${renderStarBadgeHtml(it.badge)}</span>
            <span class="star-help-label">${it.label}</span>
            <span class="star-help-desc ui-inline">${renderInlineWheel(it.desc)}</span>
          </li>
        `
      )
      .join('');

  const modal = document.createElement('div');
  modal.id = MODAL_ID;
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card star-help-card" role="dialog" aria-modal="true" aria-labelledby="star-help-title">
      <h2 id="star-help-title" class="ui-inline ui-inline-center">${renderHeadingHtml(content.title, 22)}</h2>
      <div class="star-help-section ${focus === 'difficulty' ? 'is-focused' : ''}">
        <div class="star-help-head ui-inline">${renderHeadingHtml(content.difficulty.heading, 17)}</div>
        <p class="star-help-note">${renderInlineWheel(content.difficulty.note)}</p>
        <ul class="star-help-list">${renderRows(content.difficulty.items)}</ul>
      </div>
      <div class="star-help-section ${focus === 'stage' ? 'is-focused' : ''}">
        <div class="star-help-head ui-inline">${renderHeadingHtml(content.stage.heading, 17)}</div>
        <p class="star-help-note">${renderInlineWheel(content.stage.note)}</p>
        <ul class="star-help-list">${renderRows(content.stage.items)}</ul>
      </div>
      <div class="modal-actions">
        <button class="btn-primary" id="btn-close-star-help" type="button">知道了</button>
      </div>
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeStarHelpModal();
  };

  activeCleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    modal.remove();
  };

  modal.onclick = (e) => {
    if (e.target === modal) closeStarHelpModal();
  };
  modal.querySelector('#btn-close-star-help').onclick = closeStarHelpModal;
  window.addEventListener('keydown', onKeyDown);
  document.body.appendChild(modal);
}
