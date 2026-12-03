(function (root) {
  'use strict';

  /**
   * Renders the Record side summary, Growth view, Balance view, and History calendar/list views.
   */
  function createViews({ state, els, Constants, Calculations, Charts, Icons }) {
    const { BODY_PARTS, BODY_PART_MAP, PERIOD_OPTIONS } = Constants;
    const {
      formatLocalDate,
      calculateOneRM,
      calculateVolume,
      getExerciseHistoryWithPR,
      getExerciseHistoryForPeriod,
      getUniqueExercises,
      calculateBodyPartStats,
      generateBalanceAdvice,
      sortWorkoutsNewestFirst,
      normalizeExerciseName,
      buildCalendarMonthData,
      formatWeightDisplay,
    } = Calculations;
    const { escapeHtml, formatNumber } = Charts;
    const { UI_ICONS } = Icons;

    function renderRecordSide() {
      const targetDate = els.inputDate.value || formatLocalDate(new Date());
      els.selectedDateBadge.textContent = targetDate;

      const dayEntries = sortWorkoutsNewestFirst(
        state.workouts.filter((w) => w.date === targetDate)
      );

      if (dayEntries.length === 0) {
        els.dayWorkoutsList.innerHTML = `
          <div class="day-empty-state">
            <div class="day-empty-icon" aria-hidden="true">${UI_ICONS.emptyDumbbell}</div>
            <p class="day-empty-title">この日の記録はまだありません</p>
            <p class="day-empty-sub">左のフォームからトレーニングを記録しましょう</p>
          </div>
        `;
      } else {
        els.dayWorkoutsList.innerHTML = dayEntries
          .map((w) => {
            const part = BODY_PART_MAP[w.bodyPart];
            const volume = calculateVolume(w.weight, w.reps, w.sets);
            const weightLabel = formatWeightDisplay(w.weight, formatNumber);
            return `
              <div class="day-workout-item">
                <div>
                  <div class="day-workout-title">
                    <span class="part-dot" style="background:${escapeHtml(part ? part.color : '#64748b')}"></span>
                    <span>${escapeHtml(w.exerciseName)}</span>
                  </div>
                  <div class="day-workout-sub">${escapeHtml(weightLabel)} × ${escapeHtml(w.reps)}回 × ${escapeHtml(w.sets)}セット（${escapeHtml(formatNumber(volume))}kg）</div>
                </div>
                <button type="button" class="btn-secondary-sm" data-edit-id="${escapeHtml(w.id)}">編集</button>
              </div>
            `;
          })
          .join('');
      }

      const stats7 = calculateBodyPartStats(state.workouts, 7, new Date());
      const trainedPartsCount = stats7.parts.filter((p) => p.sets > 0).length;
      els.quickSummaryGrid.innerHTML = `
        <div class="mini-stat">
          <div class="mini-stat-label">7日間セット数</div>
          <div class="mini-stat-value"><span class="mini-stat-num">${escapeHtml(stats7.totalSets)}</span><span class="mini-stat-unit">set</span></div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">総ボリューム</div>
          <div class="mini-stat-value"><span class="mini-stat-num">${escapeHtml(formatNumber(stats7.totalVolume))}</span><span class="mini-stat-unit">kg</span></div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">実施部位数</div>
          <div class="mini-stat-value"><span class="mini-stat-num">${escapeHtml(trainedPartsCount)}</span><span class="mini-stat-unit">/ 6</span></div>
        </div>
      `;
    }

    function updateHistoryTableScrollFade() {
      const wrap = els.growthHistoryTable;
      const shell = els.growthHistoryShell;
      if (!wrap || !shell) return;
      const hasOverflow = wrap.scrollWidth - wrap.clientWidth > 2;
      const atRightEnd = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
      shell.classList.toggle('is-scrollable-right', hasOverflow && !atRightEnd);
    }

    function renderPeriodButtons(container, activePeriod, dataAttr) {
      if (!container) return;
      container.innerHTML = PERIOD_OPTIONS.map((opt) => {
        const active = String(opt.value) === String(activePeriod);
        return `<button type="button" class="segment-btn ${active ? 'is-active' : ''}" ${dataAttr}="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</button>`;
      }).join('');
    }

    function getPeriodLabel(period) {
      const match = PERIOD_OPTIONS.find((opt) => String(opt.value) === String(period));
      return match ? match.label : '全期間';
    }

    function renderGrowthView() {
      renderPeriodButtons(els.growthPeriodFilterGroup, state.growthPeriod, 'data-growth-period');
      els.growthMetricBtns.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.growthMetric === state.growthMetric);
      });

      const exercises = getUniqueExercises(state.workouts);

      if (exercises.length === 0) {
        els.growthExerciseSelect.innerHTML = '<option value="">記録がありません</option>';
        els.growthExerciseChips.innerHTML = '';
        els.growthKpiGrid.innerHTML = '';
        els.growthHistoryCount.textContent = '0件';
        els.growthHistoryTable.innerHTML = '<p class="empty-muted">まずは「記録」タブでワークアウトを保存してください。</p>';
        Charts.renderGrowthChart(els.growthChartContainer, { history: { entries: [] }, metric: state.growthMetric });
        requestAnimationFrame(updateHistoryTableScrollFade);
        return;
      }

      const exists = exercises.some(
        (ex) => normalizeExerciseName(ex.name) === normalizeExerciseName(state.selectedExercise)
      );
      if (!exists) {
        state.selectedExercise = exercises[0].name;
      }

      els.growthExerciseSelect.innerHTML = exercises
        .map((ex) => {
          const selected = normalizeExerciseName(ex.name) === normalizeExerciseName(state.selectedExercise);
          const partLabel = BODY_PART_MAP[ex.bodyPart] ? BODY_PART_MAP[ex.bodyPart].label : '';
          return `<option value="${escapeHtml(ex.name)}" ${selected ? 'selected' : ''}>${escapeHtml(ex.name)}（${escapeHtml(partLabel)}・${ex.count}回）</option>`;
        })
        .join('');

      els.growthExerciseChips.innerHTML = exercises
        .slice(0, 5)
        .map((ex) => {
          const active = normalizeExerciseName(ex.name) === normalizeExerciseName(state.selectedExercise);
          return `<button type="button" class="chip-btn ${active ? 'is-active' : ''}" data-growth-chip="${escapeHtml(ex.name)}">${escapeHtml(ex.name)}</button>`;
        })
        .join('');

      const history = getExerciseHistoryForPeriod(
        state.workouts,
        state.selectedExercise,
        state.growthPeriod,
        new Date()
      );
      const isFiltered = state.growthPeriod !== 'all';
      const periodLabel = getPeriodLabel(state.growthPeriod);
      const hasPeriodEntries = history.entries.length > 0;
      const latest = history.latestEntry;
      const latestIsPR = latest && (state.growthMetric === 'oneRM' ? latest.isOneRMPR : latest.isVolumePR);

      if (!isFiltered) {
        els.growthKpiGrid.innerHTML = `
          <div class="kpi-card ${latest && latest.isOneRMPR ? 'is-highlight' : ''}">
            <div class="kpi-label">自己ベスト推定1RM</div>
            <div class="kpi-value">${escapeHtml(formatNumber(history.bestOneRM))} kg</div>
            <div class="kpi-sub">達成日: ${escapeHtml(history.bestOneRMDate || '—')}</div>
          </div>
          <div class="kpi-card ${latest && latest.isVolumePR ? 'is-highlight' : ''}">
            <div class="kpi-label">自己ベスト総ボリューム</div>
            <div class="kpi-value">${escapeHtml(formatNumber(history.bestVolume))} kg</div>
            <div class="kpi-sub">達成日: ${escapeHtml(history.bestVolumeDate || '—')}</div>
          </div>
          <div class="kpi-card ${latestIsPR ? 'is-highlight' : ''}">
            <div class="kpi-label">最新セッション (${escapeHtml(latest ? latest.date : '—')})</div>
            <div class="kpi-value">${latest ? `${escapeHtml(formatWeightDisplay(latest.weight, formatNumber))} × ${escapeHtml(latest.reps)}回` : '—'}</div>
            <div class="kpi-sub">${latestIsPR ? '★ 最新回で自己ベスト更新！' : `記録数: ${history.totalSessions} 回`}</div>
          </div>
        `;
      } else {
        els.growthKpiGrid.innerHTML = `
          <div class="kpi-card ${latest && latest.isOneRMPR ? 'is-highlight' : ''}">
            <div class="kpi-label">期間内最高 推定1RM（${escapeHtml(periodLabel)}）</div>
            <div class="kpi-value">${hasPeriodEntries ? `${escapeHtml(formatNumber(history.bestOneRM))} kg` : '—'}</div>
            <div class="kpi-sub">達成日: ${escapeHtml(history.bestOneRMDate || '—')} ・ 全期間PR: ${escapeHtml(formatNumber(history.allTimeBestOneRM))}kg</div>
          </div>
          <div class="kpi-card ${latest && latest.isVolumePR ? 'is-highlight' : ''}">
            <div class="kpi-label">期間内最高 総ボリューム（${escapeHtml(periodLabel)}）</div>
            <div class="kpi-value">${hasPeriodEntries ? `${escapeHtml(formatNumber(history.bestVolume))} kg` : '—'}</div>
            <div class="kpi-sub">達成日: ${escapeHtml(history.bestVolumeDate || '—')} ・ 全期間PR: ${escapeHtml(formatNumber(history.allTimeBestVolume))}kg</div>
          </div>
          <div class="kpi-card ${latestIsPR ? 'is-highlight' : ''}">
            <div class="kpi-label">期間内最新セッション (${escapeHtml(latest ? latest.date : '—')})</div>
            <div class="kpi-value">${latest ? `${escapeHtml(formatWeightDisplay(latest.weight, formatNumber))} × ${escapeHtml(latest.reps)}回` : '—'}</div>
            <div class="kpi-sub">${latestIsPR ? '★ 全期間PR更新！' : hasPeriodEntries ? `期間内記録: ${history.totalSessions} 回` : '選択期間の記録なし'}</div>
          </div>
        `;
      }

      Charts.renderGrowthChart(els.growthChartContainer, {
        history,
        metric: state.growthMetric,
        emptyTitle: isFiltered ? '選択した期間の記録がありません' : undefined,
        emptySubtitle: isFiltered
          ? '期間を「直近30日」や「全期間」に切り替えるか、別の種目を選択してください。'
          : undefined,
      });

      els.growthHistoryCount.textContent = `${history.totalSessions} 件`;
      if (!hasPeriodEntries) {
        els.growthHistoryTable.innerHTML = '<p class="empty-muted">選択した期間の記録がありません。</p>';
        requestAnimationFrame(updateHistoryTableScrollFade);
        return;
      }

      const newestFirst = [...history.entries].reverse();
      const formatCompactDate = (dateStr) => {
        const parts = String(dateStr || '').split('-');
        return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : String(dateStr || '');
      };
      els.growthHistoryTable.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>日付</th>
              <th class="col-num">重量 × 回数 × セット</th>
              <th class="col-num">推定1RM</th>
              <th class="col-num">総ボリューム</th>
              <th class="col-memo">メモ</th>
            </tr>
          </thead>
          <tbody>
            ${newestFirst
              .map((entry) => {
                const rmBadge = entry.isOneRMPR ? ' <span class="pr-pill">★ <span class="pr-label-full">1RM </span>PR</span>' : '';
                const volBadge = entry.isVolumePR ? ' <span class="pr-pill">★ <span class="pr-label-full">Vol </span>PR</span>' : '';
                const weightLabel = formatWeightDisplay(entry.weight, formatNumber);
                const specHtml =
                  entry.isMultiWeight && Array.isArray(entry.setDetails) && entry.setDetails.length > 0
                    ? `<span title="${escapeHtml(entry.setDetails.map((s) => `${formatWeightDisplay(s.weight, formatNumber)}×${s.reps}×${s.sets}`).join(' / '))}">最大 ${escapeHtml(weightLabel)} × ${escapeHtml(entry.reps)}（計${escapeHtml(entry.sets)}set）</span>`
                    : `${escapeHtml(weightLabel)} × ${escapeHtml(entry.reps)} × ${escapeHtml(entry.sets)}`;
                return `
                  <tr>
                    <td class="col-date"><span class="date-full">${escapeHtml(entry.date)}</span><span class="date-short">${escapeHtml(formatCompactDate(entry.date))}</span></td>
                    <td class="col-num">${specHtml}</td>
                    <td class="col-num"><strong>${escapeHtml(formatNumber(entry.oneRM))}kg</strong>${rmBadge}</td>
                    <td class="col-num"><strong>${escapeHtml(formatNumber(entry.volume))}kg</strong>${volBadge}</td>
                    <td class="col-memo">${escapeHtml(entry.memo || '—')}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
      requestAnimationFrame(updateHistoryTableScrollFade);
    }

    function renderBalanceView() {
      renderPeriodButtons(els.periodFilterGroup, state.balancePeriod, 'data-period');

      els.balanceChartBtns.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.balanceChart === state.balanceChartType);
      });
      els.balanceMetricBtns.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.balanceMetric === state.balanceMetric);
      });

      const stats = calculateBodyPartStats(state.workouts, state.balancePeriod, new Date());
      const trainedParts = stats.parts.filter((p) => p.sets > 0).length;

      els.balanceSummaryStrip.innerHTML = `
        <div class="mini-stat">
          <div class="mini-stat-label">期間内総セット数</div>
          <div class="mini-stat-value">${escapeHtml(stats.totalSets)} セット</div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">期間内総ボリューム</div>
          <div class="mini-stat-value">${escapeHtml(formatNumber(stats.totalVolume))} kg</div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">トレーニング部位数</div>
          <div class="mini-stat-value">${escapeHtml(trainedParts)} / 6 部位</div>
        </div>
      `;

      const adviceList = generateBalanceAdvice(stats);
      els.balanceAdviceList.innerHTML = adviceList
        .map(
          (item) => `
            <div class="advice-card is-${escapeHtml(item.level)}">
              <div class="advice-title">${escapeHtml(item.title)}</div>
              <p class="advice-body">${escapeHtml(item.message)}</p>
            </div>
          `
        )
        .join('');

      if (state.balanceChartType === 'radar') {
        Charts.renderRadarChart(els.balanceChartContainer, {
          parts: stats.parts,
          metric: state.balanceMetric,
        });
      } else {
        Charts.renderBarChart(els.balanceChartContainer, {
          parts: stats.parts,
          metric: state.balanceMetric,
        });
      }

      els.balanceBreakdownTable.innerHTML = stats.parts
        .map((p) => {
          const isZero = p.sets === 0;
          return `
            <div class="breakdown-row ${isZero ? 'is-zero' : ''}">
              <div class="breakdown-name">
                <span class="part-dot" style="background:${escapeHtml(p.color)}"></span>
                <span>${escapeHtml(p.label)}</span>
              </div>
              <div class="breakdown-stats">
                <div><strong>${escapeHtml(p.sets)} セット</strong> (${escapeHtml(p.setsShare)}%)</div>
                <div>${escapeHtml(formatNumber(p.volume))} kg (${escapeHtml(p.volumeShare)}%)</div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    function renderHistoryCalendar() {
      const partFilteredWorkouts =
        state.historyPartFilter === 'all'
          ? state.workouts
          : state.workouts.filter((w) => w.bodyPart === state.historyPartFilter);

      const cal = buildCalendarMonthData(
        partFilteredWorkouts,
        state.historyCalendarYear,
        state.historyCalendarMonth,
        new Date()
      );

      const activePart = state.historyPartFilter !== 'all' ? BODY_PART_MAP[state.historyPartFilter] : null;
      els.calMonthLabel.textContent = cal.monthLabel;
      els.calMonthSummary.textContent = activePart
        ? `${cal.monthLabel}の集計（当月・${activePart.label}）：実施 ${cal.trainedDaysCount}日 ・ ${cal.monthTotalSets} set`
        : `${cal.monthLabel}の集計（当月分）：実施 ${cal.trainedDaysCount}日 ・ ${cal.monthTotalSets} set`;

      els.historyCalendarGrid.innerHTML = cal.cells
        .map((cell) => {
          const classes = ['cal-day'];
          if (!cell.inCurrentMonth) classes.push('is-outside');
          if (cell.count > 0) classes.push('has-workout');
          if (cell.isToday) classes.push('is-today');
          const isSelected = state.historySelectedDate === cell.dateStr;
          if (isSelected) classes.push('is-selected');

          const visibleDots = cell.bodyParts.slice(0, 4);
          const extraCount = cell.bodyParts.length - visibleDots.length;
          const dotsHtml = visibleDots
            .map((bp) => `<span class="cal-dot" style="background:${escapeHtml(bp.color)}"></span>`)
            .join('');
          const moreHtml = extraCount > 0 ? '<span class="cal-dot-more">+</span>' : '';

          const partNames = cell.bodyParts.map((bp) => bp.label).join('・');
          const ariaDetail =
            cell.count > 0
              ? `${cell.dateStr} ワークアウト${cell.count}件 (${partNames})`
              : `${cell.dateStr} 記録なし`;

          return `
            <button
              type="button"
              class="${classes.join(' ')}"
              data-cal-date="${escapeHtml(cell.dateStr)}"
              aria-pressed="${isSelected}"
              aria-label="${escapeHtml(ariaDetail)}"
              title="${escapeHtml(ariaDetail)}"
            >
              <span class="cal-day-num">${escapeHtml(cell.day)}</span>
              <span class="cal-dots" aria-hidden="true">${dotsHtml}${moreHtml}</span>
            </button>
          `;
        })
        .join('');

      els.calPartLegend.innerHTML = BODY_PARTS.map(
        (bp) => `
          <span class="cal-legend-item">
            <span class="part-dot" style="background:${escapeHtml(bp.color)}"></span>
            <span>${escapeHtml(bp.label)}</span>
          </span>
        `
      ).join('');
    }

    function renderHistoryView() {
      renderHistoryCalendar();

      const filterItems = [{ id: 'all', label: 'すべて' }, ...BODY_PARTS];
      els.historyPartFilter.innerHTML = filterItems
        .map((item) => {
          const active = item.id === state.historyPartFilter;
          return `<button type="button" class="chip-btn ${active ? 'is-active' : ''}" data-history-part="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>`;
        })
        .join('');

      if (state.historySelectedDate) {
        els.historyDateBanner.hidden = false;
        els.historyDateBanner.innerHTML = `
          <span class="history-date-label">${UI_ICONS.calendar}<span>${escapeHtml(state.historySelectedDate)} の記録を表示中</span></span>
          <button type="button" id="clearSelectedDateBtn" class="btn-secondary-sm">日付指定を解除</button>
        `;
      } else {
        els.historyDateBanner.hidden = true;
        els.historyDateBanner.innerHTML = '';
      }

      const prIds = new Set();
      const uniqueEx = getUniqueExercises(state.workouts);
      uniqueEx.forEach((ex) => {
        const h = getExerciseHistoryWithPR(state.workouts, ex.name);
        h.entries.forEach((entry) => {
          if (entry.isOneRMPR || entry.isVolumePR) {
            const ids =
              Array.isArray(entry.recordIds) && entry.recordIds.length > 0
                ? entry.recordIds
                : [entry.id];
            ids.forEach((id) => prIds.add(id));
          }
        });
      });

      const query = normalizeExerciseName(state.historyQuery);
      const filtered = sortWorkoutsNewestFirst(state.workouts).filter((w) => {
        if (state.historySelectedDate && w.date !== state.historySelectedDate) {
          return false;
        }
        if (state.historyPartFilter !== 'all' && w.bodyPart !== state.historyPartFilter) {
          return false;
        }
        if (query) {
          const hay = `${w.exerciseName} ${w.memo || ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        if (state.historySelectedDate) {
          els.historyList.innerHTML = `
            <div class="cal-empty-callout">
              <p>${escapeHtml(state.historySelectedDate)} に一致するトレーニング記録はありません。</p>
              <button type="button" class="btn-secondary-sm" data-add-for-date="${escapeHtml(state.historySelectedDate)}">
                この日 (${escapeHtml(state.historySelectedDate)}) に記録を追加
              </button>
            </div>
          `;
        } else {
          els.historyList.innerHTML = '<p class="empty-muted">条件に一致する履歴がありません。</p>';
        }
        return;
      }

      els.historyList.innerHTML = filtered
        .map((w) => {
          const part = BODY_PART_MAP[w.bodyPart] || { label: w.bodyPart, color: '#64748b' };
          const oneRM = calculateOneRM(w.weight, w.reps);
          const volume = calculateVolume(w.weight, w.reps, w.sets);
          const prTag = prIds.has(w.id) ? '<span class="pr-pill">★ 自己ベスト</span>' : '';
          return `
            <div class="history-item-card">
              <div class="history-item-main">
                <div class="history-item-top">
                  <span class="part-tag" style="background:${escapeHtml(part.color)}">${escapeHtml(part.label)}</span>
                  <span class="history-date">${escapeHtml(w.date)}</span>
                  <span class="history-exercise">${escapeHtml(w.exerciseName)}</span>
                  ${prTag}
                </div>
                <div class="history-metrics">
                  ${escapeHtml(formatWeightDisplay(w.weight, formatNumber))} × ${escapeHtml(w.reps)}回 × ${escapeHtml(w.sets)}セット
                  ／ 推定1RM <strong>${escapeHtml(formatNumber(oneRM))}kg</strong>
                  ／ 総ボリューム <strong>${escapeHtml(formatNumber(volume))}kg</strong>
                </div>
                ${w.memo ? `<p class="history-memo">${escapeHtml(w.memo)}</p>` : ''}
              </div>
              <div class="history-item-actions">
                <button type="button" class="btn-secondary-sm" data-edit-id="${escapeHtml(w.id)}">編集</button>
                <button type="button" class="btn-danger-sm" data-delete-id="${escapeHtml(w.id)}">削除</button>
              </div>
            </div>
          `;
        })
        .join('');
    }

    return {
      renderRecordSide,
      renderGrowthView,
      updateHistoryTableScrollFade,
      renderBalanceView,
      renderHistoryCalendar,
      renderHistoryView,
    };
  }

  const api = { createViews };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.Views = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
