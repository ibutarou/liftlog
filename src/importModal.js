(function (root) {
  'use strict';

  /**
   * Controls JSON workout file selection, validation feedback banner, and merge/replace confirmation modal.
   */
  function createImportModal({ state, els, Storage, Charts, showToast, onImported }) {
    const { escapeHtml } = Charts;

    let pendingImport = null;
    let isOpen = false;

    function setBackgroundInert(locked) {
      [els.appHeader, els.appMain, els.mobileBottomNav, els.intervalTimerBar].forEach((node) => {
        if (!node) return;
        node.inert = locked;
        if (locked) {
          node.setAttribute('aria-hidden', 'true');
        } else {
          node.removeAttribute('aria-hidden');
        }
      });
    }

    function handleModalEscape(ev) {
      if (ev.key === 'Escape' && isOpen) {
        ev.preventDefault();
        closeModal();
      }
    }

    function handleModalScrollBlock(ev) {
      if (!isOpen || !els.importJsonModal) return;
      const dialog = els.importJsonModal.querySelector('.modal-dialog');
      if (!dialog || !dialog.contains(ev.target)) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (dialog.scrollHeight <= dialog.clientHeight + 1) {
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (ev.type === 'wheel') {
        const atTop = dialog.scrollTop <= 0 && ev.deltaY < 0;
        const atBottom =
          dialog.scrollTop + dialog.clientHeight >= dialog.scrollHeight - 1 && ev.deltaY > 0;
        if (atTop || atBottom) {
          if (ev.cancelable) ev.preventDefault();
        }
      }
    }

    function hideStatusBanner() {
      if (!els.historyImportStatus) return;
      els.historyImportStatus.hidden = true;
      els.historyImportStatus.className = 'import-status-banner';
      els.historyImportStatus.innerHTML = '';
    }

    function showStatusBanner(level, title, details) {
      if (!els.historyImportStatus) return;
      const resolvedLevel = level === 'error' || level === 'warning' ? level : 'success';
      els.historyImportStatus.hidden = false;
      els.historyImportStatus.className = `import-status-banner is-${resolvedLevel}`;
      const detailsHtml = details
        ? `<div class="import-status-details">${escapeHtml(details)}</div>`
        : '';
      els.historyImportStatus.innerHTML = `
        <div class="import-status-content">
          <div class="import-status-title">${escapeHtml(title)}</div>
          ${detailsHtml}
        </div>
        <button type="button" class="import-status-close" data-dismiss-import-status aria-label="通知を閉じる">×</button>
      `;
    }

    function readFileText(file) {
      if (file && typeof file.text === 'function') {
        return file.text();
      }
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
        reader.readAsText(file, 'utf-8');
      });
    }

    function openModal(fileName, parsed) {
      if (!els.importJsonModal) return;
      pendingImport = { fileName, parsed };
      isOpen = true;

      if (els.importModalFileName) {
        els.importModalFileName.textContent = `ファイル：${fileName}`;
      }

      if (els.importModalSummary) {
        const currentCount = Array.isArray(state.workouts) ? state.workouts.length : 0;
        els.importModalSummary.innerHTML = `
          <div class="import-summary-stat">
            <span class="import-summary-label">読み込み対象</span>
            <strong class="import-summary-value">${escapeHtml(parsed.validCount)} 件</strong>
          </div>
          <div class="import-summary-stat">
            <span class="import-summary-label">現在の記録数</span>
            <strong class="import-summary-value">${escapeHtml(currentCount)} 件</strong>
          </div>
        `;
      }

      if (els.importModalWarnings) {
        if (parsed.skippedCount > 0) {
          const previewReasons = parsed.skippedReasons.slice(0, 5);
          const extra = parsed.skippedReasons.length - previewReasons.length;
          els.importModalWarnings.hidden = false;
          els.importModalWarnings.innerHTML = `
            <div class="import-warning-title">不正・必須項目不足のため ${escapeHtml(parsed.skippedCount)} 件はスキップされます</div>
            <ul class="import-skip-list">
              ${previewReasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
              ${extra > 0 ? `<li>…ほか ${escapeHtml(extra)} 件</li>` : ''}
            </ul>
          `;
        } else {
          els.importModalWarnings.hidden = true;
          els.importModalWarnings.innerHTML = '';
        }
      }

      const defaultRadio = els.importJsonModal.querySelector('input[name="importMode"][value="merge"]');
      if (defaultRadio) {
        defaultRadio.checked = true;
      }

      if (els.importSettingsSection) {
        if (parsed.hasSettings) {
          const labels = [];
          if (parsed.importedPresets) labels.push('よく使う種目');
          if (parsed.importedTimerPrefs) labels.push('タイマー設定');
          els.importSettingsSection.hidden = false;
          if (els.importSettingsCheckbox) {
            els.importSettingsCheckbox.checked = true;
          }
          if (els.importSettingsLabel) {
            els.importSettingsLabel.textContent = `${labels.join('・')}も一緒に読み込む`;
          }
        } else {
          els.importSettingsSection.hidden = true;
        }
      }

      els.importJsonModal.hidden = false;
      els.importJsonModal.scrollTop = 0;
      document.documentElement.classList.add('is-modal-open');
      document.body.classList.add('is-modal-open');
      setBackgroundInert(true);

      window.addEventListener('keydown', handleModalEscape);
      window.addEventListener('wheel', handleModalScrollBlock, { passive: false });
      window.addEventListener('touchmove', handleModalScrollBlock, { passive: false });

      if (els.confirmImportBtn) {
        els.confirmImportBtn.focus({ preventScroll: true });
      }
    }

    function closeModal() {
      if (!els.importJsonModal || !isOpen) return;
      isOpen = false;
      pendingImport = null;
      els.importJsonModal.hidden = true;
      document.documentElement.classList.remove('is-modal-open');
      document.body.classList.remove('is-modal-open');
      setBackgroundInert(false);
      window.removeEventListener('keydown', handleModalEscape);
      window.removeEventListener('wheel', handleModalScrollBlock);
      window.removeEventListener('touchmove', handleModalScrollBlock);
      if (els.importJsonBtn) {
        els.importJsonBtn.focus({ preventScroll: true });
      }
    }

    async function handleFileSelected(file) {
      if (!file) return;
      let text;
      try {
        text = await readFileText(file);
      } catch {
        const msg = 'JSONファイルの読み込みに失敗しました。';
        showStatusBanner('error', msg, `ファイル「${file.name}」を開けませんでした。`);
        showToast(msg, 'error');
        return;
      }

      const parsed = Storage.parseWorkoutsJson(text);
      if (!parsed.ok) {
        let details = '';
        if (parsed.skippedReasons && parsed.skippedReasons.length > 0) {
          const preview = parsed.skippedReasons.slice(0, 3).join(' / ');
          const rest = parsed.skippedReasons.length - 3;
          details = rest > 0 ? `${preview}（ほか${rest}件）` : preview;
        }
        showStatusBanner('error', parsed.error, details);
        showToast(parsed.error, 'error');
        return;
      }

      hideStatusBanner();
      openModal(file.name, parsed);
    }

    function handleConfirmImport() {
      if (!pendingImport || !pendingImport.parsed || !els.importJsonModal) return;

      const selectedRadio = els.importJsonModal.querySelector('input[name="importMode"]:checked');
      const mode = selectedRadio && selectedRadio.value === 'replace' ? 'replace' : 'merge';
      const parsed = pendingImport.parsed;

      const result = Storage.applyImportedWorkouts(state.workouts, parsed.workouts, mode);
      state.workouts = result.workouts;

      const appliedSettingsLabels = [];
      if (
        parsed.hasSettings &&
        els.importSettingsCheckbox &&
        els.importSettingsCheckbox.checked &&
        typeof Storage.applyImportedSettings === 'function'
      ) {
        const appliedSettings = Storage.applyImportedSettings({
          presets: parsed.importedPresets,
          timerPrefs: parsed.importedTimerPrefs,
        });
        if (appliedSettings.presets) {
          state.exercisePresets = appliedSettings.presets;
          appliedSettingsLabels.push('よく使う種目');
        }
        if (appliedSettings.timerPrefs) {
          state.timer.durationSec = appliedSettings.timerPrefs.durationSec;
          state.timer.muted = appliedSettings.timerPrefs.muted;
          state.timer.autoStart = appliedSettings.timerPrefs.autoStart;
          if (state.timer.status === 'idle') {
            state.timer.remainingMs = appliedSettings.timerPrefs.durationSec * 1000;
          }
          appliedSettingsLabels.push('タイマー設定');
        }
      }

      let title;
      if (mode === 'replace') {
        title = `${result.addedCount}件のデータで上書き読み込みしました。`;
      } else if (result.addedCount > 0) {
        title = `${result.addedCount}件の記録を追加しました（合計 ${result.totalCount}件）。`;
      } else {
        title = `すべての有効データはすでに登録済みでした（合計 ${result.totalCount}件）。`;
      }

      const detailParts = [];
      if (appliedSettingsLabels.length > 0) {
        detailParts.push(`設定反映: ${appliedSettingsLabels.join('・')}`);
      }
      if (result.duplicateCount > 0) {
        detailParts.push(`重複ID ${result.duplicateCount}件をスキップ`);
      }
      if (parsed.skippedCount > 0) {
        detailParts.push(`形式・項目不正 ${parsed.skippedCount}件をスキップ`);
      }
      const details = detailParts.join(' ／ ');
      const bannerLevel = parsed.skippedCount > 0 ? 'warning' : 'success';
      const saveError = typeof Storage.getLastStorageError === 'function' ? Storage.getLastStorageError() : null;

      closeModal();
      onImported(result, parsed, { settingsApplied: appliedSettingsLabels.length > 0 });
      if (!saveError) {
        showStatusBanner(bannerLevel, title, details);
        showToast(details ? `${title}（${details}）` : title, false);
      }
    }

    function bindEvents() {
      if (els.importJsonBtn && els.importJsonFileInput) {
        els.importJsonBtn.addEventListener('click', () => {
          els.importJsonFileInput.click();
        });

        els.importJsonFileInput.addEventListener('change', () => {
          const file = els.importJsonFileInput.files && els.importJsonFileInput.files[0];
          els.importJsonFileInput.value = '';
          if (file) {
            handleFileSelected(file);
          }
        });
      }

      if (els.closeImportModalBtn) {
        els.closeImportModalBtn.addEventListener('click', closeModal);
      }
      if (els.cancelImportModalBtn) {
        els.cancelImportModalBtn.addEventListener('click', closeModal);
      }
      if (els.importJsonModal) {
        els.importJsonModal.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-close-import-modal]')) {
            closeModal();
          }
        });
      }
      if (els.confirmImportBtn) {
        els.confirmImportBtn.addEventListener('click', handleConfirmImport);
      }
      if (els.historyImportStatus) {
        els.historyImportStatus.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-dismiss-import-status]')) {
            hideStatusBanner();
          }
        });
      }
    }

    return {
      bindEvents,
      hideStatusBanner,
    };
  }

  const api = { createImportModal };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.ImportModal = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
