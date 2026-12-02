(function (root) {
  'use strict';

  /**
   * Controls the record tab: body part pills, preset shortcuts, set-by-set realtime entry,
   * weight slider, mobile steppers, previous-session field copying, edit mode, and save.
   */
  function createRecordController({
    state,
    els,
    Storage,
    Constants,
    Calculations,
    Charts,
    Icons,
    showToast,
    onWorkoutSaved,
    onTimerAutoStart,
    onToggleAutoStart,
    onEditStarted,
    onDateChanged,
    onWorkoutCompleted,
    confirmAction,
  }) {
    const { BODY_PARTS, BODY_PART_MAP, REALTIME_CONFIG } = Constants;
    const {
      formatLocalDate,
      calculateOneRM,
      getPreviousSessionSets,
      validateRealtimeSet,
      buildWorkoutsFromRealtimeSets,
      applyPreviousSessionField,
      buildInitialRealtimeSets,
      getNextSetInitialValues,
      inheritFromPreviousSet,
      stepSetFieldValue,
      formatSliderWeight,
      formatWeightDisplay,
      computeWeightSliderBounds,
      evaluateNewRecordPR,
      evaluateSessionPR,
      normalizeExerciseName,
    } = Calculations;
    const { escapeHtml, formatNumber } = Charts;
    const { UI_ICONS } = Icons;

    function createDefaultRealtimeSets() {
      return Array.from({ length: REALTIME_CONFIG.defaultSetCount }, () => ({
        weight: '',
        reps: '',
        completed: false,
      }));
    }

    function isSetsUntouched() {
      return state.realtime.sets.every(
        (row) => !row.completed && !String(row.weight ?? '').trim() && !String(row.reps ?? '').trim()
      );
    }

    function isSetsAutoPrefillReplaceable() {
      return (
        Boolean(state.realtime.prefilledForExercise) &&
        state.realtime.sets.every((row) => !row.completed && Boolean(row.isAutoPrefilled))
      );
    }

    function applyAutoPrefillIfUntouched(exerciseName) {
      if (state.editingId) return;
      const trimmed = typeof exerciseName === 'string' ? exerciseName.trim() : '';
      if (!trimmed) {
        if (isSetsAutoPrefillReplaceable()) {
          state.realtime.sets = createDefaultRealtimeSets();
          state.realtime.prefilledForExercise = '';
        }
        return;
      }

      if (!isSetsUntouched() && !isSetsAutoPrefillReplaceable()) {
        return;
      }

      const prevSession = getPreviousSessionSets(state.workouts, trimmed);
      if (prevSession) {
        state.realtime.sets = buildInitialRealtimeSets(prevSession, REALTIME_CONFIG.defaultSetCount).map(
          (row) => ({
            ...row,
            isAutoPrefilled: true,
          })
        );
        state.realtime.prefilledForExercise = normalizeExerciseName(trimmed);
      } else if (isSetsAutoPrefillReplaceable()) {
        state.realtime.sets = createDefaultRealtimeSets();
        state.realtime.prefilledForExercise = '';
      }
    }

    function clearAutoPrefillFlag(idx) {
      state.realtime.prefilledForExercise = '';
      if (typeof idx === 'number' && state.realtime.sets[idx]) {
        state.realtime.sets[idx].isAutoPrefilled = false;
      }
    }

    function persistRealtimeDraft() {
      if (state.editingId) return;
      Storage.saveRealtimeDraft({
        bodyPart: state.selectedBodyPart,
        exerciseName: els.inputExercise ? els.inputExercise.value.trim() : state.realtime.exerciseName,
        memo: els.realtimeMemo ? els.realtimeMemo.value : state.realtime.memo,
        sets: state.realtime.sets,
      });
    }

    function renderBodyPartPills() {
      els.bodyPartSelector.innerHTML = BODY_PARTS.map((part) => {
        const selected = part.id === state.selectedBodyPart;
        return `
          <button
            type="button"
            class="part-pill ${selected ? 'is-selected' : ''}"
            data-body-part="${escapeHtml(part.id)}"
            role="radio"
            aria-checked="${selected}"
            style="--part-color:${escapeHtml(part.color)};"
          >
            <span class="part-dot" style="background:${escapeHtml(part.color)}"></span>
            <span>${escapeHtml(part.label)}</span>
          </button>
        `;
      }).join('');
    }

    function renderExerciseSuggestions() {
      const partObj = BODY_PART_MAP[state.selectedBodyPart];
      const currentPresets = Array.isArray(state.exercisePresets[state.selectedBodyPart])
        ? state.exercisePresets[state.selectedBodyPart]
        : partObj
        ? [...partObj.presets]
        : [];

      const uniqueNames = new Set(currentPresets);
      state.workouts.forEach((w) => {
        if (w.bodyPart === state.selectedBodyPart && w.exerciseName) {
          uniqueNames.add(w.exerciseName);
        }
      });
      state.workouts.forEach((w) => {
        if (w.exerciseName) uniqueNames.add(w.exerciseName);
      });

      els.exerciseSuggestions.innerHTML = Array.from(uniqueNames)
        .map((name) => `<option value="${escapeHtml(name)}"></option>`)
        .join('');

      const partLabel = partObj ? partObj.label : '';
      if (els.presetChipsLabel) {
        els.presetChipsLabel.textContent = `よく使う種目（${partLabel}）`;
      }
      if (els.togglePresetEditBtn) {
        els.togglePresetEditBtn.setAttribute('aria-expanded', String(state.isPresetModalOpen));
      }

      if (currentPresets.length === 0) {
        els.presetExerciseChips.innerHTML =
          '<span class="preset-empty-hint">よく使う種目は未設定です（「編集」から追加できます）。</span>';
        return;
      }

      const currentNormalized = normalizeExerciseName(els.inputExercise.value);
      els.presetExerciseChips.innerHTML = currentPresets
        .map((name) => {
          const isCurrent = normalizeExerciseName(name) === currentNormalized && currentNormalized !== '';
          return `<button type="button" class="chip-btn ${isCurrent ? 'is-active' : ''}" data-preset-exercise="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
        })
        .join('');
    }

    function updateRealtimeProgressSummary() {
      if (!els.realtimeProgressSummary) return;
      let completedCount = 0;
      let completedVolume = 0;
      let bestOneRM = 0;
      for (const row of state.realtime.sets) {
        if (row && row.completed) {
          const check = validateRealtimeSet({ weightRaw: row.weight, repsRaw: row.reps });
          if (check.valid) {
            completedCount += 1;
            completedVolume = Math.round((completedVolume + check.weight * check.reps) * 10) / 10;
            const rm = calculateOneRM(check.weight, check.reps);
            if (rm > bestOneRM) bestOneRM = rm;
          }
        }
      }
      els.realtimeProgressSummary.innerHTML = `
        <span>完了: <strong>${completedCount} / ${state.realtime.sets.length}</strong> set</span>
        <span class="rt-summary-sep" aria-hidden="true">·</span>
        <span>合計: <strong>${escapeHtml(formatNumber(completedVolume))} kg</strong></span>
        ${bestOneRM > 0 ? `<span class="rt-summary-sep" aria-hidden="true">·</span><span>1RM: <strong>${escapeHtml(formatNumber(bestOneRM))} kg</strong></span>` : ''}
      `;
      if (els.realtimeSaveStatus) {
        els.realtimeSaveStatus.innerHTML = `
          <span>完了 <strong>${completedCount}/${state.realtime.sets.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>合計 <strong>${escapeHtml(formatNumber(completedVolume))}kg</strong></span>
        `;
      }
    }

    function renderAutoTimerSwitch() {
      if (!els.realtimeAutoTimerToggle) return;
      const isOn = Boolean(state.timer.autoStart);
      els.realtimeAutoTimerToggle.setAttribute('aria-checked', String(isOn));
      els.realtimeAutoTimerToggle.classList.toggle('is-on', isOn);
      const pill = els.realtimeAutoTimerToggle.querySelector('.rt-switch-pill');
      if (pill) {
        pill.textContent = isOn ? 'ON' : 'OFF';
      }
    }

    function renderRealtimeMode() {
      if (!els.realtimeFormBody) return;
      const exerciseName = els.inputExercise ? els.inputExercise.value.trim() : '';
      const prevSession = getPreviousSessionSets(state.workouts, exerciseName);

      if (els.realtimePrevBar) {
        if (!exerciseName) {
          els.realtimePrevBar.innerHTML =
            '<span class="rt-prev-hint">種目を選択すると前回の重量・回数を別々にコピーできます</span>';
        } else if (!prevSession) {
          els.realtimePrevBar.innerHTML = `<span class="rt-prev-hint">「<strong>${escapeHtml(exerciseName)}</strong>」の過去記録はまだありません（初回）</span>`;
        } else {
          els.realtimePrevBar.innerHTML = `
            <div class="rt-prev-info">
              <span class="prev-record-badge">前回 ${escapeHtml(prevSession.date)}</span>
              <span class="rt-prev-summary">${escapeHtml(prevSession.sets.length)}セット記録</span>
            </div>
            <div class="rt-prev-actions">
              <button type="button" id="copyAllPrevWeightBtn" class="copy-prev-btn">重量をコピー</button>
              <button type="button" id="copyAllPrevRepsBtn" class="copy-prev-btn">回数をコピー</button>
            </div>
          `;
        }
      }

      renderAutoTimerSwitch();
      updateRealtimeProgressSummary();

      if (els.realtimeSetsList) {
        const canRemove = state.realtime.sets.length > 1;
        const wStep = REALTIME_CONFIG.weightStepKg;
        const rStep = REALTIME_CONFIG.repsStep;
        els.realtimeSetsList.innerHTML = state.realtime.sets
          .map((row, idx) => {
            const prevSet = prevSession && prevSession.sets[idx] ? prevSession.sets[idx] : null;
            const prevRow = idx > 0 ? state.realtime.sets[idx - 1] : null;
            const hasPrevRowValues = Boolean(
              prevRow &&
                (String(prevRow.weight ?? '').trim() !== '' || String(prevRow.reps ?? '').trim() !== '')
            );

            const prevPillsHtml = prevSet
              ? `<span class="rt-ref-group">
                   <span class="rt-ref-tag">前回</span>
                   <button type="button" class="rt-prev-pill" data-copy-prev-weight="${idx}" title="前回の重量のみコピー">${escapeHtml(formatWeightDisplay(prevSet.weight, formatNumber))}</button>
                   <button type="button" class="rt-prev-pill" data-copy-prev-reps="${idx}" title="前回の回数のみコピー">${escapeHtml(prevSet.reps)}回</button>
                 </span>`
              : '<span class="rt-prev-empty">前回: —</span>';

            const inheritBtnHtml =
              idx > 0
                ? `<button type="button" class="rt-inherit-prev-btn" data-copy-prev-row="${idx}" ${hasPrevRowValues ? '' : 'disabled'} title="1つ前のセットから重量と回数を引き継ぐ">↑ 前セット</button>`
                : '';

            const weightPlaceholder = '—';
            const repsPlaceholder = '—';
            const sliderBounds = computeWeightSliderBounds(row.weight);
            const isSliderOpen = state.realtime.activeWeightIdx === idx;
            const sliderValText = `${escapeHtml(formatSliderWeight(row.weight))} kg`;
            const isZeroWeight =
              String(row.weight ?? '').trim() !== '' &&
              Number.isFinite(Number(row.weight)) &&
              Number(row.weight) === 0;
            const hasWeightValue = String(row.weight ?? '').trim() !== '';
            const hasRepsValue = String(row.reps ?? '').trim() !== '';

            return `
              <div class="rt-set-row${row.completed ? ' is-completed' : ''}${isSliderOpen ? ' is-weight-open' : ''}" data-set-idx="${idx}">
                <span class="rt-set-num">${idx + 1}</span>
                <div class="rt-ref-cell">
                  ${prevPillsHtml}
                  ${inheritBtnHtml}
                </div>
                <div class="rt-field-wrap rt-weight-wrap">
                  <span class="rt-mobile-label">重量 (kg)</span>
                  <div class="rt-stepper">
                    <button
                      type="button"
                      class="rt-step-btn"
                      data-rt-step-field="weight"
                      data-rt-step-delta="-${wStep}"
                      data-set-idx="${idx}"
                      aria-label="${idx + 1}セット目の重量を${wStep}kg減らす"
                    >−</button>
                    <input
                      type="number"
                      inputmode="decimal"
                      step="0.5"
                      min="0"
                      class="rt-stepper-input rt-weight-input${hasWeightValue ? ' has-value' : ''}"
                      data-rt-field="weight"
                      data-set-idx="${idx}"
                      value="${escapeHtml(row.weight)}"
                      placeholder="${escapeHtml(weightPlaceholder)}"
                      aria-label="${idx + 1}セット目の重量(kg)"
                    />
                    <button
                      type="button"
                      class="rt-step-btn"
                      data-rt-step-field="weight"
                      data-rt-step-delta="${wStep}"
                      data-set-idx="${idx}"
                      aria-label="${idx + 1}セット目の重量を${wStep}kg増やす"
                    >＋</button>
                  </div>
                </div>
                <div class="rt-field-wrap rt-reps-wrap">
                  <span class="rt-mobile-label">回数</span>
                  <div class="rt-stepper">
                    <button
                      type="button"
                      class="rt-step-btn"
                      data-rt-step-field="reps"
                      data-rt-step-delta="-${rStep}"
                      data-set-idx="${idx}"
                      aria-label="${idx + 1}セット目の回数を${rStep}回減らす"
                    >−</button>
                    <input
                      type="number"
                      inputmode="numeric"
                      pattern="[0-9]*"
                      step="1"
                      min="1"
                      class="rt-stepper-input rt-reps-input${hasRepsValue ? ' has-value' : ''}"
                      data-rt-field="reps"
                      data-set-idx="${idx}"
                      value="${escapeHtml(row.reps)}"
                      placeholder="${escapeHtml(repsPlaceholder)}"
                      aria-label="${idx + 1}セット目の回数"
                    />
                    <button
                      type="button"
                      class="rt-step-btn"
                      data-rt-step-field="reps"
                      data-rt-step-delta="${rStep}"
                      data-set-idx="${idx}"
                      aria-label="${idx + 1}セット目の回数を${rStep}回増やす"
                    >＋</button>
                  </div>
                </div>
                <div class="rt-actions-cell">
                  <button
                    type="button"
                    class="rt-check-btn${row.completed ? ' is-checked' : ''}"
                    data-toggle-set-idx="${idx}"
                    aria-pressed="${row.completed}"
                    aria-label="${idx + 1}セット目を${row.completed ? '未完了に戻す' : '完了にする'}"
                  >${UI_ICONS.check}</button>
                </div>
                <div class="rt-remove-cell">
                  ${
                    canRemove
                      ? `<button type="button" class="rt-remove-btn" data-remove-set-idx="${idx}" aria-label="${idx + 1}セット目を削除" title="このセットを削除">×</button>`
                      : ''
                  }
                </div>
                <div class="rt-weight-slider-panel" data-weight-slider-panel="${idx}"${isSliderOpen ? '' : ' hidden'}>
                  <div class="rt-slider-head">
                    <span class="rt-slider-title">重量スライダー</span>
                    <span class="rt-slider-val" data-slider-val="${idx}">${sliderValText}</span>
                    <button type="button" class="rt-slider-close-btn" data-close-weight-slider="${idx}">閉じる</button>
                  </div>
                  <div class="rt-slider-track-row">
                    <span class="rt-slider-bound">0</span>
                    <input
                      type="range"
                      class="rt-weight-slider"
                      data-weight-slider="${idx}"
                      min="${sliderBounds.min}"
                      max="${sliderBounds.max}"
                      step="${sliderBounds.step}"
                      value="${sliderBounds.value}"
                      aria-label="${idx + 1}セット目の重量スライダー"
                    />
                    <span class="rt-slider-bound" data-slider-max="${idx}">${sliderBounds.max}kg</span>
                  </div>
                  <div class="rt-slider-fine-row">
                    <button type="button" class="rt-fine-btn is-bodyweight${isZeroWeight ? ' is-active' : ''}" data-rt-set-zero="${idx}">自重(0)</button>
                    <button type="button" class="rt-fine-btn" data-rt-step-field="weight" data-rt-step-delta="-5" data-set-idx="${idx}">−5</button>
                    <button type="button" class="rt-fine-btn" data-rt-step-field="weight" data-rt-step-delta="-0.5" data-set-idx="${idx}">−0.5</button>
                    <button type="button" class="rt-fine-btn" data-rt-step-field="weight" data-rt-step-delta="0.5" data-set-idx="${idx}">＋0.5</button>
                    <button type="button" class="rt-fine-btn" data-rt-step-field="weight" data-rt-step-delta="5" data-set-idx="${idx}">＋5</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    function resetFormToCreateMode(preserveDate) {
      state.editingId = null;
      els.recordHeading.textContent = 'ワークアウトを記録';
      if (els.finishRealtimeBtn) {
        els.finishRealtimeBtn.textContent = 'ワークアウト完了';
      }
      els.cancelEditBtn.hidden = true;
      if (els.realtimeError) els.realtimeError.hidden = true;
      if (!preserveDate) {
        els.inputDate.value = formatLocalDate(new Date());
      }
      const restored = Storage.loadRealtimeDraft();
      if (restored) {
        state.realtime = {
          exerciseName: restored.exerciseName,
          memo: restored.memo,
          sets: restored.sets,
          activeWeightIdx: null,
          prefilledForExercise: '',
        };
        if (els.realtimeMemo) els.realtimeMemo.value = restored.memo || '';
      } else {
        state.realtime = {
          exerciseName: '',
          memo: '',
          sets: createDefaultRealtimeSets(),
          activeWeightIdx: null,
          prefilledForExercise: '',
        };
        if (els.realtimeMemo) els.realtimeMemo.value = '';
      }
      applyAutoPrefillIfUntouched(els.inputExercise ? els.inputExercise.value : '');
      renderRealtimeMode();
    }

    function startEditWorkout(id) {
      const target = state.workouts.find((w) => w.id === id);
      if (!target) return;
      state.editingId = target.id;
      state.selectedBodyPart = target.bodyPart;

      els.inputDate.value = target.date;
      els.inputExercise.value = target.exerciseName;
      if (els.realtimeMemo) els.realtimeMemo.value = target.memo || '';

      const count = Math.max(1, Math.min(REALTIME_CONFIG.maxSets, Math.round(Number(target.sets) || 1)));
      state.realtime.sets = Array.from({ length: count }, () => ({
        weight: String(target.weight),
        reps: String(target.reps),
        completed: true,
      }));
      state.realtime.activeWeightIdx = null;

      els.recordHeading.textContent = 'ワークアウトを編集';
      if (els.finishRealtimeBtn) {
        els.finishRealtimeBtn.textContent = '変更を保存する';
      }
      els.cancelEditBtn.hidden = false;
      if (els.realtimeError) els.realtimeError.hidden = true;

      renderBodyPartPills();
      renderExerciseSuggestions();
      renderRealtimeMode();
      onEditStarted();
    }

    function syncWeightSliderDom(idx, options) {
      if (!els.realtimeSetsList) return;
      const row = state.realtime.sets[idx];
      if (!row) return;
      const weightInput = els.realtimeSetsList.querySelector(
        `[data-rt-field="weight"][data-set-idx="${idx}"]`
      );
      if (weightInput && weightInput.value !== '' && row.weight !== weightInput.value) {
        row.weight = weightInput.value;
      }
      const preserveBounds = Boolean(options && options.preserveBounds);
      const sliderEl = els.realtimeSetsList.querySelector(`[data-weight-slider="${idx}"]`);
      const valEl = els.realtimeSetsList.querySelector(`[data-slider-val="${idx}"]`);
      const maxEl = els.realtimeSetsList.querySelector(`[data-slider-max="${idx}"]`);
      const zeroBtn = els.realtimeSetsList.querySelector(`[data-rt-set-zero="${idx}"]`);
      if (!preserveBounds) {
        const bounds = computeWeightSliderBounds(row.weight);
        if (sliderEl) {
          sliderEl.step = String(bounds.step);
          sliderEl.max = String(bounds.max);
          sliderEl.value = String(bounds.value);
        }
        if (maxEl) {
          maxEl.textContent = `${bounds.max}kg`;
        }
      }
      if (valEl) {
        valEl.textContent = `${formatSliderWeight(row.weight)} kg`;
      }
      if (zeroBtn) {
        const isZero =
          String(row.weight ?? '').trim() !== '' &&
          Number.isFinite(Number(row.weight)) &&
          Number(row.weight) === 0;
        zeroBtn.classList.toggle('is-active', isZero);
      }
    }

    function syncNextInheritButtonState(idx) {
      if (!els.realtimeSetsList) return;
      const nextInheritBtn = els.realtimeSetsList.querySelector(`[data-copy-prev-row="${idx + 1}"]`);
      if (!nextInheritBtn || !state.realtime.sets[idx]) return;
      const curr = state.realtime.sets[idx];
      const hasValues =
        String(curr.weight ?? '').trim() !== '' || String(curr.reps ?? '').trim() !== '';
      nextInheritBtn.disabled = !hasValues;
    }

    function setActiveWeightSlider(nextIdx) {
      if (!els.realtimeSetsList) return;
      const resolved =
        typeof nextIdx === 'number' && Number.isInteger(nextIdx) && state.realtime.sets[nextIdx]
          ? nextIdx
          : null;
      state.realtime.activeWeightIdx = resolved;

      els.realtimeSetsList.querySelectorAll('.rt-set-row').forEach((rowEl) => {
        const rowIdx = Number(rowEl.dataset.setIdx);
        const open = rowIdx === resolved;
        rowEl.classList.toggle('is-weight-open', open);
        const panel = rowEl.querySelector(`[data-weight-slider-panel="${rowIdx}"]`);
        if (panel) panel.hidden = !open;
      });

      if (resolved !== null) {
        syncWeightSliderDom(resolved);
      }
    }

    function bindEvents() {
      els.bodyPartSelector.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-body-part]');
        if (!btn) return;
        state.selectedBodyPart = btn.dataset.bodyPart;
        renderBodyPartPills();
        renderExerciseSuggestions();
        persistRealtimeDraft();
      });

      els.presetExerciseChips.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-preset-exercise]');
        if (!btn) return;
        const name = btn.dataset.presetExercise;
        els.inputExercise.value = name;
        if (els.realtimeError) els.realtimeError.hidden = true;

        applyAutoPrefillIfUntouched(name);
        persistRealtimeDraft();
        renderExerciseSuggestions();
        renderRealtimeMode();
      });

      const handleExerciseInputChange = () => {
        if (els.realtimeError) els.realtimeError.hidden = true;
        applyAutoPrefillIfUntouched(els.inputExercise.value);
        persistRealtimeDraft();
        renderExerciseSuggestions();
        renderRealtimeMode();
      };
      els.inputExercise.addEventListener('input', handleExerciseInputChange);
      els.inputExercise.addEventListener('change', handleExerciseInputChange);

      if (els.realtimePrevBar) {
        els.realtimePrevBar.addEventListener('click', (ev) => {
          const weightBtn = ev.target.closest('#copyAllPrevWeightBtn');
          const repsBtn = ev.target.closest('#copyAllPrevRepsBtn');
          if (!weightBtn && !repsBtn) return;

          const prevSession = getPreviousSessionSets(state.workouts, els.inputExercise.value.trim());
          if (!prevSession) return;

          const field = weightBtn ? 'weight' : 'reps';
          state.realtime.sets = applyPreviousSessionField(state.realtime.sets, prevSession, field);
          state.realtime.prefilledForExercise = '';
          if (els.realtimeError) els.realtimeError.hidden = true;
          persistRealtimeDraft();
          renderRealtimeMode();
        });
      }

      if (els.realtimeAutoTimerToggle) {
        els.realtimeAutoTimerToggle.addEventListener('click', () => {
          onToggleAutoStart();
          renderAutoTimerSwitch();
        });
      }

      if (els.realtimeSetsList) {
        let sliderPointerState = null;
        const clearSliderPointer = () => {
          sliderPointerState = null;
        };
        window.addEventListener('pointerup', clearSliderPointer);
        window.addEventListener('pointercancel', clearSliderPointer);

        els.realtimeSetsList.addEventListener('pointerdown', (ev) => {
          const slider = ev.target.closest('[data-weight-slider]');
          if (!slider) {
            sliderPointerState = null;
            return;
          }
          const idx = Number(slider.dataset.weightSlider);
          const row = state.realtime.sets[idx];
          sliderPointerState = {
            idx,
            startWeight: row ? row.weight : '',
            startX: Number(ev.clientX) || 0,
            moved: false,
          };
        });

        els.realtimeSetsList.addEventListener('pointermove', (ev) => {
          if (!sliderPointerState) return;
          if (Math.abs((Number(ev.clientX) || 0) - sliderPointerState.startX) >= 4) {
            sliderPointerState.moved = true;
          }
        });

        els.realtimeSetsList.addEventListener('keydown', (ev) => {
          if (ev.target.classList && ev.target.classList.contains('rt-reps-input')) {
            if (['.', ',', 'e', 'E', '+', '-'].includes(ev.key)) {
              ev.preventDefault();
            }
          }
        });

        els.realtimeSetsList.addEventListener('focusin', (ev) => {
          if (ev.target.closest('.rt-weight-input')) {
            const idx = Number(ev.target.dataset.setIdx);
            setActiveWeightSlider(idx);
          } else if (ev.target.closest('.rt-reps-input')) {
            setActiveWeightSlider(null);
          }
        });

        els.realtimeSetsList.addEventListener('input', (ev) => {
          const slider = ev.target.closest('[data-weight-slider]');
          if (slider) {
            const idx = Number(slider.dataset.weightSlider);
            if (!state.realtime.sets[idx]) return;
            const startNum =
              sliderPointerState && sliderPointerState.idx === idx
                ? Number(sliderPointerState.startWeight)
                : NaN;
            // Guard against accidental single-tap jump to 0kg when slider already holds > 0kg
            if (
              Number(slider.value) === 0 &&
              Number.isFinite(startNum) &&
              startNum > 0 &&
              sliderPointerState &&
              sliderPointerState.idx === idx &&
              !sliderPointerState.moved
            ) {
              const restoreBounds = computeWeightSliderBounds(sliderPointerState.startWeight);
              slider.step = String(restoreBounds.step);
              slider.max = String(restoreBounds.max);
              slider.value = String(restoreBounds.value);
              return;
            }
            const formatted = formatSliderWeight(slider.value);
            state.realtime.sets[idx].weight = formatted;
            clearAutoPrefillFlag(idx);
            const weightInput = els.realtimeSetsList.querySelector(
              `[data-rt-field="weight"][data-set-idx="${idx}"]`
            );
            if (weightInput) {
              weightInput.value = formatted;
              weightInput.classList.toggle('has-value', formatted !== '');
            }
            if (els.realtimeError) els.realtimeError.hidden = true;
            syncWeightSliderDom(idx, { preserveBounds: true });
            syncNextInheritButtonState(idx);
            updateRealtimeProgressSummary();
            persistRealtimeDraft();
            return;
          }

          const input = ev.target.closest('[data-rt-field]');
          if (!input) return;
          const idx = Number(input.dataset.setIdx);
          const field = input.dataset.rtField;
          if (!state.realtime.sets[idx] || (field !== 'weight' && field !== 'reps')) return;
          state.realtime.sets[idx][field] = input.value;
          clearAutoPrefillFlag(idx);
          input.classList.toggle('has-value', String(input.value || '').trim() !== '');
          if (els.realtimeError) els.realtimeError.hidden = true;

          if (field === 'weight') {
            syncWeightSliderDom(idx);
          }
          syncNextInheritButtonState(idx);
          updateRealtimeProgressSummary();
          persistRealtimeDraft();
        });

        els.realtimeSetsList.addEventListener('change', (ev) => {
          const slider = ev.target.closest('[data-weight-slider]');
          if (!slider) return;
          const idx = Number(slider.dataset.weightSlider);
          syncWeightSliderDom(idx, { preserveBounds: false });
        });

        els.realtimeSetsList.addEventListener('click', async (ev) => {
          if (ev.target.closest('.rt-weight-input')) {
            const idx = Number(ev.target.dataset.setIdx);
            setActiveWeightSlider(idx);
            return;
          }

          const closeSliderBtn = ev.target.closest('[data-close-weight-slider]');
          if (closeSliderBtn) {
            setActiveWeightSlider(null);
            return;
          }

          const zeroBtn = ev.target.closest('[data-rt-set-zero]');
          if (zeroBtn) {
            const idx = Number(zeroBtn.dataset.rtSetZero);
            const row = state.realtime.sets[idx];
            if (!row) return;
            row.weight = '0.0';
            clearAutoPrefillFlag(idx);
            const inputEl = els.realtimeSetsList.querySelector(
              `[data-rt-field="weight"][data-set-idx="${idx}"]`
            );
            if (inputEl) {
              inputEl.value = '0.0';
              inputEl.classList.add('has-value');
            }
            if (els.realtimeError) els.realtimeError.hidden = true;
            syncWeightSliderDom(idx);
            syncNextInheritButtonState(idx);
            updateRealtimeProgressSummary();
            persistRealtimeDraft();
            return;
          }

          const stepBtn = ev.target.closest('[data-rt-step-field]');
          if (stepBtn) {
            const idx = Number(stepBtn.dataset.setIdx);
            const field = stepBtn.dataset.rtStepField;
            const delta = Number(stepBtn.dataset.rtStepDelta);
            const row = state.realtime.sets[idx];
            if (!row || (field !== 'weight' && field !== 'reps')) return;

            const nextVal = stepSetFieldValue(row[field], field, delta);
            row[field] = nextVal;
            clearAutoPrefillFlag(idx);
            const inputEl = els.realtimeSetsList.querySelector(
              `[data-rt-field="${field}"][data-set-idx="${idx}"]`
            );
            if (inputEl) {
              inputEl.value = nextVal;
              inputEl.classList.add('has-value');
            }
            if (els.realtimeError) els.realtimeError.hidden = true;

            if (field === 'weight') {
              syncWeightSliderDom(idx);
            }
            syncNextInheritButtonState(idx);
            updateRealtimeProgressSummary();
            persistRealtimeDraft();
            return;
          }

          const prevWeightBtn = ev.target.closest('[data-copy-prev-weight]');
          if (prevWeightBtn) {
            const idx = Number(prevWeightBtn.dataset.copyPrevWeight);
            const prevSession = getPreviousSessionSets(state.workouts, els.inputExercise.value.trim());
            if (prevSession && prevSession.sets[idx] && state.realtime.sets[idx]) {
              state.realtime.sets[idx].weight = String(prevSession.sets[idx].weight);
              clearAutoPrefillFlag(idx);
              if (els.realtimeError) els.realtimeError.hidden = true;
              persistRealtimeDraft();
              renderRealtimeMode();
            }
            return;
          }

          const prevRepsBtn = ev.target.closest('[data-copy-prev-reps]');
          if (prevRepsBtn) {
            const idx = Number(prevRepsBtn.dataset.copyPrevReps);
            const prevSession = getPreviousSessionSets(state.workouts, els.inputExercise.value.trim());
            if (prevSession && prevSession.sets[idx] && state.realtime.sets[idx]) {
              state.realtime.sets[idx].reps = String(prevSession.sets[idx].reps);
              clearAutoPrefillFlag(idx);
              if (els.realtimeError) els.realtimeError.hidden = true;
              persistRealtimeDraft();
              renderRealtimeMode();
            }
            return;
          }

          const inheritPrevBtn = ev.target.closest('[data-copy-prev-row]');
          if (inheritPrevBtn) {
            const idx = Number(inheritPrevBtn.dataset.copyPrevRow);
            state.realtime.sets = inheritFromPreviousSet(state.realtime.sets, idx, { onlyIfEmpty: false });
            clearAutoPrefillFlag(idx);
            if (els.realtimeError) els.realtimeError.hidden = true;
            persistRealtimeDraft();
            renderRealtimeMode();
            return;
          }

          const removeBtn = ev.target.closest('[data-remove-set-idx]');
          if (removeBtn) {
            const idx = Number(removeBtn.dataset.removeSetIdx);
            if (state.realtime.sets.length > 1 && idx >= 0 && idx < state.realtime.sets.length) {
              const targetRow = state.realtime.sets[idx];
              if (targetRow && targetRow.completed && typeof confirmAction === 'function') {
                const ok = await confirmAction({
                  title: '完了済みセットを削除',
                  message: `${idx + 1}セット目は完了済みです。削除しますか？`,
                  confirmLabel: '削除する',
                  isDanger: true,
                });
                if (!ok) return;
              }
              const snapshot = { ...targetRow };
              state.realtime.sets.splice(idx, 1);
              state.realtime.prefilledForExercise = '';
              state.realtime.activeWeightIdx = null;
              if (els.realtimeError) els.realtimeError.hidden = true;
              persistRealtimeDraft();
              renderRealtimeMode();
              showToast(`${idx + 1}セット目を削除しました`, false, {
                actionLabel: '元に戻す',
                durationMs: 5500,
                onAction: () => {
                  if (state.realtime.sets.length >= REALTIME_CONFIG.maxSets) return;
                  const insertAt = Math.min(idx, state.realtime.sets.length);
                  state.realtime.sets.splice(insertAt, 0, snapshot);
                  state.realtime.prefilledForExercise = '';
                  persistRealtimeDraft();
                  renderRealtimeMode();
                },
              });
            }
            return;
          }

          const checkBtn = ev.target.closest('[data-toggle-set-idx]');
          if (checkBtn) {
            const idx = Number(checkBtn.dataset.toggleSetIdx);
            const row = state.realtime.sets[idx];
            if (!row) return;

            if (row.completed) {
              row.completed = false;
              if (els.realtimeError) els.realtimeError.hidden = true;
              persistRealtimeDraft();
              renderRealtimeMode();
              return;
            }

            const check = validateRealtimeSet({ weightRaw: row.weight, repsRaw: row.reps });
            if (!check.valid) {
              if (els.realtimeError) {
                els.realtimeError.textContent = check.error;
                els.realtimeError.hidden = false;
              }
              const fieldSelector =
                check.field === 'reps'
                  ? `[data-rt-field="reps"][data-set-idx="${idx}"]`
                  : `[data-rt-field="weight"][data-set-idx="${idx}"]`;
              const targetInput = els.realtimeSetsList.querySelector(fieldSelector);
              if (targetInput) targetInput.focus();
              return;
            }

            row.weight = String(check.weight);
            row.reps = String(check.reps);
            row.completed = true;
            clearAutoPrefillFlag(idx);
            if (state.realtime.activeWeightIdx === idx) {
              state.realtime.activeWeightIdx = null;
            }

            // Auto-inherit weight & reps into next empty set (2セット目以降)
            if (idx + 1 < state.realtime.sets.length && !state.realtime.sets[idx + 1].completed) {
              state.realtime.sets = inheritFromPreviousSet(state.realtime.sets, idx + 1, {
                onlyIfEmpty: true,
              });
            }

            if (els.realtimeError) els.realtimeError.hidden = true;
            persistRealtimeDraft();
            renderRealtimeMode();

            if (state.timer.autoStart && !state.editingId) {
              onTimerAutoStart();
            }
          }
        });

        document.addEventListener('pointerdown', (ev) => {
          if (
            state.realtime.activeWeightIdx !== null &&
            !ev.target.closest('.rt-set-row.is-weight-open')
          ) {
            setActiveWeightSlider(null);
          }
        });
      }

      if (els.addRealtimeSetBtn) {
        els.addRealtimeSetBtn.addEventListener('click', () => {
          if (state.realtime.sets.length >= REALTIME_CONFIG.maxSets) {
            showToast(`1種目あたり最大${REALTIME_CONFIG.maxSets}セットまで追加できます`, false);
            return;
          }
          const prevSession = getPreviousSessionSets(state.workouts, els.inputExercise.value.trim());
          const nextRow = getNextSetInitialValues(state.realtime.sets, prevSession);
          state.realtime.sets.push(nextRow);
          state.realtime.prefilledForExercise = '';
          persistRealtimeDraft();
          renderRealtimeMode();
        });
      }

      if (els.realtimeMemo) {
        els.realtimeMemo.addEventListener('input', () => {
          state.realtime.memo = els.realtimeMemo.value;
          persistRealtimeDraft();
        });
      }

      if (els.finishRealtimeBtn) {
        els.finishRealtimeBtn.addEventListener('click', () => {
          if (els.realtimeError) els.realtimeError.hidden = true;
          const result = buildWorkoutsFromRealtimeSets({
            date: els.inputDate.value,
            bodyPart: state.selectedBodyPart,
            exerciseName: els.inputExercise.value,
            sets: state.realtime.sets,
            memo: els.realtimeMemo ? els.realtimeMemo.value : '',
          });

          if (!result.valid) {
            if (els.realtimeError) {
              els.realtimeError.textContent = result.error;
              els.realtimeError.hidden = false;
            }
            if (els.inputExercise && !els.inputExercise.value.trim()) {
              els.inputExercise.focus();
            }
            return;
          }

          const firstRec = result.records[0];

          if (state.editingId) {
            const updateRes = Storage.updateWorkout(state.workouts, state.editingId, firstRec);
            state.workouts = updateRes.workouts;
            if (result.records.length > 1) {
              const extraRes = Storage.addWorkoutsBatch(state.workouts, result.records.slice(1));
              state.workouts = extraRes.workouts;
            }
            state.selectedExercise = firstRec.exerciseName;
            const saveError = Storage.getLastStorageError();
            if (!saveError) {
              resetFormToCreateMode(true);
              if (typeof onWorkoutCompleted === 'function') {
                onWorkoutCompleted();
              }
              showToast(`${firstRec.exerciseName} の記録を更新しました`, false);
            }
            onWorkoutSaved();
            return;
          }

          const prCheck = evaluateSessionPR(state.workouts, result.records);
          const saved = Storage.addWorkoutsBatch(state.workouts, result.records);
          state.workouts = saved.workouts;
          state.selectedExercise = firstRec.exerciseName;

          const saveError = Storage.getLastStorageError();
          if (!saveError) {
            Storage.clearRealtimeDraft();
            state.realtime = {
              exerciseName: '',
              memo: '',
              sets: createDefaultRealtimeSets(),
              activeWeightIdx: null,
              prefilledForExercise: '',
            };
            applyAutoPrefillIfUntouched(els.inputExercise ? els.inputExercise.value : '');
            if (els.realtimeMemo) els.realtimeMemo.value = '';
            if (typeof onWorkoutCompleted === 'function') {
              onWorkoutCompleted();
            }

            if (prCheck.isOneRMPR || prCheck.isVolumePR) {
              const msg = prCheck.isOneRMPR
                ? `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 推定1RM ${formatNumber(prCheck.oneRM)}kg +${formatNumber(prCheck.oneRMDelta)}kg)`
                : `自己ベスト更新！ ${firstRec.exerciseName} (${result.totalSets}セット · 総ボリューム ${formatNumber(prCheck.volume)}kg +${formatNumber(prCheck.volumeDelta)}kg)`;
              showToast(msg, true);
            } else {
              showToast(
                `完了・保存しました：${firstRec.exerciseName} (${result.totalSets}セット · 合計${formatNumber(result.totalVolume)}kg)`,
                false
              );
            }
          }

          onWorkoutSaved();
        });
      }

      els.inputDate.addEventListener('change', onDateChanged);
      els.workoutForm.addEventListener('submit', (ev) => ev.preventDefault());
      els.cancelEditBtn.addEventListener('click', () => resetFormToCreateMode(false));
    }

    return {
      createDefaultRealtimeSets,
      applyAutoPrefillIfUntouched,
      renderBodyPartPills,
      renderExerciseSuggestions,
      renderAutoTimerSwitch,
      renderRealtimeMode,
      resetFormToCreateMode,
      startEditWorkout,
      bindEvents,
    };
  }

  const api = { createRecordController };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.RecordController = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
