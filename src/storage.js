(function (root) {
  'use strict';

  const Constants =
    typeof module !== 'undefined' && module.exports
      ? require('./constants.js')
      : root.LiftLog.Constants;
  const SampleData =
    typeof module !== 'undefined' && module.exports
      ? require('./sampleData.js')
      : root.LiftLog.SampleData;

  const {
    STORAGE_KEYS,
    BODY_PARTS,
    BODY_PART_MAP,
    TIMER_CONFIG,
    REALTIME_CONFIG,
    CURRENT_SCHEMA_VERSION = 2,
  } = Constants;

  let lastStorageError = null;
  const storageErrorListeners = new Set();

  function clearLastStorageError() {
    lastStorageError = null;
  }

  function formatStorageErrorMessage(err) {
    const isQuota = Boolean(
      err &&
        (err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err.code === 22 ||
          err.code === 1014)
    );
    if (isQuota) {
      return 'ブラウザの保存容量が上限に達したため保存できませんでした。履歴タブの「JSON出力」でバックアップを作成してください。';
    }
    return 'ブラウザの制限によりデータを保存できませんでした（プライベートブラウズ設定等を確認してください）。';
  }

  function reportStorageError(context, err) {
    lastStorageError = {
      context,
      name: err && err.name ? String(err.name) : 'StorageError',
      message: formatStorageErrorMessage(err),
      timestamp: Date.now(),
    };
    storageErrorListeners.forEach((listener) => {
      try {
        listener(lastStorageError);
      } catch {
        // Ignore listener errors cleanly
      }
    });
  }

  function onStorageError(listener) {
    if (typeof listener !== 'function') return () => {};
    storageErrorListeners.add(listener);
    return () => {
      storageErrorListeners.delete(listener);
    };
  }

  function getLastStorageError() {
    return lastStorageError;
  }

  function isValidLocalDateString(dateStr) {
    if (typeof dateStr !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const d = new Date(year, month - 1, day, 0, 0, 0, 0);
    return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
  }

  function getStorage() {
    try {
      if (typeof root !== 'undefined' && root.localStorage) {
        return root.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  }

  function sanitizeWorkout(item, fallbackIndex) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    const date = isValidLocalDateString(rawDate) ? rawDate : null;
    const bodyPart = BODY_PART_MAP[item.bodyPart] ? item.bodyPart : null;
    const exerciseName = typeof item.exerciseName === 'string' ? item.exerciseName.trim() : '';
    const hasWeight =
      item.weight !== null &&
      item.weight !== undefined &&
      typeof item.weight !== 'boolean' &&
      String(item.weight).trim() !== '';
    const weight = hasWeight ? Number(item.weight) : NaN;
    const reps = Number(item.reps);
    const sets = Number(item.sets);

    if (!date || !bodyPart || !exerciseName) return null;
    if (!Number.isFinite(weight) || weight < 0) return null;
    if (!Number.isFinite(reps) || reps <= 0) return null;
    if (!Number.isFinite(sets) || sets <= 0) return null;

    return {
      id: typeof item.id === 'string' && item.id ? item.id : `w_${Date.now()}_${fallbackIndex || 0}`,
      date,
      bodyPart,
      exerciseName,
      weight: Math.round(weight * 100) / 100,
      reps: Math.round(reps),
      sets: Math.round(sets),
      memo: typeof item.memo === 'string' ? item.memo.trim() : '',
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
    };
  }

  function readMeta() {
    const storage = getStorage();
    if (!storage) {
      return {
        initialized: false,
        isSample: false,
        tutorialCompleted: false,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
    }
    try {
      const raw = storage.getItem(STORAGE_KEYS.meta);
      if (!raw) {
        return {
          initialized: false,
          isSample: false,
          tutorialCompleted: false,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        };
      }
      const parsed = JSON.parse(raw);
      const initialized = Boolean(parsed && parsed.initialized);
      const isSample = Boolean(parsed && parsed.isSample);
      const tutorialCompleted =
        parsed && typeof parsed.tutorialCompleted === 'boolean'
          ? parsed.tutorialCompleted
          : Boolean(initialized && !isSample);
      const rawVersion = parsed && Number(parsed.schemaVersion);
      const schemaVersion =
        Number.isInteger(rawVersion) && rawVersion >= 1
          ? rawVersion
          : initialized
          ? 1
          : CURRENT_SCHEMA_VERSION;
      return {
        initialized,
        isSample,
        tutorialCompleted,
        schemaVersion,
      };
    } catch {
      return {
        initialized: false,
        isSample: false,
        tutorialCompleted: false,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
    }
  }

  function writeMeta(meta) {
    const storage = getStorage();
    if (!storage) return false;
    try {
      const payload = {
        initialized: Boolean(meta && meta.initialized),
        isSample: Boolean(meta && meta.isSample),
        tutorialCompleted: Boolean(meta && meta.tutorialCompleted),
        schemaVersion:
          meta && Number.isInteger(Number(meta.schemaVersion))
            ? Number(meta.schemaVersion)
            : CURRENT_SCHEMA_VERSION,
      };
      storage.setItem(STORAGE_KEYS.meta, JSON.stringify(payload));
      return true;
    } catch (err) {
      reportStorageError('meta', err);
      return false;
    }
  }

  function migrateV1ToV2(storage) {
    const rawWorkouts = storage.getItem(STORAGE_KEYS.workouts);
    if (rawWorkouts) {
      try {
        const parsed = JSON.parse(rawWorkouts);
        if (Array.isArray(parsed)) {
          const sanitized = parsed.map((item, idx) => sanitizeWorkout(item, idx)).filter(Boolean);
          storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sanitized));
        }
      } catch {
        // Leave unreadable raw value untouched rather than deleting user data
      }
    }

    const rawPresets = storage.getItem(STORAGE_KEYS.presets);
    if (rawPresets) {
      try {
        const parsed = JSON.parse(rawPresets);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const normalized = {};
          for (const part of BODY_PARTS) {
            normalized[part.id] = Array.isArray(parsed[part.id])
              ? sanitizePresetList(parsed[part.id])
              : [...part.presets];
          }
          storage.setItem(STORAGE_KEYS.presets, JSON.stringify(normalized));
        }
      } catch {
        // Ignore preset migration parse failure
      }
    }
  }

  const MIGRATIONS = {
    2: migrateV1ToV2,
  };

  function getSchemaVersion() {
    return readMeta().schemaVersion;
  }

  function migrateStorageIfNeeded() {
    const storage = getStorage();
    if (!storage) {
      return { migrated: false, fromVersion: CURRENT_SCHEMA_VERSION, toVersion: CURRENT_SCHEMA_VERSION };
    }
    const meta = readMeta();
    if (!meta.initialized || meta.schemaVersion >= CURRENT_SCHEMA_VERSION) {
      return { migrated: false, fromVersion: meta.schemaVersion, toVersion: meta.schemaVersion };
    }

    const startVersion = meta.schemaVersion;
    let version = startVersion;
    clearLastStorageError();

    while (version < CURRENT_SCHEMA_VERSION) {
      const nextVersion = version + 1;
      const step = MIGRATIONS[nextVersion];
      if (typeof step === 'function') {
        try {
          step(storage);
        } catch (err) {
          reportStorageError(`migrate_v${nextVersion}`, err);
          return { migrated: false, fromVersion: startVersion, toVersion: version };
        }
      }
      version = nextVersion;
    }

    const wroteMeta = writeMeta({
      ...meta,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    return {
      migrated: wroteMeta && version > startVersion,
      fromVersion: startVersion,
      toVersion: wroteMeta ? version : startVersion,
    };
  }

  function saveWorkouts(workouts, metaUpdates) {
    const sanitized = (workouts || [])
      .map((item, idx) => sanitizeWorkout(item, idx))
      .filter(Boolean);
    const storage = getStorage();
    if (storage) {
      clearLastStorageError();
      try {
        const prevMeta = readMeta();
        storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sanitized));
        writeMeta({
          initialized: true,
          isSample:
            metaUpdates && typeof metaUpdates.isSample === 'boolean'
              ? metaUpdates.isSample
              : prevMeta.isSample,
          tutorialCompleted:
            metaUpdates && typeof metaUpdates.tutorialCompleted === 'boolean'
              ? metaUpdates.tutorialCompleted
              : prevMeta.tutorialCompleted,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        });
      } catch (err) {
        reportStorageError('workouts', err);
      }
    }
    return sanitized;
  }

  function loadWorkouts() {
    const storage = getStorage();
    if (!storage) {
      return SampleData.createSampleWorkouts();
    }

    const metaBefore = readMeta();
    if (metaBefore.initialized && metaBefore.schemaVersion < CURRENT_SCHEMA_VERSION) {
      migrateStorageIfNeeded();
    }

    const meta = readMeta();
    const raw = storage.getItem(STORAGE_KEYS.workouts);

    if (raw === null && !meta.initialized) {
      const sample = SampleData.createSampleWorkouts();
      saveWorkouts(sample, { isSample: true, tutorialCompleted: false });
      return sample;
    }

    if (!raw) {
      return [];
    }

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item, idx) => sanitizeWorkout(item, idx)).filter(Boolean);
    } catch {
      return [];
    }
  }

  function isUsingSampleData() {
    return readMeta().isSample;
  }

  function isTutorialCompleted() {
    return readMeta().tutorialCompleted;
  }

  function shouldShowTutorial() {
    const meta = readMeta();
    return !meta.tutorialCompleted && meta.isSample;
  }

  function markTutorialCompleted() {
    const prevMeta = readMeta();
    writeMeta({
      initialized: true,
      isSample: prevMeta.isSample,
      tutorialCompleted: true,
    });
  }

  function finishTutorialAndClearSample() {
    const meta = readMeta();
    if (meta.isSample) {
      saveWorkouts([], { isSample: false, tutorialCompleted: true });
      return { workouts: [], clearedSample: true };
    }
    markTutorialCompleted();
    return { workouts: loadWorkouts(), clearedSample: false };
  }

  function loadTheme() {
    const storage = getStorage();
    if (storage) {
      try {
        const stored = storage.getItem(STORAGE_KEYS.theme);
        if (stored === 'dark' || stored === 'light') {
          return stored;
        }
      } catch {
        // Ignore storage read errors
      }
    }
    try {
      if (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // Ignore matchMedia errors
    }
    return 'light';
  }

  function saveTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    const storage = getStorage();
    if (storage) {
      clearLastStorageError();
      try {
        storage.setItem(STORAGE_KEYS.theme, next);
      } catch (err) {
        reportStorageError('theme', err);
      }
    }
    return next;
  }

  function normalizePresetKey(name) {
    return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').toLowerCase() : '';
  }

  function getDefaultPresets() {
    const map = {};
    for (const part of BODY_PARTS) {
      map[part.id] = [...part.presets];
    }
    return map;
  }

  function sanitizePresetList(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim().replace(/\s+/g, ' ');
      if (!trimmed) continue;
      const key = normalizePresetKey(trimmed);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
    }
    return out;
  }

  function loadPresets() {
    const defaults = getDefaultPresets();
    const storage = getStorage();
    if (!storage) return defaults;

    try {
      const raw = storage.getItem(STORAGE_KEYS.presets);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return defaults;
      }
      const result = {};
      for (const part of BODY_PARTS) {
        if (Array.isArray(parsed[part.id])) {
          result[part.id] = sanitizePresetList(parsed[part.id]);
        } else {
          result[part.id] = [...part.presets];
        }
      }
      return result;
    } catch {
      return defaults;
    }
  }

  function savePresets(presetsMap) {
    const next = {};
    for (const part of BODY_PARTS) {
      if (presetsMap && Array.isArray(presetsMap[part.id])) {
        next[part.id] = sanitizePresetList(presetsMap[part.id]);
      } else {
        next[part.id] = [...part.presets];
      }
    }
    const storage = getStorage();
    if (storage) {
      clearLastStorageError();
      try {
        storage.setItem(STORAGE_KEYS.presets, JSON.stringify(next));
      } catch (err) {
        reportStorageError('presets', err);
      }
    }
    return next;
  }

  function addPresetExercise(presetsMap, bodyPart, name) {
    if (!BODY_PART_MAP[bodyPart]) {
      return { presets: presetsMap || loadPresets(), added: false, reason: 'invalid_part' };
    }
    const trimmed = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (!trimmed) {
      return { presets: presetsMap || loadPresets(), added: false, reason: 'empty' };
    }
    const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
    const currentList = Array.isArray(base[bodyPart]) ? base[bodyPart] : [...BODY_PART_MAP[bodyPart].presets];
    const key = normalizePresetKey(trimmed);
    if (currentList.some((item) => normalizePresetKey(item) === key)) {
      return { presets: base, added: false, reason: 'duplicate' };
    }
    const saved = savePresets({
      ...base,
      [bodyPart]: [...currentList, trimmed],
    });
    return { presets: saved, added: true };
  }

  function removePresetExercise(presetsMap, bodyPart, name) {
    if (!BODY_PART_MAP[bodyPart]) {
      return presetsMap || loadPresets();
    }
    const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
    const currentList = Array.isArray(base[bodyPart]) ? base[bodyPart] : [...BODY_PART_MAP[bodyPart].presets];
    const key = normalizePresetKey(name);
    const nextList = currentList.filter((item) => normalizePresetKey(item) !== key);
    return savePresets({
      ...base,
      [bodyPart]: nextList,
    });
  }

  function resetBodyPartPresets(presetsMap, bodyPart) {
    if (!BODY_PART_MAP[bodyPart]) {
      return presetsMap || loadPresets();
    }
    const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
    return savePresets({
      ...base,
      [bodyPart]: [...BODY_PART_MAP[bodyPart].presets],
    });
  }

  function generateId() {
    return `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function addWorkoutsBatch(workouts, inputs) {
    const baseTime = Date.now();
    const candidates = (inputs || [])
      .map((input, idx) =>
        sanitizeWorkout(
          {
            ...input,
            id: `${generateId()}_${idx}`,
            createdAt: baseTime + idx,
          },
          idx
        )
      )
      .filter(Boolean);

    if (candidates.length === 0) {
      return { workouts: workouts || [], added: [] };
    }

    const next = [...(workouts || []), ...candidates];
    saveWorkouts(next, { isSample: false });
    return { workouts: next, added: candidates };
  }

  function loadTimerPrefs() {
    const defaultDuration = TIMER_CONFIG ? TIMER_CONFIG.defaultDurationSec : 90;
    const minDuration = TIMER_CONFIG ? TIMER_CONFIG.minDurationSec : 15;
    const maxDuration = TIMER_CONFIG ? TIMER_CONFIG.maxDurationSec : 3600;
    const defaults = { durationSec: defaultDuration, muted: false, autoStart: true };
    const storage = getStorage();
    if (!storage) return defaults;
    try {
      const raw = storage.getItem(STORAGE_KEYS.timerPrefs);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      const dur = Number(parsed.durationSec);
      const durationSec =
        Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration
          ? Math.round(dur)
          : defaults.durationSec;
      return {
        durationSec,
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
        autoStart: typeof parsed.autoStart === 'boolean' ? parsed.autoStart : defaults.autoStart,
      };
    } catch {
      return defaults;
    }
  }

  function saveTimerPrefs(prefs) {
    const defaultDuration = TIMER_CONFIG ? TIMER_CONFIG.defaultDurationSec : 90;
    const minDuration = TIMER_CONFIG ? TIMER_CONFIG.minDurationSec : 15;
    const maxDuration = TIMER_CONFIG ? TIMER_CONFIG.maxDurationSec : 3600;
    const dur = Number(prefs && prefs.durationSec);
    const normalized = {
      durationSec:
        Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration
          ? Math.round(dur)
          : defaultDuration,
      muted: Boolean(prefs && prefs.muted),
      autoStart: prefs && typeof prefs.autoStart === 'boolean' ? prefs.autoStart : true,
    };
    const storage = getStorage();
    if (storage) {
      clearLastStorageError();
      try {
        storage.setItem(STORAGE_KEYS.timerPrefs, JSON.stringify(normalized));
      } catch (err) {
        reportStorageError('timerPrefs', err);
      }
    }
    return normalized;
  }

  function loadRealtimeDraft() {
    const maxSets = REALTIME_CONFIG ? REALTIME_CONFIG.maxSets : 30;
    const storage = getStorage();
    if (!storage) return null;
    try {
      const raw = storage.getItem(STORAGE_KEYS.realtimeDraft);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sets)) return null;
      const bodyPart = BODY_PART_MAP[parsed.bodyPart] ? parsed.bodyPart : 'chest';
      const exerciseName = typeof parsed.exerciseName === 'string' ? parsed.exerciseName : '';
      const memo = typeof parsed.memo === 'string' ? parsed.memo : '';
      const sets = parsed.sets
        .slice(0, maxSets)
        .map((row) => ({
          weight: row && row.weight !== undefined && row.weight !== null ? String(row.weight) : '',
          reps: row && row.reps !== undefined && row.reps !== null ? String(row.reps) : '',
          completed: Boolean(row && row.completed),
        }));
      if (sets.length === 0) return null;
      return { bodyPart, exerciseName, memo, sets };
    } catch {
      return null;
    }
  }

  function saveRealtimeDraft(draft) {
    const maxSets = REALTIME_CONFIG ? REALTIME_CONFIG.maxSets : 30;
    const storage = getStorage();
    if (!storage || !draft || typeof draft !== 'object') return;
    clearLastStorageError();
    try {
      const payload = {
        bodyPart: BODY_PART_MAP[draft.bodyPart] ? draft.bodyPart : 'chest',
        exerciseName: typeof draft.exerciseName === 'string' ? draft.exerciseName : '',
        memo: typeof draft.memo === 'string' ? draft.memo : '',
        sets: Array.isArray(draft.sets)
          ? draft.sets.slice(0, maxSets).map((row) => ({
              weight: row && row.weight !== undefined && row.weight !== null ? String(row.weight) : '',
              reps: row && row.reps !== undefined && row.reps !== null ? String(row.reps) : '',
              completed: Boolean(row && row.completed),
            }))
          : [],
      };
      storage.setItem(STORAGE_KEYS.realtimeDraft, JSON.stringify(payload));
    } catch (err) {
      reportStorageError('realtimeDraft', err);
    }
  }

  function clearRealtimeDraft() {
    const storage = getStorage();
    if (!storage) return;
    try {
      storage.removeItem(STORAGE_KEYS.realtimeDraft);
    } catch {
      // Ignore storage errors
    }
  }

  function addWorkout(workouts, input) {
    const candidate = sanitizeWorkout({
      ...input,
      id: generateId(),
      createdAt: Date.now(),
    });
    if (!candidate) return { workouts, added: null };
    const next = [...(workouts || []), candidate];
    saveWorkouts(next, { isSample: false });
    return { workouts: next, added: candidate };
  }

  function updateWorkout(workouts, id, input) {
    let updatedItem = null;
    const next = (workouts || []).map((item) => {
      if (item.id !== id) return item;
      const sanitized = sanitizeWorkout({
        ...item,
        ...input,
        id: item.id,
        createdAt: item.createdAt,
      });
      if (sanitized) {
        updatedItem = sanitized;
        return sanitized;
      }
      return item;
    });
    if (updatedItem) {
      saveWorkouts(next, { isSample: false });
    }
    return { workouts: next, updated: updatedItem };
  }

  function deleteWorkout(workouts, id) {
    const next = (workouts || []).filter((item) => item.id !== id);
    saveWorkouts(next, { isSample: false });
    return next;
  }

  function clearWorkouts() {
    saveWorkouts([], { isSample: false });
    return [];
  }

  function seedSampleData() {
    const sample = SampleData.createSampleWorkouts();
    saveWorkouts(sample, { isSample: true });
    return sample;
  }

  function sanitizeImportedPresets(rawPresets) {
    if (!rawPresets || typeof rawPresets !== 'object' || Array.isArray(rawPresets)) {
      return null;
    }
    const out = {};
    let hasAny = false;
    for (const part of BODY_PARTS) {
      if (Array.isArray(rawPresets[part.id])) {
        out[part.id] = sanitizePresetList(rawPresets[part.id]);
        hasAny = true;
      }
    }
    return hasAny ? out : null;
  }

  function sanitizeImportedTimerPrefs(rawPrefs) {
    if (!rawPrefs || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
      return null;
    }
    const defaultDuration = TIMER_CONFIG ? TIMER_CONFIG.defaultDurationSec : 90;
    const minDuration = TIMER_CONFIG ? TIMER_CONFIG.minDurationSec : 15;
    const maxDuration = TIMER_CONFIG ? TIMER_CONFIG.maxDurationSec : 3600;
    const dur = Number(rawPrefs.durationSec);
    const hasValidDur = Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration;
    const hasMuted = typeof rawPrefs.muted === 'boolean';
    const hasAutoStart = typeof rawPrefs.autoStart === 'boolean';
    if (!hasValidDur && !hasMuted && !hasAutoStart) {
      return null;
    }
    return {
      durationSec: hasValidDur ? Math.round(dur) : defaultDuration,
      muted: hasMuted ? rawPrefs.muted : false,
      autoStart: hasAutoStart ? rawPrefs.autoStart : true,
    };
  }

  function exportWorkoutsJson(workouts, options) {
    const payload = {
      app: 'マチョめも',
      version: 2,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      workouts: workouts || [],
    };
    if (options && typeof options === 'object') {
      if (options.presets && typeof options.presets === 'object') {
        payload.presets = options.presets;
      }
      if (options.timerPrefs && typeof options.timerPrefs === 'object') {
        payload.timerPrefs = options.timerPrefs;
      }
    }
    return JSON.stringify(payload, null, 2);
  }

  function validateImportWorkoutItem(item, fallbackIndex) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, reason: 'データ形式がオブジェクトではありません' };
    }

    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    if (!isValidLocalDateString(rawDate)) {
      return { ok: false, reason: '日付が不正または未指定' };
    }

    if (typeof item.bodyPart !== 'string' || !BODY_PART_MAP[item.bodyPart]) {
      return { ok: false, reason: '部位が不正または未指定' };
    }

    const exerciseName = typeof item.exerciseName === 'string' ? item.exerciseName.trim() : '';
    if (!exerciseName) {
      return { ok: false, reason: '種目名が未指定' };
    }

    const hasWeight =
      item.weight !== null &&
      item.weight !== undefined &&
      typeof item.weight !== 'boolean' &&
      String(item.weight).trim() !== '';
    const weight = hasWeight ? Number(item.weight) : NaN;
    if (!Number.isFinite(weight) || weight < 0) {
      return { ok: false, reason: '重量が0以上の数値ではありません' };
    }

    const hasReps =
      item.reps !== null &&
      item.reps !== undefined &&
      typeof item.reps !== 'boolean' &&
      String(item.reps).trim() !== '';
    const reps = hasReps ? Number(item.reps) : NaN;
    if (!Number.isInteger(reps) || reps < 1) {
      return { ok: false, reason: '回数が1以上の整数ではありません' };
    }

    const hasSets =
      item.sets !== null &&
      item.sets !== undefined &&
      typeof item.sets !== 'boolean' &&
      String(item.sets).trim() !== '';
    const sets = hasSets ? Number(item.sets) : NaN;
    if (!Number.isInteger(sets) || sets < 1) {
      return { ok: false, reason: 'セット数が1以上の整数ではありません' };
    }

    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `${generateId()}_${fallbackIndex || 0}`;
    const hasCreatedAt =
      item.createdAt !== null &&
      item.createdAt !== undefined &&
      typeof item.createdAt !== 'boolean' &&
      String(item.createdAt).trim() !== '' &&
      Number.isFinite(Number(item.createdAt));
    const createdAt = hasCreatedAt ? Number(item.createdAt) : Date.now() + (fallbackIndex || 0);

    return {
      ok: true,
      workout: {
        id,
        date: rawDate,
        bodyPart: item.bodyPart,
        exerciseName,
        weight: Math.round(weight * 100) / 100,
        reps,
        sets,
        memo: typeof item.memo === 'string' ? item.memo.trim() : '',
        createdAt,
      },
    };
  }

  function parseWorkoutsJson(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      return {
        ok: false,
        error: 'JSONファイルが空です。有効なJSONファイルを選択してください。',
        totalCount: 0,
        validCount: 0,
        skippedCount: 0,
        skippedReasons: [],
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return {
        ok: false,
        error: 'JSONの構文が正しくありません。ファイルの形式を確認してください。',
        totalCount: 0,
        validCount: 0,
        skippedCount: 0,
        skippedReasons: [],
      };
    }

    const items = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray(parsed.workouts)
      ? parsed.workouts
      : null;

    if (!items) {
      return {
        ok: false,
        error: '想定外のJSON形式です。ワークアウトの配列、または「workouts」配列を含むJSONファイルを選択してください。',
        totalCount: 0,
        validCount: 0,
        skippedCount: 0,
        skippedReasons: [],
      };
    }

    if (items.length === 0) {
      return {
        ok: false,
        error: '読み込めるワークアウトデータが含まれていません（0件）。',
        totalCount: 0,
        validCount: 0,
        skippedCount: 0,
        skippedReasons: [],
      };
    }

    const validItems = [];
    const skippedReasons = [];

    items.forEach((item, idx) => {
      const check = validateImportWorkoutItem(item, idx);
      if (check.ok) {
        validItems.push(check.workout);
      } else {
        skippedReasons.push(`${idx + 1}件目: ${check.reason}`);
      }
    });

    const skippedCount = skippedReasons.length;

    if (validItems.length === 0) {
      return {
        ok: false,
        error: `有効なワークアウトデータが見つかりませんでした（全${items.length}件が必須項目不足または不正な値のため読み込みできませんでした）。`,
        totalCount: items.length,
        validCount: 0,
        skippedCount,
        skippedReasons,
      };
    }

    const importedPresets =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? sanitizeImportedPresets(parsed.presets)
        : null;
    const importedTimerPrefs =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? sanitizeImportedTimerPrefs(parsed.timerPrefs)
        : null;

    return {
      ok: true,
      workouts: validItems,
      totalCount: items.length,
      validCount: validItems.length,
      skippedCount,
      skippedReasons,
      importedPresets,
      importedTimerPrefs,
      hasSettings: Boolean(importedPresets || importedTimerPrefs),
    };
  }

  function applyImportedSettings(settings) {
    if (!settings || typeof settings !== 'object') {
      return { presets: null, timerPrefs: null };
    }
    let savedPresets = null;
    let savedTimerPrefs = null;

    const cleanPresets = sanitizeImportedPresets(settings.presets);
    if (cleanPresets) {
      const current = loadPresets();
      savedPresets = savePresets({
        ...current,
        ...cleanPresets,
      });
    }

    const cleanTimer = sanitizeImportedTimerPrefs(settings.timerPrefs);
    if (cleanTimer) {
      savedTimerPrefs = saveTimerPrefs(cleanTimer);
    }

    return {
      presets: savedPresets,
      timerPrefs: savedTimerPrefs,
    };
  }

  function applyImportedWorkouts(existingWorkouts, importedWorkouts, mode = 'merge') {
    const resolvedMode = mode === 'replace' ? 'replace' : 'merge';
    const existingList = Array.isArray(existingWorkouts)
      ? existingWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter(Boolean)
      : [];
    const incomingList = Array.isArray(importedWorkouts)
      ? importedWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter(Boolean)
      : [];

    let duplicateCount = 0;

    if (resolvedMode === 'replace') {
      const seenIds = new Set();
      const deduped = [];
      for (const item of incomingList) {
        if (seenIds.has(item.id)) {
          duplicateCount += 1;
          continue;
        }
        seenIds.add(item.id);
        deduped.push(item);
      }
      const saved = saveWorkouts(deduped, { isSample: false, tutorialCompleted: true });
      return {
        workouts: saved,
        mode: 'replace',
        addedCount: saved.length,
        duplicateCount,
        totalCount: saved.length,
      };
    }

    const existingIds = new Set(existingList.map((item) => item.id));
    const addedItems = [];
    for (const item of incomingList) {
      if (existingIds.has(item.id)) {
        duplicateCount += 1;
        continue;
      }
      existingIds.add(item.id);
      addedItems.push(item);
    }

    const next = [...existingList, ...addedItems];
    const saved = saveWorkouts(next, { isSample: false, tutorialCompleted: true });
    return {
      workouts: saved,
      mode: 'merge',
      addedCount: addedItems.length,
      duplicateCount,
      totalCount: saved.length,
    };
  }

  function importWorkoutsJson(jsonText) {
    const parsed = parseWorkoutsJson(jsonText);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    const result = applyImportedWorkouts([], parsed.workouts, 'replace');
    return result.workouts;
  }

  const api = {
    sanitizeWorkout,
    migrateStorageIfNeeded,
    getSchemaVersion,
    onStorageError,
    getLastStorageError,
    loadWorkouts,
    saveWorkouts,
    addWorkout,
    addWorkoutsBatch,
    updateWorkout,
    deleteWorkout,
    clearWorkouts,
    seedSampleData,
    isUsingSampleData,
    isTutorialCompleted,
    shouldShowTutorial,
    markTutorialCompleted,
    finishTutorialAndClearSample,
    loadTheme,
    saveTheme,
    loadTimerPrefs,
    saveTimerPrefs,
    loadRealtimeDraft,
    saveRealtimeDraft,
    clearRealtimeDraft,
    getDefaultPresets,
    sanitizePresetList,
    loadPresets,
    savePresets,
    addPresetExercise,
    removePresetExercise,
    resetBodyPartPresets,
    exportWorkoutsJson,
    parseWorkoutsJson,
    applyImportedWorkouts,
    applyImportedSettings,
    importWorkoutsJson,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.LiftLog = root.LiftLog || {};
  root.LiftLog.Storage = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
