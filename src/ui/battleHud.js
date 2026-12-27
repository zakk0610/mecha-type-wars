// Diff-checked Battle HUD controllers for Classic (main.js) and PvZ (mainPvz.js).
// Prevents redundant classList/style/SVG DOM writes on unchanged HUD ticks.

import { uiIcon } from './icons.js';

/**
 * Pre-renders a fixed set of SVG icons inside `containerEl` once and toggles their
 * `hidden` attribute on state changes, avoiding repeated `innerHTML` SVG reparsing.
 */
export function createIconSwitcher(containerEl, keys, { size = 16, initialKey = keys[0] } = {}) {
  const spans = new Map();
  let currentKey = initialKey;
  if (containerEl) {
    containerEl.innerHTML = '';
    for (const key of keys) {
      const span = document.createElement('span');
      span.innerHTML = uiIcon(key, { size });
      span.hidden = key !== initialKey;
      containerEl.appendChild(span);
      spans.set(key, span);
    }
  }
  return {
    set(key) {
      if (key === currentKey || !spans.has(key)) return;
      const prev = spans.get(currentKey);
      if (prev) prev.hidden = true;
      const next = spans.get(key);
      if (next) next.hidden = false;
      currentKey = key;
    },
  };
}

function createEnergyPopController(energyEl) {
  let timer = null;
  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return {
    trigger() {
      if (!energyEl) return;
      energyEl.classList.add('energy-pop');
      clear();
      timer = setTimeout(() => {
        timer = null;
        energyEl.classList.remove('energy-pop');
      }, 180);
    },
    clear,
  };
}

function createCannonHudUpdater({ cannonBtn, cannonIconEl, cannonValEl }) {
  let lastTurretId = '';
  let lastLabel = '';
  let lastReady = null;
  let lastHidden = null;

  return (hud) => {
    const isHidden = !hud.turretDef;
    if (isHidden !== lastHidden) {
      cannonBtn.hidden = isHidden;
      lastHidden = isHidden;
    }
    if (isHidden) return;

    if (hud.turretDef.id !== lastTurretId) {
      cannonIconEl.innerHTML = uiIcon(hud.turretDef.icon, { size: 16 });
      lastTurretId = hud.turretDef.id;
    }
    const pct = Math.floor(hud.cannonRatio * 100);
    const cannonLabel = hud.cannonReady ? `${hud.turretDef.name}！` : `${pct}%`;
    if (cannonLabel !== lastLabel) {
      cannonValEl.textContent = cannonLabel;
      lastLabel = cannonLabel;
    }
    const isReady = Boolean(hud.cannonReady);
    if (isReady !== lastReady) {
      cannonBtn.classList.toggle('ready', isReady);
      lastReady = isReady;
    }
  };
}

export function renderUnitDots(activeCount, cap, isCapped) {
  let html = '';
  for (let i = 0; i < cap; i++) {
    const filled = i < activeCount;
    const cls = filled ? (isCapped ? 'dot-on dot-max' : 'dot-on') : 'dot-off';
    html += `<span class="unit-dot ${cls}"></span>`;
  }
  return `<span class="dot-row">${html}</span>`;
}

/**
 * Classic mode Battle HUD controller.
 */
export function createClassicBattleHud({
  shellEl,
  cardsEl,
  energyEl,
  energyValEl,
  comboEl,
  comboIconEl,
  comboValEl,
  trainingValEl,
  walletBtn,
  walletUpEl,
  walletValEl,
  cannonBtn,
  cannonIconEl,
  cannonValEl,
  getCardSpriteUrl,
  onSelectCard,
}) {
  const energyPop = createEnergyPopController(energyEl);
  const updateCannon = createCannonHudUpdater({ cannonBtn, cannonIconEl, cannonValEl });
  const comboIconSwitcher = createIconSwitcher(comboIconEl, ['flame', 'bolt'], {
    size: 15,
    initialKey: 'flame',
  });

  let cardRefs = null;
  let lastEnergyStr = '';
  let lastEnergyVal = 0;
  let lastComboStr = '';
  let lastFeverActive = false;
  let lastTrainingStr = '';
  let lastWalletStr = '';
  let lastWalletMax = false;
  let lastWalletDisabled = null;

  const initCardRefs = (cards, unitCapPerType) => {
    cardsEl.style.gridTemplateColumns = `repeat(${cards.length}, minmax(0, 1fr))`;
    cardsEl.innerHTML = '';
    cardRefs = cards.map((c, idx) => {
      const evoTitle = c.def.evolutions[c.evoStage]?.title || c.def.name;
      const spriteUrl = getCardSpriteUrl(c);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'b-card b-card-compact';
      btn.dataset.cardIdx = String(idx);
      btn.setAttribute('aria-pressed', 'false');
      btn.title = '點選優先出兵';
      btn.innerHTML = `
        <div class="cd-wave-mask" style="transform:scaleY(0)"></div>
        <span class="b-card-pin" aria-hidden="true">${uiIcon('target', { size: 13 })}</span>
        <div class="b-card-charge" style="transform:scaleX(0)"></div>
        <img class="b-card-thumb" src="${spriteUrl}" alt="${evoTitle}" />
        <div class="b-card-info">
          <span class="b-card-name">${evoTitle}</span>
          <div class="b-card-meta">
            <span class="ui-inline" style="color:${c.def.color};gap:2px;">${uiIcon('bolt', { size: 12 })}<span>${c.cost}</span></span>
            <span class="b-card-dots">${renderUnitDots(0, unitCapPerType, false)}</span>
          </div>
        </div>
      `;
      btn.onclick = () => {
        onSelectCard(idx);
        btn.blur();
      };
      cardsEl.appendChild(btn);
      return {
        root: btn,
        cdMask: btn.querySelector('.cd-wave-mask'),
        chargeBar: btn.querySelector('.b-card-charge'),
        dotsEl: btn.querySelector('.b-card-dots'),
        lastCooling: false,
        lastCapped: false,
        lastAffordable: false,
        lastSelected: false,
        lastCdStr: '0',
        lastChargeStr: '0.000',
        lastDotSig: '',
      };
    });
  };

  return {
    update(hud) {
      const energyStr = `${hud.energy}/${hud.maxEnergy}`;
      if (energyStr !== lastEnergyStr) {
        energyValEl.textContent = energyStr;
        if (lastEnergyStr && hud.energy > lastEnergyVal) {
          energyPop.trigger();
        }
        lastEnergyVal = hud.energy;
        lastEnergyStr = energyStr;
      }

      const feverActive = (hud.feverTimer || 0) > 0;
      if (feverActive !== lastFeverActive) {
        comboIconSwitcher.set(feverActive ? 'bolt' : 'flame');
        comboEl.classList.toggle('pill-fever', feverActive);
        shellEl.classList.toggle('is-fever', feverActive);
        lastFeverActive = feverActive;
      }

      const comboStr = feverActive ? `狂熱 ${hud.combo}` : String(hud.combo);
      if (comboStr !== lastComboStr) {
        comboValEl.textContent = comboStr;
        lastComboStr = comboStr;
      }

      if (trainingValEl) {
        const tStr = hud.trainingKind === 'sprint'
          ? `${Math.ceil(hud.sprintRemaining || 0)}秒・${hud.hits || 0} 鍵`
          : `第 ${hud.endlessWave || 1} 波`;
        if (tStr !== lastTrainingStr) {
          trainingValEl.textContent = tStr;
          lastTrainingStr = tStr;
        }
      }

      const walletIsMax = hud.walletLevel >= hud.maxWalletLevel;
      const walletLabel = walletIsMax ? '滿級' : String(hud.walletCost);
      if (walletLabel !== lastWalletStr || walletIsMax !== lastWalletMax) {
        walletUpEl.hidden = walletIsMax;
        walletValEl.textContent = walletLabel;
        lastWalletStr = walletLabel;
        lastWalletMax = walletIsMax;
      }
      const walletDisabled = walletIsMax || hud.energy < hud.walletCost;
      if (walletDisabled !== lastWalletDisabled) {
        walletBtn.disabled = walletDisabled;
        lastWalletDisabled = walletDisabled;
      }

      updateCannon(hud);

      if (!cardRefs || cardRefs.length !== hud.cards.length) {
        initCardRefs(hud.cards, hud.unitCapPerType);
      }

      for (let idx = 0; idx < hud.cards.length; idx++) {
        const c = hud.cards[idx];
        const ref = cardRefs[idx];
        const isCapped = c.activeCount >= hud.unitCapPerType;
        const isCooling = c.cooldown > 0;
        const cappedCls = !isCooling && isCapped;
        const affordableCls = !isCooling && !isCapped && Boolean(c.canAfford);
        const isSelected = hud.selectedCardIdx === idx;

        if (isCooling !== ref.lastCooling) {
          ref.root.classList.toggle('cooling', isCooling);
          ref.lastCooling = isCooling;
        }
        if (cappedCls !== ref.lastCapped) {
          ref.root.classList.toggle('capped', cappedCls);
          ref.lastCapped = cappedCls;
        }
        if (affordableCls !== ref.lastAffordable) {
          ref.root.classList.toggle('affordable', affordableCls);
          ref.lastAffordable = affordableCls;
        }
        if (isSelected !== ref.lastSelected) {
          ref.root.classList.toggle('selected', isSelected);
          ref.root.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
          ref.lastSelected = isSelected;
        }

        const cdStr = isCooling ? c.cdRatio.toFixed(3) : '0';
        if (cdStr !== ref.lastCdStr) {
          ref.cdMask.style.transform = `scaleY(${cdStr})`;
          ref.lastCdStr = cdStr;
        }

        const chargeRatio = isSelected && !isCooling && !isCapped && c.cost > 0
          ? Math.min(1, hud.energy / c.cost)
          : 0;
        const chargeStr = chargeRatio.toFixed(3);
        if (chargeStr !== ref.lastChargeStr) {
          ref.chargeBar.style.transform = `scaleX(${chargeStr})`;
          ref.lastChargeStr = chargeStr;
        }

        const dotSig = `${c.activeCount}/${hud.unitCapPerType}/${isCapped ? 1 : 0}`;
        if (dotSig !== ref.lastDotSig) {
          ref.dotsEl.innerHTML = renderUnitDots(c.activeCount, hud.unitCapPerType, isCapped);
          ref.lastDotSig = dotSig;
        }
      }
    },
    destroy() {
      energyPop.clear();
    },
  };
}

/**
 * PvZ multi-lane Battle HUD controller.
 */
export function createPvzBattleHud({
  cardsEl,
  energyEl,
  energyValEl,
  initialEnergy = 120,
  waveValEl,
  comboValEl,
  sweepersValEl,
  centerSlotEl,
  shovelBtn,
  skipPrepBtn,
  initialSkipPrep = false,
  cannonBtn,
  cannonIconEl,
  cannonValEl,
  getCardSpriteUrl,
  onSelectCard,
  onAutoPlace,
  onStartWave,
  onClearFocus,
}) {
  const energyPop = createEnergyPopController(energyEl);
  const updateCannon = createCannonHudUpdater({ cannonBtn, cannonIconEl, cannonValEl });

  let cardRefs = null;
  let lastEnergyStr = '';
  let lastEnergyVal = initialEnergy;
  let lastComboStr = '';
  let lastWaveStr = '';
  let lastSweeperStr = '';
  let lastShovelMode = null;
  let lastCenterSig = '';
  let lastSkipPrep = Boolean(initialSkipPrep);

  const initCardRefs = (cards) => {
    cardsEl.innerHTML = '';
    cardRefs = cards.map((c, idx) => {
      const evoTitle = c.def.evolutions[c.evoStage]?.title || c.def.name;
      const spriteUrl = getCardSpriteUrl(c);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'b-card';
      btn.dataset.cardIdx = String(idx);
      btn.title = `${evoTitle}・${c.def.role}`;
      btn.innerHTML = `
        <div class="cd-wave-mask" style="transform:scaleY(0)"></div>
        <img class="b-card-thumb" src="${spriteUrl}" alt="${evoTitle}" />
        <div class="b-card-info">
          <span class="b-card-name">${evoTitle}</span>
          <span class="b-card-cost ui-inline" style="color:${c.def.color};gap:2px;">${uiIcon('bolt', { size: 12 })}<span>${c.cost}</span></span>
        </div>
      `;
      btn.onclick = () => {
        onSelectCard(idx);
        btn.blur();
      };
      cardsEl.appendChild(btn);
      return {
        root: btn,
        cdMask: btn.querySelector('.cd-wave-mask'),
        lastCooling: false,
        lastAffordable: false,
        lastSelected: false,
        lastCdStr: '0',
      };
    });
  };

  const renderCenterSlot = (hud) => {
    if (hud.phase === 'prep') {
      const sig = 'prep';
      if (sig === lastCenterSig) return;
      lastCenterSig = sig;
      centerSlotEl.innerHTML = `
        <button class="prep-action-btn auto-place ui-inline" id="btn-auto-place">${uiIcon('sparkle', { size: 16 })}<span>推薦排陣</span></button>
        <button class="prep-action-btn start-wave ui-inline" id="btn-start-wave">${uiIcon('rocket', { size: 16 })}<span>馬上開戰</span></button>
      `;
      const autoBtn = centerSlotEl.querySelector('#btn-auto-place');
      const startBtn = centerSlotEl.querySelector('#btn-start-wave');
      autoBtn.onclick = () => {
        onAutoPlace();
        autoBtn.blur();
      };
      startBtn.onclick = () => {
        onStartWave();
        startBtn.blur();
      };
      return;
    }

    const p = hud.activePrompt;
    const np = hud.nextPrompt;
    const isOverheated = (hud.overheatTimer || 0) > 0;
    const keySig = p ? `${p.wordLabel || ''}:${p.progress}:${p.keys.map((k) => k.label).join('')}` : 'idle';
    const nextSig = np ? `${np.wordLabel || ''}:${np.keys.map((k) => k.label).join('')}` : 'none';
    const buildSig = hud.canQuickBuild ? `b:${hud.quickBuildName}` : 'b:0';
    const focusSig = hud.isManualFocus ? `f:${hud.focusLane}` : 'f:auto';
    const sig = `combat:${keySig}:${nextSig}:${isOverheated ? 1 : 0}:${hud.enlargeHint ? 1 : 0}:${hud.isBossCharging ? 1 : 0}:${focusSig}:${buildSig}`;
    if (sig === lastCenterSig) return;
    lastCenterSig = sig;

    const heatCls = isOverheated ? ' is-overheated' : '';
    let dockHtml = `<div class="typing-dock${heatCls}"><span class="typing-idle ui-inline">${uiIcon('keyboard', { size: 17 })}<span>打字攻擊！</span></span></div>`;
    if (p) {
      const keysHtml = p.keys
        .map((k, idx) => {
          const isDone = idx < p.progress;
          const isNext = idx === p.progress;
          const cls = isDone ? 'done' : isNext ? (hud.enlargeHint ? 'next wrong-hint' : 'next') : '';
          return `<span class="target-key-pill ${cls}">${k.label}</span>`;
        })
        .join('');
      const wordHtml = p.wordLabel ? `<span class="target-word">${p.wordLabel}</span>` : '';
      const focusHtml = hud.isManualFocus
        ? `<button type="button" class="focus-lane-pill ui-inline" id="btn-clear-focus" title="回到自動追擊">${uiIcon('target', { size: 14 })}<span>第${hud.focusLane + 1}路 ✕</span></button>`
        : '';
      const nextPreviewText = np ? (np.wordLabel || np.keys.map((k) => k.label).join('')) : '';
      const nextHtml = nextPreviewText
        ? `<span class="typing-next" title="下一題">➜ ${nextPreviewText}</span>`
        : '';
      const leadIconHtml = isOverheated
        ? `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('eye', { size: 20 })}</span>`
        : hud.isBossCharging
          ? `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('boom', { size: 20 })}</span>`
          : hud.isManualFocus
            ? ''
            : `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('target', { size: 20 })}</span>`;
      const alertCls = hud.isBossCharging ? ' boss-alert' : '';
      dockHtml = `
        <div class="typing-dock${alertCls}${heatCls}">
          ${focusHtml}
          ${leadIconHtml}
          <div class="typing-current">${wordHtml}<span class="typing-keys">${keysHtml}</span></div>
          ${nextHtml}
        </div>
      `;
    }

    const buildHtml = hud.canQuickBuild
      ? `<button class="quick-build-btn ui-inline" id="btn-quick-build" title="按 Enter 或點此快速蓋機甲">${uiIcon('sparkle', { size: 15 })}<span>蓋${hud.quickBuildName}</span></button>`
      : '';
    centerSlotEl.innerHTML = `${dockHtml}${buildHtml}`;

    const clearFocusBtn = centerSlotEl.querySelector('#btn-clear-focus');
    if (clearFocusBtn) {
      clearFocusBtn.onclick = () => {
        onClearFocus();
        clearFocusBtn.blur();
      };
    }

    const qbBtn = centerSlotEl.querySelector('#btn-quick-build');
    if (qbBtn) {
      qbBtn.onclick = () => {
        onAutoPlace();
        qbBtn.blur();
      };
    }
  };

  return {
    setSkipPrep(enabled) {
      const next = Boolean(enabled);
      if (next === lastSkipPrep) return;
      lastSkipPrep = next;
      skipPrepBtn.classList.toggle('active', next);
      skipPrepBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    },
    update(hud) {
      const energyStr = String(hud.energy);
      if (energyStr !== lastEnergyStr) {
        energyValEl.textContent = energyStr;
        if (hud.energy > lastEnergyVal) {
          energyPop.trigger();
        }
        lastEnergyVal = hud.energy;
        lastEnergyStr = energyStr;
      }
      const comboStr = String(hud.combo);
      if (comboStr !== lastComboStr) {
        comboValEl.textContent = comboStr;
        lastComboStr = comboStr;
      }
      const waveStr = `${hud.waveIndex + 1}/${hud.totalWaves}`;
      if (waveStr !== lastWaveStr) {
        waveValEl.textContent = waveStr;
        lastWaveStr = waveStr;
      }
      const sweeperStr = String(hud.intactSweepers);
      if (sweeperStr !== lastSweeperStr) {
        sweepersValEl.textContent = sweeperStr;
        lastSweeperStr = sweeperStr;
      }

      const shovelMode = Boolean(hud.shovelMode);
      if (shovelMode !== lastShovelMode) {
        shovelBtn.classList.toggle('active', shovelMode);
        lastShovelMode = shovelMode;
      }

      if (hud.skipPrep !== undefined) {
        const nextSkipPrep = Boolean(hud.skipPrep);
        if (nextSkipPrep !== lastSkipPrep) {
          lastSkipPrep = nextSkipPrep;
          skipPrepBtn.classList.toggle('active', nextSkipPrep);
          skipPrepBtn.setAttribute('aria-pressed', nextSkipPrep ? 'true' : 'false');
        }
      }

      updateCannon(hud);

      if (!cardRefs || cardRefs.length !== hud.cards.length) {
        initCardRefs(hud.cards);
      }

      for (let idx = 0; idx < hud.cards.length; idx++) {
        const c = hud.cards[idx];
        const ref = cardRefs[idx];
        const isCooling = c.cooldown > 0;
        const isAffordable = !isCooling && Boolean(c.canAfford);
        const isSelected = Boolean(c.selected);

        if (isCooling !== ref.lastCooling) {
          ref.root.classList.toggle('cooling', isCooling);
          ref.lastCooling = isCooling;
        }
        if (isAffordable !== ref.lastAffordable) {
          ref.root.classList.toggle('affordable', isAffordable);
          ref.lastAffordable = isAffordable;
        }
        if (isSelected !== ref.lastSelected) {
          ref.root.classList.toggle('selected', isSelected);
          ref.lastSelected = isSelected;
        }

        const cdStr = isCooling ? c.cdRatio.toFixed(3) : '0';
        if (cdStr !== ref.lastCdStr) {
          ref.cdMask.style.transform = `scaleY(${cdStr})`;
          ref.lastCdStr = cdStr;
        }
      }

      renderCenterSlot(hud);
    },
    destroy() {
      energyPop.clear();
    },
  };
}
