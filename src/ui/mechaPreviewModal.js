// Shared full-size mecha showcase modal for Classic and Multi-Lane hangar views.
// Lets players zoom in on mecha sprites and preview unlocked/evolution/dual-form looks.

import { getEvolutionStage } from '../engine/storage.js';
import { getMechaFormSpec, isSwitchableMecha } from '../engine/mechaForms.js';
import { uiIcon } from './icons.js';
import { closeInfoModal } from './infoModal.js';

let activePreviewClose = null;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Build deduplicated showcase variants for a mecha unit (used by modal & headless unit tests).
 * @param {object} unit - Entry from MECHA_UNITS
 * @param {object} [opts]
 * @param {number} [opts.level=1] - Current unit level
 * @param {'humanoid'|'beast'|null} [opts.form=null] - Current active form
 * @param {(unitId: string, evoStage: number, form: string|null) => string} opts.getSpriteUrl - Sprite URL resolver
 */
export function buildMechaPreviewVariants(unit, { level = 1, form = null, getSpriteUrl } = {}) {
  if (!unit || !unit.id || typeof getSpriteUrl !== 'function') return [];
  const evo = getEvolutionStage(level);
  const spec = getMechaFormSpec(unit.id);
  const switchable = isSwitchableMecha(unit.id);
  const baseTitle = unit.evolutions?.[0]?.title || unit.name;
  const evoTitle = unit.evolutions?.[1]?.title || baseTitle;
  const maxTitle = unit.evolutions?.[2]?.title || evoTitle;
  const currentSpriteUrl = getSpriteUrl(unit.id, evo, form);

  if (unit.isCombiner) {
    const url = getSpriteUrl(unit.id, 2, null);
    if (!url) return [];
    const classMeta = {
      human_human: { label: '人型合體', icon: 'mecha' },
      beast_beast: { label: '雙獸合體', icon: 'paw' },
      beast_human: { label: '人獸合體', icon: 'sparkle' },
    }[unit.fusionClass] || { label: '合體巨神', icon: 'sparkle' };
    return [
      { id: 'combiner', label: classMeta.label, icon: classMeta.icon, title: unit.name, spriteUrl: url, isEvo: true, isCurrent: true },
    ];
  }

  const candidates = [];
  if (switchable) {
    const humanoidBaseUrl = getSpriteUrl(unit.id, 0, 'humanoid');
    const humanoidEvoUrl = getSpriteUrl(unit.id, 1, 'humanoid');
    const beastBaseUrl = getSpriteUrl(unit.id, 0, 'beast');
    const beastEvoUrl = getSpriteUrl(unit.id, 1, 'beast');
    const isNativeBeast = spec?.defaultForm === 'beast';
    const awakenedTitle = evo >= 2 ? maxTitle : evoTitle;

    if (isNativeBeast) {
      candidates.push(
        { id: 'beast_base', label: '獸型', icon: 'paw', title: baseTitle, spriteUrl: beastBaseUrl, isEvo: false },
        { id: 'beast_evo', label: '覺醒獸型', icon: 'sparkle', title: awakenedTitle, spriteUrl: beastEvoUrl, isEvo: true },
        { id: 'humanoid', label: '人型', icon: 'mecha', title: baseTitle, spriteUrl: humanoidBaseUrl, isEvo: false },
        { id: 'humanoid_evo', label: '覺醒人型', icon: 'sparkle', title: awakenedTitle, spriteUrl: humanoidEvoUrl, isEvo: true },
      );
    } else {
      candidates.push(
        { id: 'humanoid', label: '人型', icon: 'mecha', title: baseTitle, spriteUrl: humanoidBaseUrl, isEvo: false },
        { id: 'humanoid_evo', label: '覺醒人型', icon: 'sparkle', title: awakenedTitle, spriteUrl: humanoidEvoUrl, isEvo: true },
        { id: 'beast_base', label: '獸型', icon: 'paw', title: baseTitle, spriteUrl: beastBaseUrl, isEvo: false },
        { id: 'beast_evo', label: '覺醒獸型', icon: 'sparkle', title: awakenedTitle, spriteUrl: beastEvoUrl, isEvo: true },
      );
    }
  } else {
    const baseUrl = getSpriteUrl(unit.id, 0, form);
    const evoUrl = getSpriteUrl(unit.id, 1, form);
    candidates.push(
      { id: 'base', label: '初階', icon: 'mecha', title: baseTitle, spriteUrl: baseUrl, isEvo: false },
      { id: 'evo', label: '覺醒', icon: 'sparkle', title: evo >= 2 ? maxTitle : evoTitle, spriteUrl: evoUrl, isEvo: true },
    );
  }

  // Deduplicate by spriteUrl while preserving order
  const seen = new Set();
  const variants = [];
  for (const item of candidates) {
    if (!item.spriteUrl || seen.has(item.spriteUrl)) continue;
    seen.add(item.spriteUrl);
    variants.push({
      ...item,
      isCurrent: item.spriteUrl === currentSpriteUrl,
    });
  }

  // Ensure exactly one default active variant
  if (variants.length > 0 && !variants.some((v) => v.isCurrent)) {
    variants[0].isCurrent = true;
  }
  return variants;
}

export function closeMechaPreviewModal() {
  if (typeof document === 'undefined') return;
  if (activePreviewClose) {
    activePreviewClose();
    activePreviewClose = null;
  } else {
    const existing = document.getElementById('mecha-preview-modal');
    if (existing) existing.remove();
  }
}

/**
 * Open a large showcase modal for inspecting a mecha's artwork up close.
 * @param {object} opts
 * @param {object} opts.unit - Mecha unit definition
 * @param {number} [opts.level=1] - Current upgrade level
 * @param {'humanoid'|'beast'|null} [opts.form=null] - Current selected form
 * @param {boolean} [opts.unlocked=true] - Whether the player owns this mecha
 */
export function showMechaPreviewModal({ unit, level = 1, form = null, unlocked = true, getSpriteUrl }) {
  if (typeof document === 'undefined' || !unit) return;
  closeInfoModal();
  closeMechaPreviewModal();

  const variants = buildMechaPreviewVariants(unit, { level, form, getSpriteUrl });
  if (variants.length === 0) return;

  let activeIdx = Math.max(0, variants.findIndex((v) => v.isCurrent));
  const accent = unit.color || '#38bdf8';
  const baseStatus = unlocked ? `${level} 級` : '未解鎖';
  const statusText = unit.isCombiner ? `${variants[activeIdx].label}・${baseStatus}` : baseStatus;

  const modal = document.createElement('div');
  modal.id = 'mecha-preview-modal';
  modal.className = 'modal-backdrop';

  modal.innerHTML = `
    <div class="modal-card mecha-preview-card" role="dialog" aria-modal="true" aria-labelledby="mecha-preview-title" style="--unit-accent:${escapeHtml(accent)};border-color:${escapeHtml(accent)};">
      <div class="mecha-preview-head">
        <div class="info-modal-title-wrap">
          <h2 id="mecha-preview-title" class="info-modal-title" style="color:${escapeHtml(accent)};">${escapeHtml(variants[activeIdx].title)}</h2>
          <span class="info-modal-badge">${escapeHtml(statusText)}</span>
        </div>
        <button type="button" class="info-modal-close" id="btn-preview-close" aria-label="關閉">✕</button>
      </div>

      <div class="mecha-preview-stage ${variants[activeIdx].isEvo ? 'is-evo' : ''}" id="mecha-preview-stage">
        <div class="mecha-preview-aura" aria-hidden="true"></div>
        <img class="mecha-preview-img" id="mecha-preview-img" src="${escapeHtml(variants[activeIdx].spriteUrl)}" alt="${escapeHtml(variants[activeIdx].title)}" />
        <div class="mecha-preview-pedestal" aria-hidden="true"></div>
      </div>

      ${variants.length > 1 ? `
        <div class="mecha-preview-tabs" role="tablist" aria-label="外觀切換">
          ${variants.map((v, idx) => `
            <button type="button" role="tab" class="mecha-preview-tab ${idx === activeIdx ? 'is-active' : ''}" data-preview-idx="${idx}" aria-selected="${idx === activeIdx ? 'true' : 'false'}">
              ${v.icon === 'sparkle' ? uiIcon('sparkle', { size: 14 }) : v.icon === 'mecha' ? uiIcon('mecha', { size: 14 }) : '🐾'}
              <span>${escapeHtml(v.label)}</span>
            </button>
          `).join('')}
        </div>
      ` : ''}

      <div class="modal-actions">
        <button type="button" class="btn-primary info-modal-ok" id="btn-preview-ok">關閉</button>
      </div>
    </div>
  `;

  const imgEl = modal.querySelector('#mecha-preview-img');
  const titleEl = modal.querySelector('#mecha-preview-title');
  const stageEl = modal.querySelector('#mecha-preview-stage');
  const tabEls = [...modal.querySelectorAll('[data-preview-idx]')];

  const selectVariant = (idx) => {
    if (idx < 0 || idx >= variants.length) return;
    activeIdx = idx;
    const v = variants[activeIdx];
    imgEl.src = v.spriteUrl;
    imgEl.alt = v.title;
    titleEl.textContent = v.title;
    stageEl.classList.toggle('is-evo', Boolean(v.isEvo));
    tabEls.forEach((btn, i) => {
      const selected = i === activeIdx;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  };

  tabEls.forEach((btn) => {
    btn.onclick = () => selectVariant(Number(btn.dataset.previewIdx));
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      cleanup();
    } else if (variants.length > 1 && e.key === 'ArrowRight') {
      selectVariant((activeIdx + 1) % variants.length);
    } else if (variants.length > 1 && e.key === 'ArrowLeft') {
      selectVariant((activeIdx - 1 + variants.length) % variants.length);
    }
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    modal.remove();
    if (activePreviewClose === cleanup) activePreviewClose = null;
  };

  activePreviewClose = cleanup;

  modal.onclick = (e) => {
    if (e.target === modal) cleanup();
  };
  modal.querySelector('#btn-preview-close').onclick = cleanup;
  modal.querySelector('#btn-preview-ok').onclick = cleanup;

  document.body.appendChild(modal);
  window.addEventListener('keydown', onKeyDown);
}

/**
 * Build showcase view model for a base cannon turret (used by modal & headless tests).
 * @param {object} turret - Entry from BASE_TURRETS
 * @param {object} [opts]
 * @param {number} [opts.level=1] - Current turret upgrade level
 * @param {boolean} [opts.unlocked=true] - Whether the player owns this turret
 * @param {string} [opts.spriteUrl=''] - Resolved WebP sprite URL
 */
export function buildTurretPreviewData(turret, { level = 1, unlocked = true, spriteUrl = '', statusText = '' } = {}) {
  if (!turret || !turret.id || !spriteUrl) return null;
  return {
    id: turret.id,
    title: turret.name || turret.id,
    accent: turret.color || '#38bdf8',
    statusText: statusText || (unlocked ? `${level} 級` : '未解鎖'),
    spriteUrl,
  };
}

/**
 * Open a large showcase modal for inspecting a base cannon turret's cel-shaded WebP artwork up close.
 * @param {object} opts
 * @param {object} opts.turret - Entry from BASE_TURRETS
 * @param {number} [opts.level=1] - Current turret upgrade level
 * @param {boolean} [opts.unlocked=true] - Whether the player owns this turret
 * @param {string} [opts.spriteUrl=''] - Resolved WebP sprite URL
 */
export function showTurretPreviewModal({ turret, level = 1, unlocked = true, spriteUrl = '', statusText = '' } = {}) {
  if (typeof document === 'undefined') return;
  const data = buildTurretPreviewData(turret, { level, unlocked, spriteUrl, statusText });
  if (!data) return;

  closeInfoModal();
  closeMechaPreviewModal();

  const modal = document.createElement('div');
  modal.id = 'mecha-preview-modal';
  modal.className = 'modal-backdrop';

  modal.innerHTML = `
    <div class="modal-card mecha-preview-card" role="dialog" aria-modal="true" aria-labelledby="mecha-preview-title" style="--unit-accent:${escapeHtml(data.accent)};border-color:${escapeHtml(data.accent)};">
      <div class="mecha-preview-head">
        <div class="info-modal-title-wrap">
          <h2 id="mecha-preview-title" class="info-modal-title" style="color:${escapeHtml(data.accent)};">${escapeHtml(data.title)}</h2>
          <span class="info-modal-badge">${escapeHtml(data.statusText)}</span>
        </div>
        <button type="button" class="info-modal-close" id="btn-preview-close" aria-label="關閉">✕</button>
      </div>

      <div class="mecha-preview-stage" id="mecha-preview-stage">
        <div class="mecha-preview-aura" aria-hidden="true"></div>
        <img class="mecha-preview-img" id="mecha-preview-img" src="${escapeHtml(data.spriteUrl)}" alt="${escapeHtml(data.title)}" />
        <div class="mecha-preview-pedestal" aria-hidden="true"></div>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn-primary info-modal-ok" id="btn-preview-ok">關閉</button>
      </div>
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') cleanup();
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    modal.remove();
    if (activePreviewClose === cleanup) activePreviewClose = null;
  };

  activePreviewClose = cleanup;

  modal.onclick = (e) => {
    if (e.target === modal) cleanup();
  };
  modal.querySelector('#btn-preview-close').onclick = cleanup;
  modal.querySelector('#btn-preview-ok').onclick = cleanup;

  document.body.appendChild(modal);
  window.addEventListener('keydown', onKeyDown);
}

export function buildBasePreviewData({
  title = '星鋼指揮堡',
  level = 0,
  maxLevel = 45,
  accent = '#38bdf8',
  spriteUrl = '',
} = {}) {
  if (!spriteUrl) return null;
  const lv = Math.max(0, Math.floor(Number(level) || 0));
  const cap = Math.max(0, Math.floor(Number(maxLevel) || 0));
  return {
    id: 'player_fortress',
    title,
    accent,
    statusText: cap > 0 ? `強化 ${lv}/${cap}` : `強化 ${lv}`,
    spriteUrl,
  };
}

export function showBasePreviewModal({
  title = '星鋼指揮堡',
  level = 0,
  maxLevel = 45,
  accent = '#38bdf8',
  spriteUrl = '',
} = {}) {
  const data = buildBasePreviewData({ title, level, maxLevel, accent, spriteUrl });
  if (!data) return;
  showTurretPreviewModal({
    turret: { id: data.id, name: data.title, color: data.accent },
    level,
    unlocked: true,
    spriteUrl: data.spriteUrl,
    statusText: data.statusText,
  });
}
