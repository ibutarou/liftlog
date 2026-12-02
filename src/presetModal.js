(function (root) {
  'use strict';

  /**
   * Controls the preset exercise editor modal, background scroll lock, and inert states.
   */
  function createPresetModal({ state, els, Storage, Constants, Calculations, Charts, showToast, onPresetsChanged }) {
    const { BODY_PARTS, BODY_PART_MAP } = Constants;
    const { normalizeExerciseName } = Calculations;
    const { escapeHtml } = Charts;

    function render() {
      if (!els.presetEditorModal) return;

      const targetPartId = BODY_PART_MAP[state.presetModalBodyPart] ? state.presetModalBodyPart : 'chest';
      state.presetModalBodyPart = targetPartId;
      const partObj = BODY_PART_MAP[targetPartId];
      const currentPresets = Array.isArray(state.exercisePresets[targetPartId])
        ? state.exercisePresets[targetPartId]
        : partObj
        ? [...partObj.presets]
        : [];

      if (els.presetModalPartTabs) {
        els.presetModalPartTabs.innerHTML = BODY_PARTS.map((part) => {
          const selected = part.id === targetPartId;
          return `
            <button
              type="button"
              class="part-pill ${selected ? 'is-selected' : ''}"
              data-modal-part="${escapeHtml(part.id)}"
              role="tab"
              aria-selected="${selected}"
              style="--part-color:${escapeHtml(part.color)};"
            >
              <span class="part-dot" style="background:${escapeHtml(part.color)}"></span>
              <span>${escapeHtml(part.label)}</span>
            </button>
          `;
        }).join('');
      }

      if (els.presetModalPartLabel) {
        els.presetModalPartLabel.textContent = `表示中の種目（${partObj ? partObj.label : ''}）`;
      }
      if (els.presetModalCount) {
        els.presetModalCount.textContent = `${currentPresets.length} 件`;
      }

      if (els.presetModalChips) {
        if (currentPresets.length === 0) {
          els.presetModalChips.innerHTML =
            '<span class="preset-empty-hint">表示中の種目はありません。下の欄から追加してください。</span>';
        } else {
          els.presetModalChips.innerHTML = currentPresets
            .map(
              (name) => `
                <button
                  type="button"
                  class="chip-btn is-editable"
                  data-remove-preset="${escapeHtml(name)}"
                  aria-label="${escapeHtml(name)}をショートカットから削除"
                >
                  <span>${escapeHtml(name)}</span>
                  <span class="chip-remove-icon" aria-hidden="true">×</span>
                </button>
              `
            )
            .join('');
        }
      }

      if (els.presetFromHistoryRow) {
        const presetKeys = new Set(currentPresets.map((n) => normalizeExerciseName(n)));
        const recordedForPart = [];
        const seenRecorded = new Set();
        for (const w of state.workouts) {
          if (w.bodyPart !== targetPartId || !w.exerciseName) continue;
          const key = normalizeExerciseName(w.exerciseName);
          if (!presetKeys.has(key) && !seenRecorded.has(key)) {
            seenRecorded.add(key);
            recordedForPart.push(w.exerciseName.trim());
          }
        }
        const candidates = recordedForPart.slice(0, 6);
        if (candidates.length > 0) {
          els.presetFromHistoryRow.hidden = false;
          els.presetFromHistoryRow.innerHTML = `
            <span class="preset-from-history-label">履歴から追加：</span>
            <div class="preset-from-history-chips">
              ${candidates
                .map(
                  (name) =>
                    `<button type="button" class="chip-btn is-suggestion" data-add-history-preset="${escapeHtml(name)}">＋ ${escapeHtml(name)}</button>`
                )
                .join('')}
            </div>
          `;
        } else {
          els.presetFromHistoryRow.hidden = true;
          els.presetFromHistoryRow.innerHTML = '';
        }
      }
    }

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
      if (ev.key === 'Escape' && state.isPresetModalOpen) {
        ev.preventDefault();
        close();
      }
    }

    function handleModalScrollBlock(ev) {
      if (!state.isPresetModalOpen) return;
      const dialog = els.presetEditorModal.querySelector('.modal-dialog');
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

    function open() {
      if (!els.presetEditorModal || state.isPresetModalOpen) return;
      state.isPresetModalOpen = true;
      state.presetModalBodyPart = state.selectedBodyPart;
      render();
      els.presetEditorModal.hidden = false;
      els.presetEditorModal.scrollTop = 0;
      document.documentElement.classList.add('is-modal-open');
      document.body.classList.add('is-modal-open');
      setBackgroundInert(true);
      if (els.togglePresetEditBtn) {
        els.togglePresetEditBtn.setAttribute('aria-expanded', 'true');
      }
      window.addEventListener('keydown', handleModalEscape);
      window.addEventListener('wheel', handleModalScrollBlock, { passive: false });
      window.addEventListener('touchmove', handleModalScrollBlock, { passive: false });
      if (els.newPresetInput) {
        els.newPresetInput.value = '';
        els.newPresetInput.focus({ preventScroll: true });
      }
    }

    function close() {
      if (!els.presetEditorModal || !state.isPresetModalOpen) return;
      state.isPresetModalOpen = false;
      els.presetEditorModal.hidden = true;
      document.documentElement.classList.remove('is-modal-open');
      document.body.classList.remove('is-modal-open');
      setBackgroundInert(false);
      window.removeEventListener('keydown', handleModalEscape);
      window.removeEventListener('wheel', handleModalScrollBlock);
      window.removeEventListener('touchmove', handleModalScrollBlock);
      onPresetsChanged();
      if (els.togglePresetEditBtn) {
        els.togglePresetEditBtn.focus({ preventScroll: true });
      }
    }

    function handleAddPreset(rawName) {
      const targetPart = state.presetModalBodyPart;
      const result = Storage.addPresetExercise(state.exercisePresets, targetPart, rawName);
      if (result.added) {
        state.exercisePresets = result.presets;
        if (els.newPresetInput) {
          els.newPresetInput.value = '';
          els.newPresetInput.focus();
        }
        render();
        onPresetsChanged();
        showToast(`「${rawName.trim()}」をよく使う種目に追加しました`, false);
      } else if (result.reason === 'duplicate') {
        showToast('その種目はすでに登録されています', false);
      } else if (result.reason === 'empty') {
        if (els.newPresetInput) els.newPresetInput.focus();
      }
    }

    function bindEvents() {
      if (els.togglePresetEditBtn) {
        els.togglePresetEditBtn.addEventListener('click', open);
      }
      if (els.closePresetModalBtn) {
        els.closePresetModalBtn.addEventListener('click', close);
      }
      if (els.donePresetEditBtn) {
        els.donePresetEditBtn.addEventListener('click', close);
      }

      if (els.presetEditorModal) {
        els.presetEditorModal.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-close-preset-modal]')) {
            close();
          }
        });
      }

      if (els.presetModalPartTabs) {
        els.presetModalPartTabs.addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-modal-part]');
          if (!btn) return;
          state.presetModalBodyPart = btn.dataset.modalPart;
          render();
        });
      }

      if (els.presetModalChips) {
        els.presetModalChips.addEventListener('click', (ev) => {
          const removeBtn = ev.target.closest('[data-remove-preset]');
          if (!removeBtn) return;
          const targetName = removeBtn.dataset.removePreset;
          state.exercisePresets = Storage.removePresetExercise(
            state.exercisePresets,
            state.presetModalBodyPart,
            targetName
          );
          render();
          onPresetsChanged();
          showToast(`「${targetName}」をよく使う種目から削除しました`, false);
        });
      }

      if (els.addPresetBtn) {
        els.addPresetBtn.addEventListener('click', () => {
          handleAddPreset(els.newPresetInput ? els.newPresetInput.value : '');
        });
      }

      if (els.newPresetInput) {
        els.newPresetInput.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            handleAddPreset(els.newPresetInput.value);
          }
        });
      }

      if (els.presetFromHistoryRow) {
        els.presetFromHistoryRow.addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-add-history-preset]');
          if (!btn) return;
          handleAddPreset(btn.dataset.addHistoryPreset);
        });
      }

      if (els.resetPresetsBtn) {
        els.resetPresetsBtn.addEventListener('click', () => {
          state.exercisePresets = Storage.resetBodyPartPresets(
            state.exercisePresets,
            state.presetModalBodyPart
          );
          render();
          onPresetsChanged();
          showToast('この部位のよく使う種目を初期値に戻しました', false);
        });
      }
    }

    return {
      render,
      open,
      close,
      bindEvents,
    };
  }

  const api = { createPresetModal };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.PresetModal = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
