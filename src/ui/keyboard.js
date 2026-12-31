import { KEYBOARD_ROWS, FINGER_LABELS, CODE_TO_KEY } from '../data/keyboardMap.js';
import { uiIcon } from './icons.js';

export class VirtualKeyboardUI {
  constructor(containerEl, onKeyVirtualPress) {
    this.containerEl = containerEl;
    this.onKeyVirtualPress = onKeyVirtualPress;
    this.keyEls = new Map();
    this.flashTimers = new Map();
    this.flashRafs = new Map();
    this.hintBannerEl = null;
    this.lastHighlightSig = '';
    this.lastHintSig = '';
    this._highlightedCodes = new Set();
    this.render();
  }

  render() {
    this.containerEl.innerHTML = '';

    this.hintBannerEl = document.createElement('div');
    this.hintBannerEl.className = 'kb-hint-banner ui-inline ui-inline-center';
    this.hintBannerEl.innerHTML = `${uiIcon('target', { size: 16 })}<span>按敵人頭上的發光按鍵！</span>`;
    this.lastHighlightSig = '';
    this.lastHintSig = 'default';
    this._highlightedCodes.clear();
    this.containerEl.appendChild(this.hintBannerEl);

    const grid = document.createElement('div');
    grid.className = 'kb-grid';

    KEYBOARD_ROWS.forEach((row, rowIdx) => {
      const rowEl = document.createElement('div');
      rowEl.className = `kb-row kb-row-${rowIdx}`;

      row.forEach((k) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `kb-key finger-${k.finger}${k.home ? ' kb-home' : ''}`;
        btn.dataset.code = k.code;
        btn.innerHTML = `
          <span class="kb-en">${k.en}</span>
          <span class="kb-zh">${k.zh}</span>
        `;
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.onKeyVirtualPress(k.code, { fromVirtual: true });
        });
        this.keyEls.set(k.code, btn);
        rowEl.appendChild(btn);
      });

      grid.appendChild(rowEl);
    });

    // Bottom spacebar row for Base Fortress Cannon
    const bottomRow = document.createElement('div');
    bottomRow.className = 'kb-row kb-row-space';
    const spaceBtn = document.createElement('button');
    spaceBtn.type = 'button';
    spaceBtn.className = 'kb-key kb-space';
    spaceBtn.dataset.code = 'Space';
    spaceBtn.innerHTML = `<span class="kb-space-label">空白鍵・大砲</span>`;
    spaceBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onKeyVirtualPress('Space', { fromVirtual: true });
    });
    this.keyEls.set('Space', spaceBtn);
    bottomRow.appendChild(spaceBtn);
    grid.appendChild(bottomRow);

    this.containerEl.appendChild(grid);
  }

  /**
   * Highlights active next keys:
   * - `primaryCode`: The locked-on target's next key (strongest pulse!)
   * - `candidateCodes`: Set or Array of valid next keys across tagged battlefield targets
   * - `cannonReady`: Highlight Spacebar if base cannon is 100% charged
   * - `lang`: 'zh' | 'en'
   * - `enlargeHint`: true if error-shield talent or typo triggered extra big hint
   * - `overheated`: true while sniper cannon is overheated/jammed from rapid mashing
   * - `kbMode`: 'guide' | 'fade' | 'blind'
   */
  updateHighlights({ primaryCode, candidateCodes, cannonReady, lang, enlargeHint, overheated = false, kbMode = 'guide' }) {
    const candArr = candidateCodes ? Array.from(candidateCodes) : [];
    if (candArr.length > 1) candArr.sort();
    const hintSig = `${overheated ? 1 : 0}|${primaryCode || ''}|${lang}|${cannonReady ? 1 : 0}|${kbMode}|${enlargeHint ? 1 : 0}`;
    const highlightSig = `${hintSig}|${candArr.join(',')}`;
    if (highlightSig === this.lastHighlightSig) return;
    this.lastHighlightSig = highlightSig;

    const isOverheated = Boolean(overheated);
    const isEnlarge = Boolean(enlargeHint);
    const isCannonReady = Boolean(cannonReady);
    if (this.containerEl.dataset.lang !== lang) {
      this.containerEl.dataset.lang = lang;
    }
    this.containerEl.classList.toggle('kb-overheated', isOverheated);
    this.containerEl.classList.toggle('kb-mode-fade', kbMode === 'fade');

    // Clear only previously highlighted keys (2-5 keys instead of scanning all 42)
    for (const prevCode of this._highlightedCodes) {
      const el = this.keyEls.get(prevCode);
      if (el) el.classList.remove('kb-primary', 'kb-candidate', 'kb-enlarge', 'kb-cannon-ready');
    }
    this._highlightedCodes.clear();

    if (isCannonReady) {
      const spaceEl = this.keyEls.get('Space');
      if (spaceEl) {
        spaceEl.classList.add('kb-cannon-ready');
        this._highlightedCodes.add('Space');
      }
    }

    if (primaryCode && primaryCode !== 'Space') {
      const pEl = this.keyEls.get(primaryCode);
      if (pEl) {
        pEl.classList.add('kb-primary');
        if (isEnlarge || isOverheated) pEl.classList.add('kb-enlarge');
        this._highlightedCodes.add(primaryCode);
      }
    }

    for (const code of candArr) {
      if (!code || code === 'Space' || code === primaryCode) continue;
      const cEl = this.keyEls.get(code);
      if (cEl) {
        cEl.classList.add('kb-candidate');
        if (isOverheated) cEl.classList.add('kb-enlarge');
        this._highlightedCodes.add(code);
      }
    }

    if (hintSig === this.lastHintSig) return;
    this.lastHintSig = hintSig;

    if (overheated) {
      if (primaryCode && CODE_TO_KEY[primaryCode]) {
        const info = CODE_TO_KEY[primaryCode];
        const symbol = lang === 'zh' ? info.zh : info.en;
        const fingerName = FINGER_LABELS[info.finger] || '';
        this.hintBannerEl.innerHTML = `${uiIcon('manual', { size: 16 })}<span>放慢找位 → <strong class="kb-banner-key">${symbol}</strong>（${fingerName}）</span>`;
      } else {
        this.hintBannerEl.innerHTML = `${uiIcon('manual', { size: 16 })}<span>放慢節奏，找準發光按鍵！</span>`;
      }
    } else if (primaryCode && CODE_TO_KEY[primaryCode]) {
      const info = CODE_TO_KEY[primaryCode];
      const symbol = lang === 'zh' ? info.zh : info.en;
      const fingerName = FINGER_LABELS[info.finger] || '';
      if (kbMode === 'fade' && !enlargeHint) {
        this.hintBannerEl.innerHTML = `${uiIcon('eye', { size: 16 })}<span>半盲挑戰・用 <b>${fingerName}</b> 憑手感按！</span>`;
      } else {
        this.hintBannerEl.innerHTML = `${uiIcon('target', { size: 16 })}<span><strong class="kb-banner-key">${symbol}</strong>（${fingerName}）</span>`;
      }
    } else if (cannonReady) {
      this.hintBannerEl.innerHTML = `${uiIcon('boom', { size: 16 })}<span>按 <b>空白鍵</b> 發射大砲！</span>`;
    } else if (kbMode === 'fade') {
      this.hintBannerEl.innerHTML = `${uiIcon('eye', { size: 16 })}<span>半盲模式・食指放基準鍵，憑手感出擊！</span>`;
    } else {
      this.hintBannerEl.innerHTML = `${uiIcon('target', { size: 16 })}<span>按敵人頭上的發光按鍵！</span>`;
    }
  }

  flashKey(code, isHit) {
    const el = this.keyEls.get(code);
    if (!el) return;
    const prevRaf = this.flashRafs.get(code);
    if (prevRaf !== undefined) {
      cancelAnimationFrame(prevRaf);
      this.flashRafs.delete(code);
    }
    const prevTimer = this.flashTimers.get(code);
    if (prevTimer !== undefined) {
      clearTimeout(prevTimer);
      this.flashTimers.delete(code);
    }
    const cls = isHit ? 'kb-flash-hit' : 'kb-flash-miss';
    el.classList.remove('kb-flash-hit', 'kb-flash-miss');
    const rafId = requestAnimationFrame(() => {
      this.flashRafs.delete(code);
      el.classList.add(cls);
      const timerId = setTimeout(() => {
        this.flashTimers.delete(code);
        el.classList.remove(cls);
      }, 260);
      this.flashTimers.set(code, timerId);
    });
    this.flashRafs.set(code, rafId);
  }

  destroy() {
    for (const rafId of this.flashRafs.values()) {
      cancelAnimationFrame(rafId);
    }
    this.flashRafs.clear();
    for (const timerId of this.flashTimers.values()) {
      clearTimeout(timerId);
    }
    this.flashTimers.clear();
  }
}
