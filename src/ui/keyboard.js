import { KEYBOARD_ROWS, FINGER_LABELS, CODE_TO_KEY } from '../data/keyboardMap.js';

export class VirtualKeyboardUI {
  constructor(containerEl, onKeyVirtualPress) {
    this.containerEl = containerEl;
    this.onKeyVirtualPress = onKeyVirtualPress;
    this.keyEls = new Map();
    this.hintBannerEl = null;
    this.render();
  }

  render() {
    this.containerEl.innerHTML = '';

    this.hintBannerEl = document.createElement('div');
    this.hintBannerEl.className = 'kb-hint-banner';
    this.hintBannerEl.textContent = '💡 雙手放鍵盤上！直接打出上方卡片的注音或英文字母即可出擊！';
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
          this.onKeyVirtualPress(k.code);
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
    spaceBtn.innerHTML = `<span class="kb-space-label">空白鍵 SPACE：發射主堡巨砲！</span>`;
    spaceBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onKeyVirtualPress('Space');
    });
    this.keyEls.set('Space', spaceBtn);
    bottomRow.appendChild(spaceBtn);
    grid.appendChild(bottomRow);

    this.containerEl.appendChild(grid);
  }

  /**
   * Highlights active next keys:
   * - `primaryCode`: The locked-on card's next key (strongest pulse!)
   * - `candidateCodes`: Set of valid next keys across unlocked cards
   * - `cannonReady`: Highlight Spacebar if base cannon is 100% charged
   * - `lang`: 'zh' | 'en'
   * - `enlargeHint`: true if error-shield talent triggered extra big hint
   */
  updateHighlights({ primaryCode, candidateCodes, cannonReady, lang, enlargeHint }) {
    this.containerEl.dataset.lang = lang;

    for (const [code, el] of this.keyEls.entries()) {
      el.classList.remove('kb-primary', 'kb-candidate', 'kb-enlarge', 'kb-cannon-ready');
      if (code === 'Space') {
        if (cannonReady) el.classList.add('kb-cannon-ready');
        continue;
      }
      if (primaryCode && code === primaryCode) {
        el.classList.add('kb-primary');
        if (enlargeHint) el.classList.add('kb-enlarge');
      } else if (candidateCodes && candidateCodes.has(code)) {
        el.classList.add('kb-candidate');
      }
    }

    if (primaryCode && CODE_TO_KEY[primaryCode]) {
      const info = CODE_TO_KEY[primaryCode];
      const symbol = lang === 'zh' ? info.zh : info.en;
      const fingerName = FINGER_LABELS[info.finger] || '';
      this.hintBannerEl.innerHTML = `🎯 下一個按鍵：<strong class="kb-banner-key">${symbol}</strong>（鍵盤位置 <b>${info.en}</b>・建議用 <b>${fingerName}</b>）`;
    } else if (cannonReady) {
      this.hintBannerEl.innerHTML = `⚡ 主堡巨砲充能完畢！按 <b>空白鍵 SPACE</b> 橫掃敵軍，或打卡片字派兵！`;
    } else {
      this.hintBannerEl.textContent = '💡 看上面亮起的機甲卡，按下對應發光的按鍵即可出擊！';
    }
  }

  flashKey(code, isHit) {
    const el = this.keyEls.get(code);
    if (!el) return;
    const cls = isHit ? 'kb-flash-hit' : 'kb-flash-miss';
    el.classList.remove('kb-flash-hit', 'kb-flash-miss');
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 260);
  }
}
