(function (root) {
  'use strict';

  const Constants =
    typeof module !== 'undefined' && module.exports
      ? require('./constants.js')
      : root.LiftLog.Constants;

  const { BODY_PARTS, BODY_PART_MAP } = Constants;

  /**
   * Formats a Date object as local YYYY-MM-DD without UTC timezone shift.
   */
  function formatLocalDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * Validates calendar date components without JS Date overflow roll-forward.
   */
  function isValidDateParts(year, month1Based, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month1Based) || !Number.isInteger(day)) {
      return false;
    }
    if (month1Based < 1 || month1Based > 12 || day < 1 || day > 31) {
      return false;
    }
    const candidate = new Date(year, month1Based - 1, day, 0, 0, 0, 0);
    return (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month1Based - 1 &&
      candidate.getDate() === day
    );
  }

  /**
   * Parses YYYY-MM-DD into a local midnight Date. Rejects impossible calendar dates.
   */
  function parseLocalDate(dateStr) {
    if (typeof dateStr !== 'string') return new Date(NaN);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
    if (!match) return new Date(NaN);
    const year = Number(match[1]);
    const month1Based = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidDateParts(year, month1Based, day)) return new Date(NaN);
    return new Date(year, month1Based - 1, day, 0, 0, 0, 0);
  }

  /**
   * Returns whole calendar day difference (dateStrB - dateStrA).
   */
  function daysBetween(dateStrA, dateStrB) {
    const a = parseLocalDate(dateStrA);
    const b = parseLocalDate(dateStrB);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return NaN;
    const msPerDay = 24 * 60 * 60 * 1000;
    return Math.round((b.getTime() - a.getTime()) / msPerDay);
  }

  /**
   * Normalizes exercise names for case-insensitive and whitespace-insensitive matching.
   */
  function normalizeExerciseName(name) {
    if (typeof name !== 'string') return '';
    return name.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  /**
   * Calculates estimated 1RM using Epley-like formula: weight * (1 + reps / 30).
   */
  function calculateOneRM(weight, reps) {
    const w = Number(weight);
    const r = Number(reps);
    if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r <= 0) {
      return 0;
    }
    return Math.round(w * (1 + r / 30) * 10) / 10;
  }

  /**
   * Calculates session total volume: weight * reps * sets.
   */
  function calculateVolume(weight, reps, sets) {
    const w = Number(weight);
    const r = Number(reps);
    const s = Number(sets);
    if (!Number.isFinite(w) || !Number.isFinite(r) || !Number.isFinite(s) || w <= 0 || r <= 0 || s <= 0) {
      return 0;
    }
    return Math.round(w * r * s * 10) / 10;
  }

  function sortWorkoutsChronological(workouts) {
    const safeList = Array.isArray(workouts)
      ? workouts.filter((w) => w && typeof w === 'object')
      : [];
    return [...safeList].sort((a, b) => {
      const dateA = typeof a.date === 'string' ? a.date : '';
      const dateB = typeof b.date === 'string' ? b.date : '';
      if (dateA !== dateB) return dateA < dateB ? -1 : 1;
      const ca = Number(a.createdAt) || 0;
      const cb = Number(b.createdAt) || 0;
      if (ca !== cb) return ca - cb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function sortWorkoutsNewestFirst(workouts) {
    return sortWorkoutsChronological(workouts).reverse();
  }

  /**
   * Returns chronological exercise session entries (aggregated per date) enriched with 1RM, volume, and PR flags.
   */
  function getExerciseHistoryWithPR(workouts, exerciseName) {
    const key = normalizeExerciseName(exerciseName);
    if (!key) {
      return {
        entries: [],
        bestOneRM: 0,
        bestOneRMDate: null,
        bestVolume: 0,
        bestVolumeDate: null,
        latestEntry: null,
        totalSessions: 0,
      };
    }

    const filtered = sortWorkoutsChronological(workouts).filter(
      (w) => normalizeExerciseName(w.exerciseName) === key
    );

    const groupedByDate = [];
    const byDateMap = new Map();
    for (const w of filtered) {
      const dateKey = typeof w.date === 'string' ? w.date.trim() : '';
      let list = byDateMap.get(dateKey);
      if (!list) {
        list = [];
        byDateMap.set(dateKey, list);
        groupedByDate.push(list);
      }
      list.push(w);
    }

    let maxOneRM = 0;
    let maxVolume = 0;
    let bestOneRMDate = null;
    let bestVolumeDate = null;

    const entries = groupedByDate.map((dayRecords, index) => {
      let topRecord = dayRecords[0];
      let sessionOneRM = 0;
      let sessionVolume = 0;
      let totalSets = 0;
      const memoSeen = new Set();
      const memos = [];
      const setDetails = [];
      const recordIds = [];

      for (const r of dayRecords) {
        const sets = Math.max(1, Math.round(Number(r.sets) || 1));
        const oneRM = calculateOneRM(r.weight, r.reps);
        const volume = calculateVolume(r.weight, r.reps, sets);

        sessionVolume = Math.round((sessionVolume + volume) * 10) / 10;
        totalSets += sets;
        recordIds.push(r.id);
        setDetails.push({
          id: r.id,
          weight: r.weight,
          reps: r.reps,
          sets,
          oneRM,
          volume,
        });

        const topOneRM = calculateOneRM(topRecord.weight, topRecord.reps);
        if (
          oneRM > topOneRM ||
          (oneRM === topOneRM &&
            (Number(r.weight) > Number(topRecord.weight) ||
              (Number(r.weight) === Number(topRecord.weight) && Number(r.reps) > Number(topRecord.reps))))
        ) {
          topRecord = r;
        }
        if (oneRM > sessionOneRM) {
          sessionOneRM = oneRM;
        }

        const m = typeof r.memo === 'string' ? r.memo.trim() : '';
        if (m && !memoSeen.has(m)) {
          memoSeen.add(m);
          memos.push(m);
        }
      }

      const isFirstRecord = index === 0;
      const isOneRMPR = index > 0 && sessionOneRM > maxOneRM && sessionOneRM > 0;
      const isVolumePR = index > 0 && sessionVolume > maxVolume && sessionVolume > 0;
      const oneRMDelta = index > 0 ? Math.round((sessionOneRM - maxOneRM) * 10) / 10 : 0;
      const volumeDelta = index > 0 ? Math.round((sessionVolume - maxVolume) * 10) / 10 : 0;

      if (sessionOneRM > maxOneRM) {
        maxOneRM = sessionOneRM;
        bestOneRMDate = topRecord.date;
      }
      if (sessionVolume > maxVolume) {
        maxVolume = sessionVolume;
        bestVolumeDate = topRecord.date;
      }

      return {
        ...topRecord,
        id: topRecord.id,
        weight: topRecord.weight,
        reps: topRecord.reps,
        sets: totalSets,
        memo: memos.join(' / '),
        oneRM: sessionOneRM,
        volume: sessionVolume,
        recordIds,
        setDetails,
        isMultiWeight: dayRecords.length > 1,
        isFirstRecord,
        isOneRMPR,
        isVolumePR,
        oneRMDelta,
        volumeDelta,
      };
    });

    return {
      entries,
      bestOneRM: maxOneRM,
      bestOneRMDate,
      bestVolume: maxVolume,
      bestVolumeDate,
      latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
      totalSessions: entries.length,
    };
  }

  /**
   * Filters exercise PR history by shared period window while tracking both period highs and all-time PRs.
   */
  function getExerciseHistoryForPeriod(workouts, exerciseName, period = 'all', referenceDate) {
    const allTime = getExerciseHistoryWithPR(workouts, exerciseName);
    const entries = filterWorkoutsByPeriod(allTime.entries, period, referenceDate);

    let bestOneRM = 0;
    let bestOneRMDate = null;
    let bestVolume = 0;
    let bestVolumeDate = null;

    for (const entry of entries) {
      if (entry.oneRM > bestOneRM) {
        bestOneRM = entry.oneRM;
        bestOneRMDate = entry.date;
      }
      if (entry.volume > bestVolume) {
        bestVolume = entry.volume;
        bestVolumeDate = entry.date;
      }
    }

    return {
      period: period === undefined || period === null ? 'all' : period,
      entries,
      bestOneRM,
      bestOneRMDate,
      bestVolume,
      bestVolumeDate,
      latestEntry: entries.length > 0 ? entries[entries.length - 1] : null,
      totalSessions: entries.length,
      allTimeBestOneRM: allTime.bestOneRM,
      allTimeBestOneRMDate: allTime.bestOneRMDate,
      allTimeBestVolume: allTime.bestVolume,
      allTimeBestVolumeDate: allTime.bestVolumeDate,
      allTimeTotalSessions: allTime.totalSessions,
    };
  }

  /**
   * Returns the most recent workout for the same exercise (optionally excluding an ID).
   */
  function getPreviousRecord(workouts, exerciseName, excludeId) {
    const key = normalizeExerciseName(exerciseName);
    if (!key) return null;

    const ordered = sortWorkoutsNewestFirst(workouts);
    const match = ordered.find(
      (w) => normalizeExerciseName(w.exerciseName) === key && (!excludeId || w.id !== excludeId)
    );
    if (!match) return null;

    return {
      ...match,
      oneRM: calculateOneRM(match.weight, match.reps),
      volume: calculateVolume(match.weight, match.reps, match.sets),
    };
  }

  /**
   * Evaluates whether a candidate workout beats existing records for the same exercise.
   */
  function evaluateNewRecordPR(existingWorkouts, candidate) {
    const key = normalizeExerciseName(candidate && candidate.exerciseName);
    const oneRM = calculateOneRM(candidate && candidate.weight, candidate && candidate.reps);
    const volume = calculateVolume(
      candidate && candidate.weight,
      candidate && candidate.reps,
      candidate && candidate.sets
    );

    if (!key) {
      return {
        hasHistory: false,
        isOneRMPR: false,
        isVolumePR: false,
        oneRM,
        volume,
        prevBestOneRM: 0,
        prevBestVolume: 0,
        oneRMDelta: 0,
        volumeDelta: 0,
      };
    }

    const filtered = (Array.isArray(existingWorkouts) ? existingWorkouts : []).filter(
      (w) => w && typeof w === 'object' && (!candidate || !candidate.id || w.id !== candidate.id)
    );
    const history = getExerciseHistoryWithPR(filtered, candidate && candidate.exerciseName);
    const hasHistory = history.totalSessions > 0;
    const prevBestOneRM = history.bestOneRM;
    const prevBestVolume = history.bestVolume;

    const isOneRMPR = hasHistory && oneRM > prevBestOneRM && oneRM > 0;
    const isVolumePR = hasHistory && volume > prevBestVolume && volume > 0;

    return {
      hasHistory,
      isOneRMPR,
      isVolumePR,
      oneRM,
      volume,
      prevBestOneRM,
      prevBestVolume,
      oneRMDelta: hasHistory ? Math.round((oneRM - prevBestOneRM) * 10) / 10 : 0,
      volumeDelta: hasHistory ? Math.round((volume - prevBestVolume) * 10) / 10 : 0,
    };
  }

  /**
   * Evaluates whether a newly completed workout session (single or multi-weight sets)
   * beats prior session records for the same exercise.
   */
  function evaluateSessionPR(existingWorkouts, newRecords) {
    const incoming = (Array.isArray(newRecords) ? newRecords : []).filter((r) => r && typeof r === 'object');
    if (incoming.length === 0) {
      return {
        hasHistory: false,
        isOneRMPR: false,
        isVolumePR: false,
        oneRM: 0,
        volume: 0,
        prevBestOneRM: 0,
        prevBestVolume: 0,
        oneRMDelta: 0,
        volumeDelta: 0,
      };
    }

    const targetDate = incoming[0].date;
    const exerciseName = incoming[0].exerciseName;
    const newIds = new Set(incoming.map((r) => r.id).filter(Boolean));
    const base = (Array.isArray(existingWorkouts) ? existingWorkouts : []).filter(
      (w) => w && typeof w === 'object' && (!w.id || !newIds.has(w.id))
    );

    const combinedHistory = getExerciseHistoryWithPR([...base, ...incoming], exerciseName);
    const targetEntry = combinedHistory.entries.find((e) => e.date === targetDate);
    const priorEntries = combinedHistory.entries.filter((e) => e.date < targetDate);
    const hasHistory = priorEntries.length > 0;
    const prevBestOneRM = hasHistory ? Math.max(...priorEntries.map((e) => e.oneRM)) : 0;
    const prevBestVolume = hasHistory ? Math.max(...priorEntries.map((e) => e.volume)) : 0;
    const oneRM = targetEntry ? targetEntry.oneRM : 0;
    const volume = targetEntry ? targetEntry.volume : 0;

    return {
      hasHistory,
      isOneRMPR: Boolean(hasHistory && oneRM > prevBestOneRM && oneRM > 0),
      isVolumePR: Boolean(hasHistory && volume > prevBestVolume && volume > 0),
      oneRM,
      volume,
      prevBestOneRM,
      prevBestVolume,
      oneRMDelta: hasHistory ? Math.round((oneRM - prevBestOneRM) * 10) / 10 : 0,
      volumeDelta: hasHistory ? Math.round((volume - prevBestVolume) * 10) / 10 : 0,
    };
  }

  /**
   * Lists unique exercises sorted by most recent date, then session count.
   */
  function getUniqueExercises(workouts) {
    const map = new Map();
    const sorted = sortWorkoutsChronological(workouts);

    for (const w of sorted) {
      const key = normalizeExerciseName(w.exerciseName);
      if (!key) continue;
      const oneRM = calculateOneRM(w.weight, w.reps);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name: w.exerciseName.trim(),
          bodyPart: w.bodyPart,
          count: 1,
          lastDate: w.date,
          bestOneRM: oneRM,
        });
      } else {
        existing.name = w.exerciseName.trim();
        existing.bodyPart = w.bodyPart;
        existing.count += 1;
        if (w.date >= existing.lastDate) {
          existing.lastDate = w.date;
        }
        if (oneRM > existing.bestOneRM) {
          existing.bestOneRM = oneRM;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.lastDate !== b.lastDate) return a.lastDate > b.lastDate ? -1 : 1;
      if (a.count !== b.count) return b.count - a.count;
      return a.name.localeCompare(b.name, 'ja');
    });
  }

  /**
   * Filters workouts by period ('all' or number of days inclusive of referenceDate).
   */
  function filterWorkoutsByPeriod(workouts, period, referenceDate) {
    const list = Array.isArray(workouts)
      ? workouts.filter((w) => w && typeof w === 'object')
      : [];
    if (period === 'all' || period === null || period === undefined) {
      return [...list];
    }

    const days = Number(period);
    if (!Number.isFinite(days) || days <= 0) {
      return [...list];
    }

    const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate || Date.now());
    const refMidnight = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    const cutoff = new Date(refMidnight);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    const cutoffStr = formatLocalDate(cutoff);
    const refStr = formatLocalDate(refMidnight);

    return list.filter((w) => typeof w.date === 'string' && w.date >= cutoffStr && w.date <= refStr);
  }

  /**
   * Computes set counts, volumes, and percentage shares for all 6 body parts.
   */
  function calculateBodyPartStats(workouts, period, referenceDate) {
    const filtered = filterWorkoutsByPeriod(workouts, period, referenceDate);

    const accum = {};
    for (const part of BODY_PARTS) {
      accum[part.id] = {
        id: part.id,
        label: part.label,
        color: part.color,
        sets: 0,
        volume: 0,
        sessions: 0,
        setsShare: 0,
        volumeShare: 0,
      };
    }

    let totalSets = 0;
    let totalVolume = 0;

    for (const w of filtered) {
      const part = accum[w.bodyPart];
      if (!part) continue;
      const sets = Math.max(0, Number(w.sets) || 0);
      const volume = calculateVolume(w.weight, w.reps, sets);
      part.sets += sets;
      part.volume = Math.round((part.volume + volume) * 10) / 10;
      part.sessions += 1;
      totalSets += sets;
      totalVolume = Math.round((totalVolume + volume) * 10) / 10;
    }

    const parts = BODY_PARTS.map((bp) => {
      const p = accum[bp.id];
      return {
        ...p,
        setsShare: totalSets > 0 ? Math.round((p.sets / totalSets) * 1000) / 10 : 0,
        volumeShare: totalVolume > 0 ? Math.round((p.volume / totalVolume) * 1000) / 10 : 0,
      };
    });

    return {
      period,
      totalWorkouts: filtered.length,
      totalSets,
      totalVolume,
      parts,
    };
  }

  /**
   * Generates up to 3 actionable Japanese coaching comments based on body part balance.
   */
  function generateBalanceAdvice(stats) {
    if (!stats || stats.totalWorkouts === 0 || stats.totalSets === 0) {
      return [
        {
          level: 'info',
          title: 'まだ記録がありません',
          message: 'この期間のワークアウトが未登録です。「記録」タブからトレーニングを登録すると部位バランスが表示されます。',
        },
      ];
    }

    const advice = [];
    const { parts, totalSets } = stats;
    const partById = parts.reduce((acc, p) => {
      acc[p.id] = p;
      return acc;
    }, {});

    const zeroParts = parts.filter((p) => p.sets === 0);
    if (zeroParts.length > 0) {
      const names = zeroParts.map((p) => p.label).join('・');
      advice.push({
        level: 'warning',
        title: `未実施の部位があります（${names}）`,
        message: `選択期間中に「${names}」のセット数が0です。怪我予防と全身の成長のため、週1〜2セットから取り入れてみましょう。`,
      });
    }

    const maxSets = Math.max(...parts.map((p) => p.sets));
    const dominantPart = parts.find((p) => p.sets === maxSets);

    if (dominantPart && dominantPart.setsShare >= 40 && totalSets >= 6) {
      advice.push({
        level: 'warning',
        title: `${dominantPart.label}への偏りが強めです（${dominantPart.setsShare}%）`,
        message: `総セット数の${dominantPart.setsShare}%が「${dominantPart.label}」に集中しています。疲労の蓄積を防ぐため、他部位の種目もバランス良く配分するのがおすすめです。`,
      });
    }

    const lowTrainedParts = parts.filter(
      (p) => p.sets > 0 && p.setsShare < 8 && maxSets >= p.sets * 3 && totalSets >= 10
    );
    if (lowTrainedParts.length > 0) {
      const names = lowTrainedParts.map((p) => `${p.label}(${p.sets}set)`).join('・');
      advice.push({
        level: 'info',
        title: `セット数が少なめの部位：${names}`,
        message: `他の部位と比べて「${names}」の刺激量が少なめです。次回1〜2セット追加するとバランスが整います。`,
      });
    }

    const pushSets = (partById.chest ? partById.chest.sets : 0) + (partById.shoulders ? partById.shoulders.sets : 0);
    const pullSets = partById.back ? partById.back.sets : 0;
    if (pushSets >= 6 && pullSets > 0 && pushSets >= pullSets * 2.2) {
      advice.push({
        level: 'info',
        title: '押す動作（胸・肩）が引く動作（背中）より多めです',
        message: `胸・肩（計${pushSets}set）に対して背中（${pullSets}set）が少なめです。姿勢維持のため背中の種目も意識して増やしましょう。`,
      });
    } else if (pullSets >= 6 && pushSets > 0 && pullSets >= pushSets * 2.2) {
      advice.push({
        level: 'info',
        title: '引く動作（背中）が押す動作（胸・肩）より多めです',
        message: `背中（${pullSets}set）に対して胸・肩（計${pushSets}set）が少なめです。上半身の前後バランスを意識してみましょう。`,
      });
    }

    const legs = partById.legs;
    if (legs && legs.sets > 0 && legs.setsShare < 12 && totalSets >= 12 && !lowTrainedParts.some((p) => p.id === 'legs')) {
      advice.push({
        level: 'info',
        title: `下半身（脚）の割合がやや控えめです（${legs.setsShare}%）`,
        message: `下半身は大筋群が多く基礎代謝や総合力に直結します。スクワットやレッグプレスを少しずつ増やすのも効果的です。`,
      });
    }

    if (advice.length === 0) {
      advice.push({
        level: 'success',
        title: '全身バランス良くトレーニングできています',
        message: '特定の部位への極端な偏りや未実施部位は見られません。このペースで漸進性過負荷（重量・回数の更新）を続けていきましょう。',
      });
    }

    return advice.slice(0, 3);
  }

  function getBodyPartLabel(id) {
    return BODY_PART_MAP[id] ? BODY_PART_MAP[id].label : id;
  }

  /**
   * Builds monthly calendar grid data and summary stats for a given year and 0-based monthIndex.
   */
  function buildCalendarMonthData(workouts, year, monthIndex, todayDate) {
    const refToday = todayDate instanceof Date ? todayDate : new Date(todayDate || Date.now());
    const todayStr = formatLocalDate(refToday);

    const byDate = new Map();
    for (const w of workouts || []) {
      if (!w || typeof w.date !== 'string') continue;
      let entry = byDate.get(w.date);
      if (!entry) {
        entry = {
          count: 0,
          totalSets: 0,
          totalVolume: 0,
          bodyPartSet: new Set(),
        };
        byDate.set(w.date, entry);
      }
      const sets = Math.max(0, Number(w.sets) || 0);
      const volume = calculateVolume(w.weight, w.reps, sets);
      entry.count += 1;
      entry.totalSets += sets;
      entry.totalVolume = Math.round((entry.totalVolume + volume) * 10) / 10;
      if (w.bodyPart && BODY_PART_MAP[w.bodyPart]) {
        entry.bodyPartSet.add(w.bodyPart);
      }
    }

    const firstOfMonth = new Date(year, monthIndex, 1, 0, 0, 0, 0);
    const lastOfMonth = new Date(year, monthIndex + 1, 0, 0, 0, 0, 0);

    const startDate = new Date(firstOfMonth);
    startDate.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());

    const endDate = new Date(lastOfMonth);
    endDate.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));

    const cells = [];
    let trainedDaysCount = 0;
    let monthTotalWorkouts = 0;
    let monthTotalSets = 0;

    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      const dateStr = formatLocalDate(cursor);
      const inCurrentMonth = cursor.getFullYear() === year && cursor.getMonth() === monthIndex;
      const dayStats = byDate.get(dateStr);

      const count = dayStats ? dayStats.count : 0;
      const totalSets = dayStats ? dayStats.totalSets : 0;
      const totalVolume = dayStats ? dayStats.totalVolume : 0;
      const bodyParts = dayStats
        ? BODY_PARTS.filter((bp) => dayStats.bodyPartSet.has(bp.id)).map((bp) => ({
            id: bp.id,
            label: bp.label,
            color: bp.color,
          }))
        : [];

      if (inCurrentMonth) {
        if (count > 0) trainedDaysCount += 1;
        monthTotalWorkouts += count;
        monthTotalSets += totalSets;
      }

      cells.push({
        dateStr,
        day: cursor.getDate(),
        inCurrentMonth,
        isToday: dateStr === todayStr,
        count,
        totalSets,
        totalVolume,
        bodyParts,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      year,
      monthIndex,
      monthLabel: `${year}年${monthIndex + 1}月`,
      trainedDaysCount,
      monthTotalWorkouts,
      monthTotalSets,
      cells,
    };
  }

  /**
   * Evaluates whether a touch gesture qualifies as a horizontal tab swipe.
   * Supports shorter relaxed swipes, fast flicks, and deliberate drags past commit distance.
   */
  function evaluateSwipeNavigation({
    dx,
    dy,
    durationMs,
    currentTab,
    tabOrder,
    stageWidth = 0,
    lockedHorizontal = false,
    minDistancePx = 42,
    flickDistancePx = 28,
    flickVelocityPxPerMs = 0.28,
    horizontalRatio = 1.2,
    maxDurationMs = 1200,
  }) {
    const order = Array.isArray(tabOrder) && tabOrder.length > 0
      ? tabOrder
      : ['record', 'growth', 'balance', 'history'];
    const currentIndex = order.indexOf(currentTab);
    if (currentIndex === -1) return null;

    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    const hasDuration = durationMs !== undefined && durationMs !== null;
    if (hasDuration && (!Number.isFinite(durationMs) || durationMs < 0)) {
      return null;
    }

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (!lockedHorizontal && absX < absY * horizontalRatio) return null;

    const commitDistancePx =
      stageWidth > 0
        ? Math.max(minDistancePx * 1.8, Math.round(stageWidth * 0.28))
        : Math.max(minDistancePx * 1.8, 100);

    const isDeliberateDrag = absX >= commitDistancePx;
    const isDistanceSwipe = absX >= minDistancePx && (!hasDuration || durationMs <= maxDurationMs);
    const isFastFlick =
      hasDuration &&
      durationMs > 0 &&
      durationMs <= maxDurationMs &&
      absX >= flickDistancePx &&
      absX / durationMs >= flickVelocityPxPerMs;

    if (!isDeliberateDrag && !isDistanceSwipe && !isFastFlick) {
      return null;
    }

    // Swiping left (dx < 0) moves to next tab; swiping right (dx > 0) moves to previous tab
    const nextIndex = dx < 0 ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex < 0 || nextIndex >= order.length) return null;

    return order[nextIndex];
  }

  /**
   * Computes pixel offsets for finger-following horizontal tab swipe drags.
   */
  function computeSwipeDragState({
    dx,
    dy,
    currentTab,
    tabOrder,
    stageWidth,
    gapPx = 16,
    edgeResistance = 0.25,
    maxEdgePull = 48,
  }) {
    const order = Array.isArray(tabOrder) && tabOrder.length > 0
      ? tabOrder
      : ['record', 'growth', 'balance', 'history'];
    const stride = Math.max(1, Number(stageWidth) || 0) + gapPx;
    const currentIndex = order.indexOf(currentTab);

    if (currentIndex === -1 || !Number.isFinite(dx) || dx === 0) {
      return {
        direction: 0,
        neighborTab: null,
        currentOffsetPx: 0,
        neighborOffsetPx: null,
        stride,
      };
    }

    const direction = dx < 0 ? -1 : 1;
    const neighborIndex = currentIndex - direction;

    if (neighborIndex >= 0 && neighborIndex < order.length) {
      const currentOffsetPx = Math.max(-stride, Math.min(stride, Math.round(dx * 10) / 10));
      const neighborOffsetPx = Math.round((currentOffsetPx + (direction < 0 ? stride : -stride)) * 10) / 10;
      return {
        direction,
        neighborTab: order[neighborIndex],
        currentOffsetPx,
        neighborOffsetPx,
        stride,
      };
    }

    const resisted = dx * edgeResistance;
    const currentOffsetPx = Math.max(-maxEdgePull, Math.min(maxEdgePull, Math.round(resisted * 10) / 10));
    return {
      direction,
      neighborTab: null,
      currentOffsetPx,
      neighborOffsetPx: null,
      stride,
    };
  }

  /**
   * Computes viewport-clamped spotlight and popover coordinates for the onboarding walkthrough.
   */
  function computeTutorialPopoverPosition({
    targetRect,
    cardWidth,
    cardHeight,
    viewportWidth,
    viewportHeight,
    margin = 12,
    gap = 14,
    safeTop = 4,
    safeBottom = 4,
  }) {
    const vw = Math.max(200, Number(viewportWidth) || 390);
    const vh = Math.max(200, Number(viewportHeight) || 844);
    const cw = Math.min(vw - margin * 2, Math.max(180, Number(cardWidth) || 320));
    const ch = Math.max(120, Number(cardHeight) || 200);

    const minSpotTop = Math.max(4, Math.round(safeTop));
    const maxSpotBottom = Math.max(minSpotTop + 8, Math.round(vh - Math.max(4, safeBottom)));

    const pad = 6;
    const rawLeft = (targetRect ? targetRect.left : vw / 2) - pad;
    const rawTop = (targetRect ? targetRect.top : vh / 2) - pad;
    const rawRight = (targetRect ? targetRect.right : vw / 2) + pad;
    const rawBottom = (targetRect ? targetRect.bottom : vh / 2) + pad;

    const spotLeft = Math.max(4, Math.min(vw - 8, Math.round(rawLeft)));
    const spotTop = Math.max(minSpotTop, Math.min(maxSpotBottom - 8, Math.round(rawTop)));
    const spotRight = Math.max(spotLeft + 8, Math.min(vw - 4, Math.round(rawRight)));
    const spotBottom = Math.max(spotTop + 8, Math.min(maxSpotBottom, Math.round(rawBottom)));
    const spotlight = {
      top: spotTop,
      left: spotLeft,
      width: spotRight - spotLeft,
      height: spotBottom - spotTop,
    };

    const targetCenterX = spotLeft + spotlight.width / 2;
    const maxLeft = Math.max(margin, vw - cw - margin);
    const left = Math.round(Math.max(margin, Math.min(maxLeft, targetCenterX - cw / 2)));

    const minTop = Math.max(margin, minSpotTop);
    const maxBottom = Math.max(minTop + ch, vh - Math.max(margin, Math.round(safeBottom)));

    let top;
    if (spotBottom + gap + ch <= maxBottom) {
      top = Math.round(spotBottom + gap);
    } else if (spotTop - gap - ch >= minTop) {
      top = Math.round(spotTop - gap - ch);
    } else {
      top = Math.round(Math.max(minTop, maxBottom - ch));
    }

    return { top, left, spotlight };
  }

  /**
   * Parses a strict positive integer (>= 1). Rejects decimals (e.g. "1.5", "1.0"),
   * scientific notation, negative values, zero, empty strings, and non-numeric inputs.
   */
  function parseStrictPositiveInt(rawValue) {
    if (typeof rawValue === 'number') {
      return Number.isInteger(rawValue) && rawValue >= 1 ? rawValue : null;
    }
    if (typeof rawValue !== 'string') return null;
    const trimmed = rawValue.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
  }

  /**
   * Validates workout form inputs strictly before saving.
   */
  function validateWorkoutInput({ date, exerciseName, weightRaw, repsRaw, setsRaw }) {
    if (!date || typeof date !== 'string' || !date.trim()) {
      return { valid: false, field: 'date', error: '日付を入力してください。' };
    }
    const trimmedName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
    if (!trimmedName) {
      return { valid: false, field: 'exerciseName', error: '種目名を入力または選択してください。' };
    }
    const weightStr = weightRaw === undefined || weightRaw === null ? '' : String(weightRaw).trim();
    const weight = weightStr !== '' && typeof weightRaw !== 'boolean' ? Number(weightStr) : NaN;
    if (!Number.isFinite(weight) || weight < 0) {
      return { valid: false, field: 'weight', error: '重量は0以上の数値を入力してください（自重は0）。' };
    }
    const reps = parseStrictPositiveInt(repsRaw);
    if (reps === null) {
      return { valid: false, field: 'reps', error: '回数は1以上の整数を入力してください。' };
    }
    const sets = parseStrictPositiveInt(setsRaw);
    if (sets === null) {
      return { valid: false, field: 'sets', error: 'セット数は1以上の整数を入力してください。' };
    }
    return {
      valid: true,
      value: {
        date: date.trim(),
        exerciseName: trimmedName,
        weight,
        reps,
        sets,
      },
    };
  }

  /**
   * Expands the most recent session date for an exercise into individual set objects.
   */
  function getPreviousSessionSets(workouts, exerciseName) {
    const key = normalizeExerciseName(exerciseName);
    if (!key) return null;

    const matching = sortWorkoutsChronological(workouts).filter(
      (w) => normalizeExerciseName(w.exerciseName) === key
    );
    if (matching.length === 0) return null;

    const latestDate = matching[matching.length - 1].date;
    const sessionEntries = matching.filter((w) => w.date === latestDate);
    const expandedSets = [];

    for (const entry of sessionEntries) {
      const setCount = Math.max(1, Math.min(30, Math.round(Number(entry.sets) || 1)));
      for (let i = 0; i < setCount && expandedSets.length < 30; i += 1) {
        expandedSets.push({
          weight: entry.weight,
          reps: entry.reps,
        });
      }
    }

    if (expandedSets.length === 0) return null;
    return {
      date: latestDate,
      bodyPart: sessionEntries[sessionEntries.length - 1].bodyPart,
      sets: expandedSets,
    };
  }

  /**
   * Validates a single realtime workout set row.
   */
  function validateRealtimeSet({ weightRaw, repsRaw }) {
    const weightStr = weightRaw === undefined || weightRaw === null ? '' : String(weightRaw).trim();
    const weight = weightStr !== '' && typeof weightRaw !== 'boolean' ? Number(weightStr) : NaN;
    if (!Number.isFinite(weight) || weight < 0) {
      return { valid: false, field: 'weight', error: '完了するセットの重量は0以上の数値を入力してください（自重は0）。' };
    }
    const reps = parseStrictPositiveInt(repsRaw);
    if (reps === null) {
      return { valid: false, field: 'reps', error: '完了するセットの回数は1以上の整数を入力してください。' };
    }
    return { valid: true, weight, reps };
  }

  /**
   * Builds standard Workout payload records from checked realtime set rows.
   * Merges consecutive identical (weight, reps) sets to keep history/charts clean.
   */
  function buildWorkoutsFromRealtimeSets({ date, bodyPart, exerciseName, sets, memo = '' }) {
    if (!date || typeof date !== 'string' || !date.trim()) {
      return { valid: false, error: '日付を入力してください。' };
    }
    const trimmedName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
    if (!trimmedName) {
      return { valid: false, error: '種目名を入力または選択してください。' };
    }

    const completedRows = (Array.isArray(sets) ? sets : []).filter((row) => row && row.completed);
    if (completedRows.length === 0) {
      return {
        valid: false,
        error: '完了チェック済みのセットがありません。1セット以上チェックしてから完了してください。',
      };
    }

    const validatedSets = [];
    for (let i = 0; i < completedRows.length; i += 1) {
      const check = validateRealtimeSet({
        weightRaw: completedRows[i].weight,
        repsRaw: completedRows[i].reps,
      });
      if (!check.valid) {
        return { valid: false, error: check.error };
      }
      validatedSets.push({ weight: check.weight, reps: check.reps });
    }

    const trimmedMemo = typeof memo === 'string' ? memo.trim() : '';
    const trimmedDate = date.trim();
    const records = [];
    let totalVolume = 0;
    let bestOneRM = 0;

    for (const s of validatedSets) {
      totalVolume = Math.round((totalVolume + s.weight * s.reps) * 10) / 10;
      const oneRM = calculateOneRM(s.weight, s.reps);
      if (oneRM > bestOneRM) bestOneRM = oneRM;

      const prev = records[records.length - 1];
      if (prev && prev.weight === s.weight && prev.reps === s.reps) {
        prev.sets += 1;
      } else {
        records.push({
          date: trimmedDate,
          bodyPart,
          exerciseName: trimmedName,
          weight: s.weight,
          reps: s.reps,
          sets: 1,
          memo: trimmedMemo,
        });
      }
    }

    return {
      valid: true,
      records,
      totalSets: validatedSets.length,
      totalVolume,
      bestOneRM,
    };
  }

  /**
   * Copies only weight or reps from a previous session into realtime set rows without touching the other field.
   */
  function applyPreviousSessionField(sets, prevSession, field) {
    const base = Array.isArray(sets) ? sets.map((s) => ({ ...s })) : [];
    if (field !== 'weight' && field !== 'reps') return base;
    if (!prevSession || !Array.isArray(prevSession.sets) || prevSession.sets.length === 0) {
      return base;
    }

    const targetLen = Math.max(base.length, prevSession.sets.length);
    const next = Array.from({ length: targetLen }, (_, idx) =>
      base[idx] ? { ...base[idx] } : { weight: '', reps: '', completed: false }
    );

    for (let i = 0; i < prevSession.sets.length; i += 1) {
      const val = prevSession.sets[i][field];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        next[i][field] = String(val);
      }
    }
    return next;
  }

  /**
   * Builds initial realtime set rows pre-filled with real values from the previous session
   * (or inheriting the preceding set when the previous session had fewer sets).
   */
  function buildInitialRealtimeSets(prevSession, defaultCount = 3) {
    const count = Math.max(1, Math.round(Number(defaultCount) || 3));
    if (!prevSession || !Array.isArray(prevSession.sets) || prevSession.sets.length === 0) {
      return Array.from({ length: count }, () => ({
        weight: '',
        reps: '',
        completed: false,
      }));
    }

    const targetLen = Math.max(count, prevSession.sets.length);
    const rows = [];
    for (let i = 0; i < targetLen; i += 1) {
      const refSet = prevSession.sets[i];
      if (refSet) {
        rows.push({
          weight: String(refSet.weight),
          reps: String(refSet.reps),
          completed: false,
        });
      } else if (rows.length > 0) {
        rows.push({
          weight: rows[rows.length - 1].weight,
          reps: rows[rows.length - 1].reps,
          completed: false,
        });
      } else {
        rows.push({ weight: '', reps: '', completed: false });
      }
    }
    return rows;
  }

  /**
   * Computes initial values when appending a new set row, matching same-index previous set first,
   * then falling back to the immediately preceding row.
   */
  function getNextSetInitialValues(currentSets, prevSession) {
    const list = Array.isArray(currentSets) ? currentSets : [];
    const nextIdx = list.length;
    const prevRef =
      prevSession && Array.isArray(prevSession.sets) && prevSession.sets[nextIdx]
        ? prevSession.sets[nextIdx]
        : null;

    if (prevRef) {
      return {
        weight: String(prevRef.weight),
        reps: String(prevRef.reps),
        completed: false,
      };
    }

    if (nextIdx > 0) {
      const prevRow = list[nextIdx - 1];
      const w = prevRow && prevRow.weight !== undefined && prevRow.weight !== null ? String(prevRow.weight).trim() : '';
      const r = prevRow && prevRow.reps !== undefined && prevRow.reps !== null ? String(prevRow.reps).trim() : '';
      if (w !== '' || r !== '') {
        return {
          weight: w,
          reps: r,
          completed: false,
        };
      }
    }

    return { weight: '', reps: '', completed: false };
  }

  /**
   * Inherits weight and reps from the immediately preceding set (idx - 1 -> idx).
   */
  function inheritFromPreviousSet(sets, targetIdx, { onlyIfEmpty = false } = {}) {
    if (!Array.isArray(sets)) return [];
    const next = sets.map((s) => ({ ...s }));
    if (targetIdx < 1 || targetIdx >= next.length) return next;

    const prev = next[targetIdx - 1];
    const curr = next[targetIdx];
    const prevWeight = prev && prev.weight !== undefined && prev.weight !== null ? String(prev.weight).trim() : '';
    const prevReps = prev && prev.reps !== undefined && prev.reps !== null ? String(prev.reps).trim() : '';
    const currWeight = curr && curr.weight !== undefined && curr.weight !== null ? String(curr.weight).trim() : '';
    const currReps = curr && curr.reps !== undefined && curr.reps !== null ? String(curr.reps).trim() : '';

    if (prevWeight !== '' && (!onlyIfEmpty || currWeight === '')) {
      curr.weight = prevWeight;
    }
    if (prevReps !== '' && (!onlyIfEmpty || currReps === '')) {
      curr.reps = prevReps;
    }
    return next;
  }

  /**
   * Formats weight values with consistent decimal places for slider readouts to avoid digit jitter.
   */
  function formatSliderWeight(rawValue) {
    if (rawValue === '' || rawValue === null || rawValue === undefined || typeof rawValue === 'boolean') {
      return '0.0';
    }
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num <= 0) {
      return '0.0';
    }
    const rounded = Math.round(num * 100) / 100;
    if (Math.abs(rounded * 10 - Math.round(rounded * 10)) < 1e-9) {
      return rounded.toFixed(1);
    }
    return rounded.toFixed(2);
  }

  /**
   * Formats a numeric weight for UI display ('自重' when 0kg, else '<n>kg').
   */
  function formatWeightDisplay(weight, formatNumberFn) {
    const num = Number(weight);
    if (Number.isFinite(num) && num === 0) {
      return '自重';
    }
    const formatted = typeof formatNumberFn === 'function' ? formatNumberFn(weight) : String(weight);
    return `${formatted}kg`;
  }

  /**
   * Adjusts weight or reps field value cleanly via +/- delta with field-specific bounds.
   */
  function stepSetFieldValue(rawValue, field, delta) {
    const rawStr = rawValue === undefined || rawValue === null ? '' : String(rawValue).trim();
    const numeric = rawStr !== '' ? Number(rawStr) : NaN;
    const base = Number.isFinite(numeric) ? numeric : 0;

    if (field === 'weight') {
      const next = Math.max(0, Math.round((base + (Number(delta) || 0)) * 10) / 10);
      return String(next);
    }

    if (field === 'reps') {
      const next = Math.max(1, Math.round(base) + Math.round(Number(delta) || 0));
      return String(next);
    }

    return rawStr;
  }

  /**
   * Computes slider min/max/step/value bounds adapted to the current weight.
   */
  function computeWeightSliderBounds(currentWeight) {
    const num = Number(currentWeight);
    const val = Number.isFinite(num) && num > 0 ? num : 0;
    const max = Math.max(150, Math.ceil((val + 25) / 25) * 25);
    const step = val > 0 && Math.abs(val / 2.5 - Math.round(val / 2.5)) > 1e-6 ? 0.5 : 2.5;
    return {
      min: 0,
      max,
      step,
      value: Math.min(max, Math.max(0, val)),
    };
  }

  /**
   * Formats whole seconds into MM:SS string.
   */
  function formatTimerSeconds(totalSeconds) {
    const safe = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  /**
   * Computes remaining milliseconds for background-safe timestamp-based countdown.
   */
  function computeTimerRemainingMs(timerState, nowMs) {
    if (!timerState) return 0;
    if (timerState.status === 'running' && Number.isFinite(timerState.endTimestamp)) {
      return Math.max(0, timerState.endTimestamp - nowMs);
    }
    return Math.max(0, Number(timerState.remainingMs) || 0);
  }

  /**
   * Applies +/- second adjustment cleanly across running, paused, idle, and finished states.
   */
  function adjustTimerState(timerState, deltaSec, nowMs) {
    const base = timerState || { durationSec: 90, remainingMs: 90000, endTimestamp: null, status: 'idle' };
    const deltaMs = (Number(deltaSec) || 0) * 1000;

    if (base.status === 'running' && Number.isFinite(base.endTimestamp)) {
      const nextRem = Math.max(0, Math.min(3600000, base.endTimestamp - nowMs + deltaMs));
      const nextDurSec = Math.max(base.durationSec || 15, Math.ceil(nextRem / 1000));
      return {
        ...base,
        durationSec: nextDurSec,
        endTimestamp: nowMs + nextRem,
        remainingMs: nextRem,
      };
    }

    if (base.status === 'paused') {
      const nextRem = Math.max(5000, Math.min(3600000, (Number(base.remainingMs) || 0) + deltaMs));
      const nextDurSec = Math.max(base.durationSec || 15, Math.ceil(nextRem / 1000));
      return {
        ...base,
        durationSec: nextDurSec,
        remainingMs: nextRem,
      };
    }

    const nextDurSec = Math.max(15, Math.min(3600, Math.round((Number(base.durationSec) || 90) + (Number(deltaSec) || 0))));
    return {
      ...base,
      status: 'idle',
      durationSec: nextDurSec,
      remainingMs: nextDurSec * 1000,
      endTimestamp: null,
    };
  }

  const api = {
    formatLocalDate,
    parseLocalDate,
    daysBetween,
    normalizeExerciseName,
    parseStrictPositiveInt,
    validateWorkoutInput,
    calculateOneRM,
    calculateVolume,
    sortWorkoutsChronological,
    sortWorkoutsNewestFirst,
    getExerciseHistoryWithPR,
    getExerciseHistoryForPeriod,
    getPreviousRecord,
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
    formatTimerSeconds,
    computeTimerRemainingMs,
    adjustTimerState,
    evaluateNewRecordPR,
    evaluateSessionPR,
    getUniqueExercises,
    filterWorkoutsByPeriod,
    calculateBodyPartStats,
    generateBalanceAdvice,
    getBodyPartLabel,
    buildCalendarMonthData,
    evaluateSwipeNavigation,
    computeSwipeDragState,
    computeTutorialPopoverPosition,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.Calculations = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
