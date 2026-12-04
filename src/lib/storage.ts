import {
  BODY_PARTS,
  BODY_PART_MAP,
  CURRENT_SCHEMA_VERSION,
  PLATE_CONFIG,
  REALTIME_CONFIG,
  STORAGE_KEYS,
  TIMER_CONFIG,
} from '@/lib/constants';
import { createSampleWorkouts } from '@/lib/sampleData';
import type {
  ApplyImportedSettingsResult,
  ApplyImportedWorkoutsResult,
  BodyPartId,
  ExercisePresetsMap,
  ImportMode,
  MigrationResult,
  ParseWorkoutsResult,
  PlateCalculatorPrefs,
  PresetMutationResult,
  RealtimeDraft,
  RealtimeSetRow,
  StorageErrorInfo,
  StorageMeta,
  ThemeMode,
  TimerPrefs,
  Workout,
  WorkoutInput,
} from '@/types/workout';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type StorageErrorListener = (error: StorageErrorInfo) => void;

let lastStorageError: StorageErrorInfo | null = null;
const storageErrorListeners = new Set<StorageErrorListener>();

function clearLastStorageError(): void {
  lastStorageError = null;
}

function formatStorageErrorMessage(err: unknown): string {
  const errObj = err && typeof err === 'object' ? (err as { name?: unknown; code?: unknown }) : null;
  const isQuota = Boolean(
    errObj &&
      (errObj.name === 'QuotaExceededError' ||
        errObj.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        errObj.code === 22 ||
        errObj.code === 1014)
  );
  if (isQuota) {
    return 'ブラウザの保存容量が上限に達したため保存できませんでした。履歴タブの「JSON出力」でバックアップを作成してください。';
  }
  return 'ブラウザの制限によりデータを保存できませんでした（プライベートブラウズ設定等を確認してください）。';
}

function reportStorageError(context: string, err: unknown): void {
  const errObj = err && typeof err === 'object' ? (err as { name?: unknown }) : null;
  lastStorageError = {
    context,
    name: errObj && errObj.name ? String(errObj.name) : 'StorageError',
    message: formatStorageErrorMessage(err),
    timestamp: Date.now(),
  };
  storageErrorListeners.forEach((listener) => {
    try {
      listener(lastStorageError as StorageErrorInfo);
    } catch {
      // Ignore listener errors cleanly
    }
  });
}

export function onStorageError(listener: StorageErrorListener): () => void {
  if (typeof listener !== 'function') return () => {};
  storageErrorListeners.add(listener);
  return () => {
    storageErrorListeners.delete(listener);
  };
}

export function getLastStorageError(): StorageErrorInfo | null {
  return lastStorageError;
}

function isValidLocalDateString(dateStr: unknown): dateStr is string {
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

function getStorage(): StorageLike | null {
  try {
    const rootGlobal = globalThis as { localStorage?: StorageLike };
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (rootGlobal.localStorage) {
      return rootGlobal.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isBodyPartId(value: unknown): value is BodyPartId {
  return typeof value === 'string' && value in BODY_PART_MAP;
}

export function sanitizeWorkout(item: unknown, fallbackIndex?: number): Workout | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const obj = item as Record<string, unknown>;
  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
  const date = isValidLocalDateString(rawDate) ? rawDate : null;
  const bodyPart = isBodyPartId(obj.bodyPart) ? obj.bodyPart : null;
  const exerciseName = typeof obj.exerciseName === 'string' ? obj.exerciseName.trim() : '';
  const hasWeight =
    obj.weight !== null &&
    obj.weight !== undefined &&
    typeof obj.weight !== 'boolean' &&
    String(obj.weight).trim() !== '';
  const weight = hasWeight ? Number(obj.weight) : NaN;
  const reps = Number(obj.reps);
  const sets = Number(obj.sets);

  if (!date || !bodyPart || !exerciseName) return null;
  if (!Number.isFinite(weight) || weight < 0) return null;
  if (!Number.isFinite(reps) || reps <= 0) return null;
  if (!Number.isFinite(sets) || sets <= 0) return null;

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `w_${Date.now()}_${fallbackIndex || 0}`,
    date,
    bodyPart,
    exerciseName,
    weight: Math.round(weight * 100) / 100,
    reps: Math.round(reps),
    sets: Math.round(sets),
    memo: typeof obj.memo === 'string' ? obj.memo.trim() : '',
    createdAt: Number.isFinite(Number(obj.createdAt)) ? Number(obj.createdAt) : Date.now(),
  };
}

function readMeta(): StorageMeta {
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
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    const initialized = Boolean(parsed && parsed.initialized);
    const isSample = Boolean(parsed && parsed.isSample);
    const tutorialCompleted =
      parsed && typeof parsed.tutorialCompleted === 'boolean'
        ? parsed.tutorialCompleted
        : Boolean(initialized && !isSample);
    const rawVersion = parsed ? Number(parsed.schemaVersion) : NaN;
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

function writeMeta(meta: Partial<StorageMeta>): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const payload: StorageMeta = {
      initialized: Boolean(meta.initialized),
      isSample: Boolean(meta.isSample),
      tutorialCompleted: Boolean(meta.tutorialCompleted),
      schemaVersion:
        meta.schemaVersion !== undefined && Number.isInteger(Number(meta.schemaVersion))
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

function normalizePresetKey(name: unknown): string {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

export function getDefaultPresets(): ExercisePresetsMap {
  const map = {} as ExercisePresetsMap;
  for (const part of BODY_PARTS) {
    map[part.id] = [...part.presets];
  }
  return map;
}

export function sanitizePresetList(list: ReadonlyArray<unknown>): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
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

function migrateV1ToV2(storage: StorageLike): void {
  const rawWorkouts = storage.getItem(STORAGE_KEYS.workouts);
  if (rawWorkouts) {
    try {
      const parsed: unknown = JSON.parse(rawWorkouts);
      if (Array.isArray(parsed)) {
        const sanitized = parsed.map((item, idx) => sanitizeWorkout(item, idx)).filter((w): w is Workout => w !== null);
        storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sanitized));
      }
    } catch {
      // Leave unreadable raw value untouched rather than deleting user data
    }
  }

  const rawPresets = storage.getItem(STORAGE_KEYS.presets);
  if (rawPresets) {
    try {
      const parsed: unknown = JSON.parse(rawPresets);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const normalized = {} as ExercisePresetsMap;
        for (const part of BODY_PARTS) {
          const entry = obj[part.id];
          normalized[part.id] = Array.isArray(entry) ? sanitizePresetList(entry) : [...part.presets];
        }
        storage.setItem(STORAGE_KEYS.presets, JSON.stringify(normalized));
      }
    } catch {
      // Ignore preset migration parse failure
    }
  }
}

const MIGRATIONS: Record<number, (storage: StorageLike) => void> = {
  2: migrateV1ToV2,
};

export function getSchemaVersion(): number {
  return readMeta().schemaVersion;
}

export function migrateStorageIfNeeded(): MigrationResult {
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

export function saveWorkouts(
  workouts: ReadonlyArray<unknown>,
  metaUpdates?: { isSample?: boolean; tutorialCompleted?: boolean }
): Workout[] {
  const sanitized = (workouts || [])
    .map((item, idx) => sanitizeWorkout(item, idx))
    .filter((w): w is Workout => w !== null);
  const storage = getStorage();
  if (storage) {
    clearLastStorageError();
    try {
      const prevMeta = readMeta();
      storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sanitized));
      writeMeta({
        initialized: true,
        isSample:
          metaUpdates && typeof metaUpdates.isSample === 'boolean' ? metaUpdates.isSample : prevMeta.isSample,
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

export function loadWorkouts(): Workout[] {
  const storage = getStorage();
  if (!storage) {
    return createSampleWorkouts();
  }

  const metaBefore = readMeta();
  if (metaBefore.initialized && metaBefore.schemaVersion < CURRENT_SCHEMA_VERSION) {
    migrateStorageIfNeeded();
  }

  const meta = readMeta();
  const raw = storage.getItem(STORAGE_KEYS.workouts);

  if (raw === null && !meta.initialized) {
    const sample = createSampleWorkouts();
    saveWorkouts(sample, { isSample: true, tutorialCompleted: false });
    return sample;
  }

  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => sanitizeWorkout(item, idx)).filter((w): w is Workout => w !== null);
  } catch {
    return [];
  }
}

export function isUsingSampleData(): boolean {
  return readMeta().isSample;
}

export function isTutorialCompleted(): boolean {
  return readMeta().tutorialCompleted;
}

export function shouldShowTutorial(): boolean {
  const meta = readMeta();
  return !meta.tutorialCompleted && meta.isSample;
}

export function markTutorialCompleted(): void {
  const prevMeta = readMeta();
  writeMeta({
    initialized: true,
    isSample: prevMeta.isSample,
    tutorialCompleted: true,
  });
}

export function finishTutorialAndClearSample(): { workouts: Workout[]; clearedSample: boolean } {
  const meta = readMeta();
  if (meta.isSample) {
    saveWorkouts([], { isSample: false, tutorialCompleted: true });
    return { workouts: [], clearedSample: true };
  }
  markTutorialCompleted();
  return { workouts: loadWorkouts(), clearedSample: false };
}

export function loadTheme(): ThemeMode {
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
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore matchMedia errors
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): ThemeMode {
  const next: ThemeMode = theme === 'dark' ? 'dark' : 'light';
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

export function loadPresets(): ExercisePresetsMap {
  const defaults = getDefaultPresets();
  const storage = getStorage();
  if (!storage) return defaults;

  try {
    const raw = storage.getItem(STORAGE_KEYS.presets);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    const obj = parsed as Record<string, unknown>;
    const result = {} as ExercisePresetsMap;
    for (const part of BODY_PARTS) {
      const entry = obj[part.id];
      result[part.id] = Array.isArray(entry) ? sanitizePresetList(entry) : [...part.presets];
    }
    return result;
  } catch {
    return defaults;
  }
}

export function savePresets(presetsMap: Partial<ExercisePresetsMap> | null | undefined): ExercisePresetsMap {
  const next = {} as ExercisePresetsMap;
  for (const part of BODY_PARTS) {
    const entry = presetsMap?.[part.id];
    next[part.id] = Array.isArray(entry) ? sanitizePresetList(entry) : [...part.presets];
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

export function addPresetExercise(
  presetsMap: ExercisePresetsMap | null | undefined,
  bodyPart: BodyPartId,
  name: string
): PresetMutationResult {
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

export function removePresetExercise(
  presetsMap: ExercisePresetsMap | null | undefined,
  bodyPart: BodyPartId,
  name: string
): ExercisePresetsMap {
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

export function resetBodyPartPresets(
  presetsMap: ExercisePresetsMap | null | undefined,
  bodyPart: BodyPartId
): ExercisePresetsMap {
  if (!BODY_PART_MAP[bodyPart]) {
    return presetsMap || loadPresets();
  }
  const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
  return savePresets({
    ...base,
    [bodyPart]: [...BODY_PART_MAP[bodyPart].presets],
  });
}

function generateId(): string {
  return `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function addWorkoutsBatch(
  workouts: ReadonlyArray<Workout>,
  inputs: ReadonlyArray<WorkoutInput>
): { workouts: Workout[]; added: Workout[] } {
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
    .filter((w): w is Workout => w !== null);

  if (candidates.length === 0) {
    return { workouts: [...(workouts || [])], added: [] };
  }

  const next = [...(workouts || []), ...candidates];
  saveWorkouts(next, { isSample: false });
  return { workouts: next, added: candidates };
}

export function loadTimerPrefs(): TimerPrefs {
  const defaultDuration = TIMER_CONFIG.defaultDurationSec;
  const minDuration = TIMER_CONFIG.minDurationSec;
  const maxDuration = TIMER_CONFIG.maxDurationSec;
  const defaults: TimerPrefs = { durationSec: defaultDuration, muted: false, autoStart: true };
  const storage = getStorage();
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(STORAGE_KEYS.timerPrefs);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const obj = parsed as Record<string, unknown>;
    const dur = Number(obj.durationSec);
    const durationSec =
      Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration ? Math.round(dur) : defaults.durationSec;
    return {
      durationSec,
      muted: typeof obj.muted === 'boolean' ? obj.muted : defaults.muted,
      autoStart: typeof obj.autoStart === 'boolean' ? obj.autoStart : defaults.autoStart,
    };
  } catch {
    return defaults;
  }
}

export function saveTimerPrefs(prefs: Partial<TimerPrefs>): TimerPrefs {
  const defaultDuration = TIMER_CONFIG.defaultDurationSec;
  const minDuration = TIMER_CONFIG.minDurationSec;
  const maxDuration = TIMER_CONFIG.maxDurationSec;
  const dur = Number(prefs.durationSec);
  const normalized: TimerPrefs = {
    durationSec: Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration ? Math.round(dur) : defaultDuration,
    muted: Boolean(prefs.muted),
    autoStart: typeof prefs.autoStart === 'boolean' ? prefs.autoStart : true,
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

const VALID_BAR_WEIGHTS = new Set<number>(PLATE_CONFIG.barWeightPresets.map((item) => item.weightKg));
const ALLOWED_PLATE_CENTI_SET = new Set<number>(
  PLATE_CONFIG.allPlateWeightsKg.map((w) => Math.round(w * 100))
);

export function getDefaultPlatePrefs(): PlateCalculatorPrefs {
  return {
    barWeightKg: PLATE_CONFIG.defaultBarWeightKg,
    enabledPlatesKg: [...PLATE_CONFIG.defaultEnabledPlatesKg],
  };
}

function sanitizePlatePrefs(
  raw: unknown,
  fallback?: PlateCalculatorPrefs
): PlateCalculatorPrefs {
  const base = fallback ?? getDefaultPlatePrefs();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      barWeightKg: base.barWeightKg,
      enabledPlatesKg: [...base.enabledPlatesKg],
    };
  }
  const obj = raw as Record<string, unknown>;
  const hasBar =
    obj.barWeightKg !== null &&
    obj.barWeightKg !== undefined &&
    typeof obj.barWeightKg !== 'boolean' &&
    String(obj.barWeightKg).trim() !== '';
  const parsedBar = hasBar ? Number(obj.barWeightKg) : NaN;
  const barWeightKg =
    Number.isFinite(parsedBar) && VALID_BAR_WEIGHTS.has(parsedBar)
      ? parsedBar
      : base.barWeightKg;

  let enabledPlatesKg = [...base.enabledPlatesKg];
  if (Array.isArray(obj.enabledPlatesKg)) {
    const seen = new Set<number>();
    const centis: number[] = [];
    for (const item of obj.enabledPlatesKg) {
      if (item === null || item === undefined || typeof item === 'boolean' || String(item).trim() === '') {
        continue;
      }
      const num = Number(item);
      if (!Number.isFinite(num) || num <= 0) continue;
      const centi = Math.round(num * 100);
      if (!ALLOWED_PLATE_CENTI_SET.has(centi) || seen.has(centi)) continue;
      seen.add(centi);
      centis.push(centi);
    }
    centis.sort((a, b) => b - a);
    if (centis.length > 0) {
      enabledPlatesKg = centis.map((c) => c / 100);
    } else {
      enabledPlatesKg = [...PLATE_CONFIG.defaultEnabledPlatesKg];
    }
  }

  return {
    barWeightKg,
    enabledPlatesKg,
  };
}

export function loadPlatePrefs(): PlateCalculatorPrefs {
  const defaults = getDefaultPlatePrefs();
  const storage = getStorage();
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(STORAGE_KEYS.platePrefs);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    return sanitizePlatePrefs(parsed, defaults);
  } catch {
    return defaults;
  }
}

export function savePlatePrefs(prefs: Partial<PlateCalculatorPrefs>): PlateCalculatorPrefs {
  const current = prefs && prefs.enabledPlatesKg === undefined ? loadPlatePrefs() : getDefaultPlatePrefs();
  const normalized = sanitizePlatePrefs(prefs, current);
  const storage = getStorage();
  if (storage) {
    clearLastStorageError();
    try {
      storage.setItem(STORAGE_KEYS.platePrefs, JSON.stringify(normalized));
    } catch (err) {
      reportStorageError('platePrefs', err);
    }
  }
  return normalized;
}

export function loadRealtimeDraft(): RealtimeDraft | null {
  const maxSets = REALTIME_CONFIG.maxSets;
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEYS.realtimeDraft);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.sets)) return null;
    const bodyPart: BodyPartId = isBodyPartId(obj.bodyPart) ? obj.bodyPart : 'chest';
    const exerciseName = typeof obj.exerciseName === 'string' ? obj.exerciseName : '';
    const memo = typeof obj.memo === 'string' ? obj.memo : '';
    const sets: RealtimeSetRow[] = obj.sets.slice(0, maxSets).map((rawRow) => {
      const row = rawRow && typeof rawRow === 'object' ? (rawRow as Record<string, unknown>) : null;
      return {
        weight: row && row.weight !== undefined && row.weight !== null ? String(row.weight) : '',
        reps: row && row.reps !== undefined && row.reps !== null ? String(row.reps) : '',
        completed: Boolean(row && row.completed),
      };
    });
    if (sets.length === 0) return null;
    return { bodyPart, exerciseName, memo, sets };
  } catch {
    return null;
  }
}

export function saveRealtimeDraft(draft: Partial<RealtimeDraft>): void {
  const maxSets = REALTIME_CONFIG.maxSets;
  const storage = getStorage();
  if (!storage || !draft || typeof draft !== 'object') return;
  clearLastStorageError();
  try {
    const payload: RealtimeDraft = {
      bodyPart: isBodyPartId(draft.bodyPart) ? draft.bodyPart : 'chest',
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

export function clearRealtimeDraft(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEYS.realtimeDraft);
  } catch {
    // Ignore storage errors
  }
}

export function addWorkout(
  workouts: ReadonlyArray<Workout>,
  input: WorkoutInput
): { workouts: Workout[]; added: Workout | null } {
  const candidate = sanitizeWorkout({
    ...input,
    id: generateId(),
    createdAt: Date.now(),
  });
  if (!candidate) return { workouts: [...workouts], added: null };
  const next = [...(workouts || []), candidate];
  saveWorkouts(next, { isSample: false });
  return { workouts: next, added: candidate };
}

export function updateWorkout(
  workouts: ReadonlyArray<Workout>,
  id: string,
  input: Partial<WorkoutInput>
): { workouts: Workout[]; updated: Workout | null } {
  let updatedItem: Workout | null = null;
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

export function deleteWorkout(workouts: ReadonlyArray<Workout>, id: string): Workout[] {
  const next = (workouts || []).filter((item) => item.id !== id);
  saveWorkouts(next, { isSample: false });
  return next;
}

export function clearWorkouts(): Workout[] {
  saveWorkouts([], { isSample: false });
  return [];
}

export function seedSampleData(): Workout[] {
  const sample = createSampleWorkouts();
  saveWorkouts(sample, { isSample: true });
  return sample;
}

function sanitizeImportedPresets(rawPresets: unknown): Partial<ExercisePresetsMap> | null {
  if (!rawPresets || typeof rawPresets !== 'object' || Array.isArray(rawPresets)) {
    return null;
  }
  const obj = rawPresets as Record<string, unknown>;
  const out: Partial<ExercisePresetsMap> = {};
  let hasAny = false;
  for (const part of BODY_PARTS) {
    const entry = obj[part.id];
    if (Array.isArray(entry)) {
      out[part.id] = sanitizePresetList(entry);
      hasAny = true;
    }
  }
  return hasAny ? out : null;
}

function sanitizeImportedTimerPrefs(rawPrefs: unknown): TimerPrefs | null {
  if (!rawPrefs || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
    return null;
  }
  const obj = rawPrefs as Record<string, unknown>;
  const defaultDuration = TIMER_CONFIG.defaultDurationSec;
  const minDuration = TIMER_CONFIG.minDurationSec;
  const maxDuration = TIMER_CONFIG.maxDurationSec;
  const dur = Number(obj.durationSec);
  const hasValidDur = Number.isFinite(dur) && dur >= minDuration && dur <= maxDuration;
  const hasMuted = typeof obj.muted === 'boolean';
  const hasAutoStart = typeof obj.autoStart === 'boolean';
  if (!hasValidDur && !hasMuted && !hasAutoStart) {
    return null;
  }
  return {
    durationSec: hasValidDur ? Math.round(dur) : defaultDuration,
    muted: hasMuted ? (obj.muted as boolean) : false,
    autoStart: hasAutoStart ? (obj.autoStart as boolean) : true,
  };
}

export function exportWorkoutsJson(
  workouts: ReadonlyArray<Workout>,
  options?: { presets?: Partial<ExercisePresetsMap>; timerPrefs?: TimerPrefs }
): string {
  const payload: {
    app: string;
    version: number;
    schemaVersion: number;
    exportedAt: string;
    workouts: ReadonlyArray<Workout>;
    presets?: Partial<ExercisePresetsMap>;
    timerPrefs?: TimerPrefs;
  } = {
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

type ValidateImportResult = { ok: true; workout: Workout } | { ok: false; reason: string };

function validateImportWorkoutItem(item: unknown, fallbackIndex?: number): ValidateImportResult {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { ok: false, reason: 'データ形式がオブジェクトではありません' };
  }
  const obj = item as Record<string, unknown>;

  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
  if (!isValidLocalDateString(rawDate)) {
    return { ok: false, reason: '日付が不正または未指定' };
  }

  if (!isBodyPartId(obj.bodyPart)) {
    return { ok: false, reason: '部位が不正または未指定' };
  }

  const exerciseName = typeof obj.exerciseName === 'string' ? obj.exerciseName.trim() : '';
  if (!exerciseName) {
    return { ok: false, reason: '種目名が未指定' };
  }

  const hasWeight =
    obj.weight !== null &&
    obj.weight !== undefined &&
    typeof obj.weight !== 'boolean' &&
    String(obj.weight).trim() !== '';
  const weight = hasWeight ? Number(obj.weight) : NaN;
  if (!Number.isFinite(weight) || weight < 0) {
    return { ok: false, reason: '重量が0以上の数値ではありません' };
  }

  const hasReps =
    obj.reps !== null &&
    obj.reps !== undefined &&
    typeof obj.reps !== 'boolean' &&
    String(obj.reps).trim() !== '';
  const reps = hasReps ? Number(obj.reps) : NaN;
  if (!Number.isInteger(reps) || reps < 1) {
    return { ok: false, reason: '回数が1以上の整数ではありません' };
  }

  const hasSets =
    obj.sets !== null &&
    obj.sets !== undefined &&
    typeof obj.sets !== 'boolean' &&
    String(obj.sets).trim() !== '';
  const sets = hasSets ? Number(obj.sets) : NaN;
  if (!Number.isInteger(sets) || sets < 1) {
    return { ok: false, reason: 'セット数が1以上の整数ではありません' };
  }

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `${generateId()}_${fallbackIndex || 0}`;
  const hasCreatedAt =
    obj.createdAt !== null &&
    obj.createdAt !== undefined &&
    typeof obj.createdAt !== 'boolean' &&
    String(obj.createdAt).trim() !== '' &&
    Number.isFinite(Number(obj.createdAt));
  const createdAt = hasCreatedAt ? Number(obj.createdAt) : Date.now() + (fallbackIndex || 0);

  return {
    ok: true,
    workout: {
      id,
      date: rawDate,
      bodyPart: obj.bodyPart,
      exerciseName,
      weight: Math.round(weight * 100) / 100,
      reps,
      sets,
      memo: typeof obj.memo === 'string' ? obj.memo.trim() : '',
      createdAt,
    },
  };
}

export function parseWorkoutsJson(jsonText: string): ParseWorkoutsResult {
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

  let parsed: unknown;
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

  const wrapper =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  const items = Array.isArray(parsed) ? parsed : wrapper && Array.isArray(wrapper.workouts) ? wrapper.workouts : null;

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

  const validItems: Workout[] = [];
  const skippedReasons: string[] = [];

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

  const importedPresets = wrapper ? sanitizeImportedPresets(wrapper.presets) : null;
  const importedTimerPrefs = wrapper ? sanitizeImportedTimerPrefs(wrapper.timerPrefs) : null;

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

export function applyImportedSettings(settings: {
  presets?: Partial<ExercisePresetsMap> | null;
  timerPrefs?: TimerPrefs | null;
} | null | undefined): ApplyImportedSettingsResult {
  if (!settings || typeof settings !== 'object') {
    return { presets: null, timerPrefs: null };
  }
  let savedPresets: ExercisePresetsMap | null = null;
  let savedTimerPrefs: TimerPrefs | null = null;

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

export function applyImportedWorkouts(
  existingWorkouts: ReadonlyArray<unknown>,
  importedWorkouts: ReadonlyArray<unknown>,
  mode: ImportMode = 'merge'
): ApplyImportedWorkoutsResult {
  const resolvedMode: ImportMode = mode === 'replace' ? 'replace' : 'merge';
  const existingList = Array.isArray(existingWorkouts)
    ? existingWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter((w): w is Workout => w !== null)
    : [];
  const incomingList = Array.isArray(importedWorkouts)
    ? importedWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter((w): w is Workout => w !== null)
    : [];

  let duplicateCount = 0;

  if (resolvedMode === 'replace') {
    const seenIds = new Set<string>();
    const deduped: Workout[] = [];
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
  const addedItems: Workout[] = [];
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

export function importWorkoutsJson(jsonText: string): Workout[] {
  const parsed = parseWorkoutsJson(jsonText);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  const result = applyImportedWorkouts([], parsed.workouts, 'replace');
  return result.workouts;
}
