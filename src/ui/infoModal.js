// Shared "?" detail modal for both Classic and Multi-Lane lobby views.
// Keeps card faces clean & large-font for kids while preserving full details on demand.

import { uiIcon, uiStars, splitLeadingIcon } from './icons.js';

let activeCloseHandler = null;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderWithLeadingIcon(raw, size = 16) {
  const { iconKey, text } = splitLeadingIcon(raw);
  if (!iconKey) return escapeHtml(text);
  return `${uiIcon(iconKey, { size })}${escapeHtml(text)}`;
}

function renderBadge(badge) {
  const str = String(badge ?? '').trim();
  if (!str) return '';
  if (/^[⭐☆]+$/.test(str)) {
    const filled = (str.match(/⭐/g) || []).length;
    const total = filled + (str.match(/☆/g) || []).length;
    return uiStars(filled, total, 14);
  }
  return renderWithLeadingIcon(str, 14);
}

export function closeInfoModal() {
  if (typeof document === 'undefined') return;
  if (activeCloseHandler) {
    activeCloseHandler();
    activeCloseHandler = null;
  } else {
    const existing = document.getElementById('info-detail-modal');
    if (existing) existing.remove();
  }
}

/**
 * Show a kid-friendly high-contrast detail modal triggered by a "?" button.
 * @param {object} opts
 * @param {string} opts.title - Main heading text
 * @param {string} [opts.badge] - Optional status pill shown under/beside title
 * @param {string} [opts.accent] - Optional border/title accent CSS color
 * @param {string} [opts.summary] - Optional primary explanation paragraph
 * @param {Array<{label?: string, text: string, state?: 'active'|'locked'|'accent'|'neutral'}>} [opts.items] - Structured detail lines
 * @param {Array<{label: string, summary?: string, items: Array<{label?: string, text: string, state?: string}>}>} [opts.collapsibleSections] - Hidden-by-default detail groups toggled via an inline "?" button
 * @param {string} [opts.note] - Optional footer tip or lock requirement callout
 */
export function showInfoModal({
  title,
  badge = '',
  accent = '#38bdf8',
  summary = '',
  starRows = [],
  items = [],
  collapsibleSections = [],
  note = '',
}) {
  if (typeof document === 'undefined') return;
  closeInfoModal();

  const modal = document.createElement('div');
  modal.id = 'info-detail-modal';
  modal.className = 'modal-backdrop';

  const starRowsHtml = Array.isArray(starRows) && starRows.length > 0
    ? `
      <div class="info-star-grid">
        ${starRows.map((row) => {
          const trendCls = row.trend === 'up' ? 'is-up' : row.trend === 'down' ? 'is-down' : '';
          return `
            <div class="info-star-row ${trendCls}">
              <span class="info-star-label">${escapeHtml(row.label)}</span>
              <span class="info-star-pips" aria-label="${row.value} 顆星">${escapeHtml(row.starsText)}</span>
              <span class="info-star-delta">${escapeHtml(row.arrows || '')}</span>
            </div>
          `;
        }).join('')}
      </div>
    `
    : '';

  const renderItemCard = (item) => {
    const stateCls = item.state ? `is-${item.state}` : '';
    return `
      <div class="info-modal-item ${stateCls}">
        ${item.label ? `<div class="info-modal-item-label ui-inline">${renderWithLeadingIcon(item.label, 15)}</div>` : ''}
        <div class="info-modal-item-text">${escapeHtml(item.text)}</div>
      </div>
    `;
  };

  const itemsHtml = items.length > 0
    ? `
      <div class="info-modal-list">
        ${items.map(renderItemCard).join('')}
      </div>
    `
    : '';

  const sections = Array.isArray(collapsibleSections)
    ? collapsibleSections.filter((s) => s && Array.isArray(s.items) && s.items.length > 0)
    : [];

  const collapsibleHtml = sections.length > 0
    ? `
      <div class="info-collapsible-group">
        ${sections.map((sec, idx) => `
          <div class="info-collapsible" data-collapsible-idx="${idx}">
            <div class="info-collapsible-head">
              <div class="info-collapsible-title ui-inline">
                ${renderWithLeadingIcon(sec.label, 15)}
                ${sec.summary ? `<span class="info-collapsible-count">${escapeHtml(sec.summary)}</span>` : ''}
              </div>
              <button
                type="button"
                class="help-btn help-btn-sm info-collapsible-toggle"
                data-collapsible-toggle="${idx}"
                aria-expanded="false"
                aria-controls="info-collapsible-body-${idx}"
                title="展開詳細說明"
                aria-label="展開${escapeHtml(sec.label)}"
              >?</button>
            </div>
            <div class="info-collapsible-body" id="info-collapsible-body-${idx}" hidden>
              ${sec.items.map(renderItemCard).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `
    : '';

  modal.innerHTML = `
    <div class="modal-card info-modal-card" role="dialog" aria-modal="true" aria-labelledby="info-modal-title" style="border-color:${escapeHtml(accent)};">
      <div class="info-modal-head">
        <div class="info-modal-title-wrap">
          <h2 id="info-modal-title" class="info-modal-title ui-inline" style="color:${escapeHtml(accent)};">${renderWithLeadingIcon(title, 20)}</h2>
          ${badge ? `<span class="info-modal-badge ui-inline">${renderBadge(badge)}</span>` : ''}
        </div>
        <button type="button" class="info-modal-close" id="btn-info-close" aria-label="關閉">✕</button>
      </div>
      ${summary ? `<p class="info-modal-summary">${escapeHtml(summary)}</p>` : ''}
      ${starRowsHtml}
      ${itemsHtml}
      ${collapsibleHtml}
      ${note ? `<div class="info-modal-note ui-inline">${renderWithLeadingIcon(note, 15)}</div>` : ''}
      <div class="modal-actions">
        <button type="button" class="btn-primary info-modal-ok" id="btn-info-ok">知道了</button>
      </div>
    </div>
  `;

  modal.querySelectorAll('[data-collapsible-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const idx = btn.dataset.collapsibleToggle;
      const body = modal.querySelector(`#info-collapsible-body-${idx}`);
      if (!body) return;
      const nextOpen = body.hidden;
      body.hidden = !nextOpen;
      btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      btn.classList.toggle('is-open', nextOpen);
    };
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') cleanup();
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    modal.remove();
    if (activeCloseHandler === cleanup) activeCloseHandler = null;
  };

  activeCloseHandler = cleanup;

  modal.onclick = (e) => {
    if (e.target === modal) cleanup();
  };
  modal.querySelector('#btn-info-close').onclick = cleanup;
  modal.querySelector('#btn-info-ok').onclick = cleanup;

  document.body.appendChild(modal);
  window.addEventListener('keydown', onKeyDown);
}
