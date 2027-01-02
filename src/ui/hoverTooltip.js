let initialized = false;
let tooltipEl = null;
let activeTarget = null;

/**
 * Pure helper to resolve hover/focus tooltip text for an element.
 * Priority: data-tip > title > stashed data-native-title.
 * @param {Element | { getAttribute?: (k: string) => string | null, dataset?: Record<string, string> } | null} el
 * @returns {string}
 */
export function resolveTooltipText(el) {
  if (!el) return '';
  const dataTip = typeof el.getAttribute === 'function' ? el.getAttribute('data-tip') : '';
  if (dataTip && dataTip.trim()) return dataTip.trim();
  const titleAttr = typeof el.getAttribute === 'function' ? el.getAttribute('title') : '';
  if (titleAttr && titleAttr.trim()) return titleAttr.trim();
  const nativeTitle = el.dataset?.nativeTitle || '';
  if (nativeTitle && nativeTitle.trim()) return nativeTitle.trim();
  return '';
}

function restoreNativeTitle(el) {
  if (!el || !el.dataset || el.dataset.nativeTitle === undefined) return;
  if (el.isConnected && !el.hasAttribute('title')) {
    el.setAttribute('title', el.dataset.nativeTitle);
  }
  delete el.dataset.nativeTitle;
}

function ensureTooltipEl() {
  if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
  const el = document.createElement('div');
  el.id = 'ui-hover-tooltip';
  el.className = 'ui-hover-tooltip';
  el.setAttribute('role', 'tooltip');
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  tooltipEl = el;
  return el;
}

function positionTooltip(target, tip) {
  const rect = target.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    hideHoverTooltip();
    return;
  }

  const tipW = tip.offsetWidth;
  const tipH = tip.offsetHeight;
  const vw = window.innerWidth;
  const gap = 9;
  const margin = 8;

  const placeBelow = rect.top < 76 || rect.top - tipH - gap < margin;
  const top = placeBelow ? rect.bottom + gap : rect.top - tipH - gap;

  let left = rect.left + rect.width / 2 - tipW / 2;
  left = Math.max(margin, Math.min(vw - tipW - margin, left));

  const arrowX = Math.max(14, Math.min(tipW - 14, rect.left + rect.width / 2 - left));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tip.style.setProperty('--tip-arrow-x', `${Math.round(arrowX)}px`);
  tip.classList.toggle('is-below', placeBelow);
  tip.classList.toggle('is-above', !placeBelow);
}

function showTooltipFor(target) {
  if (!target) {
    hideHoverTooltip();
    return;
  }
  const text = resolveTooltipText(target);
  if (!text) {
    hideHoverTooltip();
    return;
  }

  if (activeTarget && activeTarget !== target) {
    restoreNativeTitle(activeTarget);
  }
  activeTarget = target;

  if (target.hasAttribute('title')) {
    target.dataset.nativeTitle = target.getAttribute('title') || '';
    target.removeAttribute('title');
  }

  const tip = ensureTooltipEl();
  tip.textContent = text;
  tip.classList.add('is-visible');
  tip.setAttribute('aria-hidden', 'false');
  positionTooltip(target, tip);
}

/**
 * Hides the shared floating tooltip and restores any stashed native title attribute.
 */
export function hideHoverTooltip() {
  if (activeTarget) {
    restoreNativeTitle(activeTarget);
    activeTarget = null;
  }
  if (tooltipEl) {
    tooltipEl.classList.remove('is-visible', 'is-above', 'is-below');
    tooltipEl.setAttribute('aria-hidden', 'true');
  }
}

/**
 * Updates the visible tooltip text and position if `target` is currently hovered/focused.
 * Safe in headless Node environments.
 */
export function refreshHoverTooltipIfActive(target) {
  if (!target || target !== activeTarget || !tooltipEl || !tooltipEl.classList.contains('is-visible')) {
    return;
  }
  const text = resolveTooltipText(target);
  if (!text) {
    hideHoverTooltip();
    return;
  }
  tooltipEl.textContent = text;
  positionTooltip(target, tooltipEl);
}

function findTooltipTarget(node) {
  if (!node || typeof node.closest !== 'function') return null;
  return node.closest('[data-tip], [title], [data-native-title]');
}

/**
 * Initializes global delegated hover/focus tooltips once. Safe in headless Node.
 */
export function initHoverTooltips() {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = findTooltipTarget(e.target);
    if (!target) {
      hideHoverTooltip();
      return;
    }
    if (target === activeTarget) return;
    showTooltipFor(target);
  });

  document.addEventListener('pointerout', (e) => {
    if (!activeTarget) return;
    const related = e.relatedTarget;
    if (related && activeTarget.contains(related)) return;
    if (findTooltipTarget(related) === activeTarget) return;
    hideHoverTooltip();
  });

  document.addEventListener('pointerdown', () => {
    hideHoverTooltip();
  });

  document.addEventListener('focusin', (e) => {
    const target = findTooltipTarget(e.target);
    if (!target) {
      hideHoverTooltip();
      return;
    }
    if (typeof target.matches === 'function' && !target.matches(':focus-visible')) {
      return;
    }
    showTooltipFor(target);
  });

  document.addEventListener('focusout', (e) => {
    if (!activeTarget) return;
    const related = e.relatedTarget;
    if (related && activeTarget.contains(related)) return;
    hideHoverTooltip();
  });

  window.addEventListener('scroll', hideHoverTooltip, true);
  window.addEventListener('resize', hideHoverTooltip);
  window.addEventListener('blur', hideHoverTooltip);
}
