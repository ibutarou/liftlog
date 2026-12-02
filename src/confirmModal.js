(function (root) {
  'use strict';

  /**
   * Provides an in-app confirmation modal replacing browser window.confirm() for reliable PWA/WebView behavior.
   */
  function createConfirmModal({ els }) {
    let activeResolve = null;
    let previousFocusEl = null;

    function setBackgroundInert(locked) {
      [els.appHeader, els.appMain, els.mobileBottomNav, els.intervalTimerBar, els.realtimeSaveBar].forEach(
        (node) => {
          if (!node) return;
          node.inert = locked;
          if (locked) {
            node.setAttribute('aria-hidden', 'true');
          } else {
            node.removeAttribute('aria-hidden');
          }
        }
      );
    }

    function handleModalEscape(ev) {
      if (ev.key === 'Escape' && activeResolve) {
        ev.preventDefault();
        closeWith(false);
      }
    }

    function handleModalScrollBlock(ev) {
      if (!activeResolve || !els.confirmActionModal) return;
      const dialog = els.confirmActionModal.querySelector('.modal-dialog');
      if (!dialog || !dialog.contains(ev.target)) {
        if (ev.cancelable) ev.preventDefault();
      }
    }

    function closeWith(result) {
      if (!els.confirmActionModal || !activeResolve) return;
      const resolve = activeResolve;
      activeResolve = null;

      els.confirmActionModal.hidden = true;
      document.documentElement.classList.remove('is-modal-open');
      document.body.classList.remove('is-modal-open');
      setBackgroundInert(false);
      window.removeEventListener('keydown', handleModalEscape);
      window.removeEventListener('wheel', handleModalScrollBlock);
      window.removeEventListener('touchmove', handleModalScrollBlock);

      if (previousFocusEl && typeof previousFocusEl.focus === 'function') {
        previousFocusEl.focus({ preventScroll: true });
      }
      previousFocusEl = null;
      resolve(Boolean(result));
    }

    function open({
      title = '確認',
      message = '',
      confirmLabel = '削除する',
      cancelLabel = 'キャンセル',
      isDanger = true,
    } = {}) {
      if (!els.confirmActionModal) {
        return Promise.resolve(false);
      }
      if (activeResolve) {
        closeWith(false);
      }

      previousFocusEl = document.activeElement;
      if (els.confirmModalTitle) els.confirmModalTitle.textContent = title;
      if (els.confirmModalMessage) els.confirmModalMessage.textContent = message;
      if (els.cancelConfirmModalBtn) els.cancelConfirmModalBtn.textContent = cancelLabel;
      if (els.okConfirmModalBtn) {
        els.okConfirmModalBtn.textContent = confirmLabel;
        els.okConfirmModalBtn.className = isDanger ? 'btn-danger-sm' : 'btn-primary-sm';
      }

      els.confirmActionModal.hidden = false;
      els.confirmActionModal.scrollTop = 0;
      document.documentElement.classList.add('is-modal-open');
      document.body.classList.add('is-modal-open');
      setBackgroundInert(true);

      window.addEventListener('keydown', handleModalEscape);
      window.addEventListener('wheel', handleModalScrollBlock, { passive: false });
      window.addEventListener('touchmove', handleModalScrollBlock, { passive: false });

      if (els.okConfirmModalBtn) {
        els.okConfirmModalBtn.focus({ preventScroll: true });
      }

      return new Promise((resolve) => {
        activeResolve = resolve;
      });
    }

    function bindEvents() {
      if (els.okConfirmModalBtn) {
        els.okConfirmModalBtn.addEventListener('click', () => closeWith(true));
      }
      if (els.cancelConfirmModalBtn) {
        els.cancelConfirmModalBtn.addEventListener('click', () => closeWith(false));
      }
      if (els.closeConfirmModalBtn) {
        els.closeConfirmModalBtn.addEventListener('click', () => closeWith(false));
      }
      if (els.confirmActionModal) {
        els.confirmActionModal.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-close-confirm-modal]')) {
            closeWith(false);
          }
        });
      }
    }

    return {
      open,
      bindEvents,
    };
  }

  const api = { createConfirmModal };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.ConfirmModal = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
