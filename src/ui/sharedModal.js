// Shared modal lifecycle helper unifying backdrop, Escape keydown, backdrop click,
// and idempotent cleanup across info, star-help, and reset-confirm modals.

const activeModals = new Map();

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function closeModalById(id) {
  if (typeof document === 'undefined') return;
  if (id && activeModals.has(id)) {
    const close = activeModals.get(id);
    close();
    return;
  }
  if (id) {
    const existing = document.getElementById(id);
    if (existing) existing.remove();
  }
}

/**
 * Opens a backdrop modal with unified Escape and backdrop-click dismissal.
 * Safe in headless Node environments (returns null when `document` is undefined).
 *
 * @param {object} opts
 * @param {string} [opts.id] - Optional DOM id; closes any existing modal with the same id first
 * @param {string} opts.html - Inner HTML for the backdrop container
 * @param {string} [opts.backdropClass='modal-backdrop'] - CSS class for the backdrop element
 * @param {boolean} [opts.closeOnBackdrop=true] - Close when clicking directly on the backdrop
 * @param {boolean} [opts.closeOnEscape=true] - Close when pressing Escape
 * @param {() => void} [opts.onClose] - Optional callback invoked once upon closing
 * @returns {{ modal: HTMLElement, close: () => void } | null}
 */
export function openModal({
  id = '',
  html = '',
  backdropClass = 'modal-backdrop',
  closeOnBackdrop = true,
  closeOnEscape = true,
  onClose = null,
} = {}) {
  if (typeof document === 'undefined') return null;

  if (id) {
    closeModalById(id);
  }

  const modal = document.createElement('div');
  if (id) modal.id = id;
  modal.className = backdropClass;
  modal.innerHTML = html;

  let closed = false;
  const onKeyDown = (e) => {
    if (e.key === 'Escape') close();
  };

  const close = () => {
    if (closed) return;
    closed = true;
    if (closeOnEscape && typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
    }
    modal.remove();
    if (id && activeModals.get(id) === close) {
      activeModals.delete(id);
    }
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  if (id) {
    activeModals.set(id, close);
  }

  if (closeOnBackdrop) {
    modal.onclick = (e) => {
      if (e.target === modal) close();
    };
  }

  document.body.appendChild(modal);
  if (closeOnEscape && typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  return { modal, close };
}
