import { isPositiveInteger, resolveLegacyCardioName, type CardioDraft } from '@/lib/cardio';
import {
  EXERCISE_GROUPS,
  EXERCISE_GROUP_MAP,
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
  ExerciseGroup,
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
  WorkoutRecord,
  CardioWorkoutInput,
  WorkoutSaveResult,
  WorkoutSortOrder,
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
    return '保存容量が不足しています。空き容量を確保してから再度保存してください。';
  }
  return 'ブラウザの制限によりデータを保存できませんでした（プライベートブラウズ設定等を確認してください）。';
}

function reportStorageError(context: string, err: unknown, message = formatStorageErrorMessage(err)): void {
  const errObj = err && typeof err === 'object' ? (err as { name?: unknown }) : null;
  lastStorageError = {
    context,
    name: errObj && errObj.name ? String(errObj.name) : 'StorageError',
    message,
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

const MAX_SORT_ORDER_DEPTH = 64;

function parseWorkoutSortOrder(
  raw: unknown
): { valid: true; order?: WorkoutSortOrder } | { valid: false } {
  if (raw === undefined) return { valid: true };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { valid: false };
  const obj = raw as Record<string, unknown>;
  const hasCreatedAt =
    obj.createdAt !== null &&
    obj.createdAt !== undefined &&
    typeof obj.createdAt !== 'boolean' &&
    String(obj.createdAt).trim() !== '';
  const createdAt = hasCreatedAt ? Number(obj.createdAt) : NaN;
  const originId = typeof obj.originId === 'string' ? obj.originId.trim() : '';
  if (!Number.isFinite(createdAt) || !originId || !Array.isArray(obj.path)) {
    return { valid: false };
  }
  if (obj.path.length === 0 || obj.path.length > MAX_SORT_ORDER_DEPTH) {
    return { valid: false };
  }
  const path: number[] = [];
  for (const segment of obj.path) {
    if (typeof segment !== 'number' || !Number.isSafeInteger(segment) || segment < 0) {
      return { valid: false };
    }
    path.push(segment);
  }
  return { valid: true, order: { createdAt, originId, path } };
}

export function sanitizeWorkout(item: unknown, fallbackIndex?: number): WorkoutRecord | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const obj = item as Record<string, unknown>;
  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
  const date = isValidLocalDateString(rawDate) ? rawDate : null;
  const rawName = typeof obj.exerciseName === 'string' ? obj.exerciseName.trim() : '';
  const exerciseName = rawName || (obj.kind === 'cardio' ? resolveLegacyCardioName(obj.activity) : '');
  const parsedOrder = parseWorkoutSortOrder(obj.order);
  if (!date || !exerciseName || !parsedOrder.valid) return null;
  const fields = {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `w_${Date.now()}_${fallbackIndex || 0}`,
    date,
    exerciseName,
    memo: typeof obj.memo === 'string' ? obj.memo.trim() : '',
    createdAt: Number.isFinite(Number(obj.createdAt)) ? Number(obj.createdAt) : Date.now(),
    ...(parsedOrder.order ? { order: parsedOrder.order } : {}),
  };

  if (obj.kind === 'cardio') {
    if (obj.durationMinutes === undefined && obj.distanceMeters === undefined) return null;
    if (obj.durationMinutes !== undefined && !isPositiveInteger(obj.durationMinutes)) return null;
    if (obj.distanceMeters !== undefined && !isPositiveInteger(obj.distanceMeters)) return null;
    return {
      ...fields,
      kind: 'cardio',
      ...(obj.durationMinutes === undefined ? {} : { durationMinutes: obj.durationMinutes }),
      ...(obj.distanceMeters === undefined ? {} : { distanceMeters: obj.distanceMeters }),
    };
  }

  if (obj.kind !== undefined && obj.kind !== 'strength') return null;
  const bodyPart = isBodyPartId(obj.bodyPart) ? obj.bodyPart : null;
  const hasWeight =
    obj.weight !== null &&
    obj.weight !== undefined &&
    typeof obj.weight !== 'boolean' &&
    String(obj.weight).trim() !== '';
  const weight = hasWeight ? Number(obj.weight) : NaN;
  const reps = Number(obj.reps);
  const sets = Number(obj.sets);

  if (!bodyPart) return null;
  if (!Number.isFinite(weight) || weight < 0) return null;
  if (!Number.isFinite(reps) || reps <= 0) return null;
  if (!Number.isFinite(sets) || sets <= 0) return null;

  return { ...fields, bodyPart, weight: Math.round(weight * 100) / 100, reps: Math.round(reps), sets: Math.round(sets) };
}

export function validMetadata(value: unknown): value is Partial<StorageMeta> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const meta = value as Partial<StorageMeta>;
  return typeof meta.initialized === 'boolean' &&
    (meta.isSample === undefined || typeof meta.isSample === 'boolean') &&
    (meta.tutorialCompleted === undefined || typeof meta.tutorialCompleted === 'boolean');
}

function readMeta(strict = false): StorageMeta {
  const storage = getStorage();
  if (!storage) {
    if (strict) throw new Error('Storage unavailable');
    return {
      initialized: false,
      isSample: false,
      tutorialCompleted: false,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  }
  try {
    const raw = storage.getItem(STORAGE_KEYS.meta);
    if (raw === null) {
      return {
        initialized: false,
        isSample: false,
        tutorialCompleted: false,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!validMetadata(parsed)) throw new SyntaxError('Invalid workout metadata');
    const initialized = Boolean(parsed.initialized);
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
  } catch (err) {
    if (strict) throw err;
    return {
      initialized: false,
      isSample: false,
      tutorialCompleted: false,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  }
}

function writeMeta(meta: Partial<StorageMeta>, warning?: string): boolean {
  const storage = getStorage();
  try {
    if (!storage) throw new Error('Storage unavailable');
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
    reportStorageError('meta', err, warning);
    return false;
  }
}

function normalizePresetKey(name: unknown): string {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

export function getDefaultPresets(): ExercisePresetsMap {
  const map = {} as ExercisePresetsMap;
  for (const part of EXERCISE_GROUPS) {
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

// A second read under the write lock must see the same identity and order,
// including for older records that predate IDs or creation timestamps.
function decodeStoredWorkout(item: unknown, index: number): WorkoutRecord | null {
  const record = sanitizeWorkout(item, index);
  if (!record) return null;
  const raw = item as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !raw.id) record.id = `legacy_${index}_${record.date}`;
  if (!Number.isFinite(Number(raw.createdAt))) record.createdAt = index;
  return record;
}

function migrateV1ToV2(storage: StorageLike): void {
  const rawWorkouts = storage.getItem(STORAGE_KEYS.workouts);
  if (rawWorkouts) {
    try {
      const parsed: unknown = JSON.parse(rawWorkouts);
      if (Array.isArray(parsed)) {
        const sanitized = parsed.map(decodeStoredWorkout);
        if (!sanitized.includes(null)) storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sanitized));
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
        for (const part of EXERCISE_GROUPS) {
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

const META_WARNING = '履歴は保存されましたが、管理情報を更新できませんでした。';
const LOAD_ERROR = '履歴を読み込めません。ブラウザの保存設定を確認してください。';
const INVALID_HISTORY = '履歴の形式を確認できないため、上書きを停止しました。';

export function encodeWorkout(workout: WorkoutRecord): WorkoutRecord {
  return workout.kind === 'cardio' ? workout : { ...workout, kind: 'strength' };
}

export function saveWorkouts(
  workouts: ReadonlyArray<unknown>,
  metaUpdates?: { isSample?: boolean; tutorialCompleted?: boolean }
): WorkoutSaveResult {
  clearLastStorageError();
  const storage = getStorage();
  let prevMeta: StorageMeta;
  try {
    if (!storage) throw new Error('Storage unavailable');
    prevMeta = readMeta(true);
    const sanitized = workouts.map((item, idx) => sanitizeWorkout(item, idx));
    const records = sanitized.filter((w) => w !== null);
    if (records.length !== sanitized.length) {
      return { status: 'failed', message: '保存できない記録があります。入力内容を確認してください。' };
    }
    storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(records.map(encodeWorkout)));
  } catch (err) {
    const message = formatStorageErrorMessage(err);
    reportStorageError('workouts', err, message);
    return { status: 'failed', message };
  }

  // The history is already committed. Retrying an append would duplicate sets.
  const wroteMeta = writeMeta({
    initialized: true,
    isSample: metaUpdates?.isSample ?? prevMeta.isSample,
    tutorialCompleted: metaUpdates?.tutorialCompleted ?? prevMeta.tutorialCompleted,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  }, META_WARNING);
  return wroteMeta ? { status: 'saved' } : { status: 'partial', message: META_WARNING };
}

export function readWorkoutHistory(seedSample = true) {
  const storage = getStorage();
  try {
    if (!storage) throw new Error('Storage unavailable');
    const meta = readMeta(true);
    const raw = storage.getItem(STORAGE_KEYS.workouts);
    if (raw === null && (!meta.initialized || meta.isSample) && seedSample) {
      // Never persist demo records without a marker identifying them as samples.
      if (!writeMeta({ initialized: true, isSample: true, tutorialCompleted: false })) {
        return { workouts: [], error: 'サンプルを保存できません。ブラウザの保存設定や空き容量を確認してください。', isSample: false };
      }
      const sample = createSampleWorkouts();
      try {
        storage.setItem(STORAGE_KEYS.workouts, JSON.stringify(sample));
      } catch (err) {
        return { workouts: [], error: formatStorageErrorMessage(err), isSample: false };
      }
      return { workouts: sample, error: null, isSample: true };
    }

    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(parsed)) return { workouts: [], error: INVALID_HISTORY, isSample: false };
    const workouts: WorkoutRecord[] = [];
    for (const [idx, item] of parsed.entries()) {
      const workout = decodeStoredWorkout(item, idx);
      if (!workout) return { workouts: [], error: INVALID_HISTORY, isSample: false };
      workouts.push(workout);
    }
    if (meta.initialized && meta.schemaVersion < CURRENT_SCHEMA_VERSION) {
      migrateStorageIfNeeded();
    }
    // A failed metadata update can leave the sample flag on real history.
    const isSample = meta.isSample && workouts.length > 0 && workouts.every((item) => item.id.startsWith('sample_'));
    return { workouts, error: null, isSample };
  } catch (err) {
    return { workouts: [], error: err instanceof SyntaxError ? INVALID_HISTORY : LOAD_ERROR, isSample: false };
  }
}

export function loadWorkouts(): WorkoutRecord[] {
  return readWorkoutHistory().workouts;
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

export function finishTutorialAndClearSample() {
  const history = readWorkoutHistory(false);
  if (history.error) return { ...history, clearedSample: false };
  if (history.isSample) {
    const save = saveWorkouts([], { isSample: false, tutorialCompleted: true });
    if (save.status === 'failed') return { ...history, error: save.message, clearedSample: false };
    return { workouts: [], clearedSample: true, error: null };
  }
  markTutorialCompleted();
  return { ...history, clearedSample: false };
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
    for (const part of EXERCISE_GROUPS) {
      const entry = obj[part.id];
      result[part.id] = Array.isArray(entry) ? sanitizePresetList(entry) : [...part.presets];
    }
    return result;
  } catch {
    return defaults;
  }
}

function writePreference(key: 'presets' | 'timerPrefs', value: ExercisePresetsMap | TimerPrefs): boolean {
  const storage = getStorage();
  if (!storage) return false;
  clearLastStorageError();
  try {
    storage.setItem(STORAGE_KEYS[key], JSON.stringify(value));
    return true;
  } catch (err) {
    reportStorageError(key, err);
    return false;
  }
}

export function savePresets(presetsMap: Partial<ExercisePresetsMap> | null | undefined): ExercisePresetsMap {
  const next = {} as ExercisePresetsMap;
  for (const part of EXERCISE_GROUPS) {
    const entry = presetsMap?.[part.id];
    next[part.id] = Array.isArray(entry) ? sanitizePresetList(entry) : [...part.presets];
  }
  writePreference('presets', next);
  return next;
}

export function addPresetExercise(
  presetsMap: ExercisePresetsMap | null | undefined,
  bodyPart: ExerciseGroup,
  name: string
): PresetMutationResult {
  if (!EXERCISE_GROUP_MAP[bodyPart]) {
    return { presets: presetsMap || loadPresets(), added: false, reason: 'invalid_part' };
  }
  const trimmed = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!trimmed) {
    return { presets: presetsMap || loadPresets(), added: false, reason: 'empty' };
  }
  const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
  const currentList = Array.isArray(base[bodyPart]) ? base[bodyPart] : [...EXERCISE_GROUP_MAP[bodyPart].presets];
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
  bodyPart: ExerciseGroup,
  name: string
): ExercisePresetsMap {
  if (!EXERCISE_GROUP_MAP[bodyPart]) {
    return presetsMap || loadPresets();
  }
  const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
  const currentList = Array.isArray(base[bodyPart]) ? base[bodyPart] : [...EXERCISE_GROUP_MAP[bodyPart].presets];
  const key = normalizePresetKey(name);
  const nextList = currentList.filter((item) => normalizePresetKey(item) !== key);
  return savePresets({
    ...base,
    [bodyPart]: nextList,
  });
}

export function resetBodyPartPresets(
  presetsMap: ExercisePresetsMap | null | undefined,
  bodyPart: ExerciseGroup
): ExercisePresetsMap {
  if (!EXERCISE_GROUP_MAP[bodyPart]) {
    return presetsMap || loadPresets();
  }
  const base = presetsMap && typeof presetsMap === 'object' ? presetsMap : loadPresets();
  return savePresets({
    ...base,
    [bodyPart]: [...EXERCISE_GROUP_MAP[bodyPart].presets],
  });
}

function generateId(): string {
  return `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createWorkoutCandidates(inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>): WorkoutRecord[] {
  const baseTime = Date.now();
  return (inputs || [])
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
    .filter((w) => w !== null);
}

export function addWorkoutsBatch(
  workouts: ReadonlyArray<WorkoutRecord>,
  inputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput>
): { workouts: WorkoutRecord[]; added: WorkoutRecord[]; save: WorkoutSaveResult } {
  const candidates = createWorkoutCandidates(inputs);
  if (!candidates.length || candidates.length !== inputs.length) {
    return { workouts: [...workouts], added: [], save: { status: 'failed', message: '入力内容を確認してください。' } };
  }

  const next = [...workouts, ...candidates];
  const save = saveWorkouts(next, { isSample: false });
  if (save.status === 'failed') return { workouts: [...workouts], added: [], save };
  return { workouts: next, added: candidates, save };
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
  writePreference('timerPrefs', normalized);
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

function sanitizeRealtimeDraftRow(rawRow: unknown): RealtimeSetRow {
  const row = rawRow && typeof rawRow === 'object' ? (rawRow as Record<string, unknown>) : null;
  const nextRow: RealtimeSetRow = {
    weight: row && row.weight !== undefined && row.weight !== null ? String(row.weight) : '',
    reps: row && row.reps !== undefined && row.reps !== null ? String(row.reps) : '',
    completed: Boolean(row && row.completed),
  };
  if (row && row.isAutoPrefilled === true) {
    nextRow.isAutoPrefilled = true;
  }
  return nextRow;
}

export function loadRealtimeDraft(): RealtimeDraft | null {
  const maxSets = REALTIME_CONFIG.maxSets;
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEYS.realtimeDraft);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.sets)) return null;
    const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
    const date = isValidLocalDateString(rawDate) ? rawDate : undefined;
    const bodyPart: ExerciseGroup = isBodyPartId(obj.bodyPart) ? obj.bodyPart : 'chest';
    const exerciseName = typeof obj.exerciseName === 'string' ? obj.exerciseName : '';
    const memo = typeof obj.memo === 'string' ? obj.memo : '';
    const sets: RealtimeSetRow[] = obj.sets.slice(0, maxSets).map(sanitizeRealtimeDraftRow);
    if (sets.length === 0) return null;
    return date ? { date, bodyPart, exerciseName, memo, sets } : { bodyPart, exerciseName, memo, sets };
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
    const rawDate = typeof draft.date === 'string' ? draft.date.trim() : '';
    const date = isValidLocalDateString(rawDate) ? rawDate : undefined;
    const payload: RealtimeDraft = {
      ...(date ? { date } : {}),
      bodyPart: isBodyPartId(draft.bodyPart) ? draft.bodyPart : 'chest',
      exerciseName: typeof draft.exerciseName === 'string' ? draft.exerciseName : '',
      memo: typeof draft.memo === 'string' ? draft.memo : '',
      sets: Array.isArray(draft.sets)
        ? draft.sets.slice(0, maxSets).map(sanitizeRealtimeDraftRow)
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

export function loadCardioDraft(): CardioDraft | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEYS.cardioDraft);
    if (!raw) return null;
    const draft = JSON.parse(raw) as (Partial<CardioDraft> & { activity?: unknown; customName?: unknown }) | null;
    if (!draft || (draft.date !== '' && !isValidLocalDateString(draft.date))) return null;
    const exerciseName =
      typeof draft.exerciseName === 'string' && draft.exerciseName.trim()
        ? draft.exerciseName.trim()
        : resolveLegacyCardioName(draft.activity, draft.customName);
    const original = sanitizeWorkout(draft.original);
    return {
      ...(original?.kind === 'cardio' && original.id === draft.editingId ? { original } : {}),
      date: draft.date,
      editingId: typeof draft.editingId === 'string' ? draft.editingId : null,
      exerciseName,
      minutes: typeof draft.minutes === 'string' ? draft.minutes : '',
      kilometers: typeof draft.kilometers === 'string' ? draft.kilometers : '',
      memo: typeof draft.memo === 'string' ? draft.memo : '',
    };
  } catch {
    return null;
  }
}

export function saveCardioDraft(draft: CardioDraft | null): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (draft) storage.setItem(STORAGE_KEYS.cardioDraft, JSON.stringify(draft));
    else storage.removeItem(STORAGE_KEYS.cardioDraft);
  } catch (err) {
    reportStorageError('cardioDraft', err);
  }
}

export function addWorkout(
  workouts: ReadonlyArray<WorkoutRecord>,
  input: WorkoutInput
) {
  const result = addWorkoutsBatch(workouts, [input]);
  return { ...result, added: result.added[0] ?? null };
}

export function updateWorkout(
  workouts: ReadonlyArray<WorkoutRecord>,
  id: string,
  input: Partial<WorkoutInput> | CardioWorkoutInput,
  additionalInputs: ReadonlyArray<WorkoutInput | CardioWorkoutInput> = []
): { workouts: WorkoutRecord[]; updated: WorkoutRecord | null; save: WorkoutSaveResult } {
  const invalid: WorkoutSaveResult = { status: 'failed', message: '記録を更新できませんでした。編集対象と入力内容を確認してください。' };
  const next = [...workouts];
  const index = next.findIndex((item) => item.id === id);
  if (index < 0) return { workouts: next, updated: null, save: invalid };

  const original = next[index];
  const editingCardio = 'kind' in input && input.kind === 'cardio';
  if ((original.kind === 'cardio') !== editingCardio || (editingCardio && additionalInputs.length > 0)) {
    return { workouts: next, updated: null, save: invalid };
  }
  const splitAnchor =
    additionalInputs.length > 0
      ? {
          createdAt: original.order?.createdAt ?? original.createdAt,
          originId: original.order?.originId ?? original.id,
          path: original.order?.path ?? [],
        }
      : null;
  const firstOrder = splitAnchor
    ? { createdAt: splitAnchor.createdAt, originId: splitAnchor.originId, path: [...splitAnchor.path, 0] }
    : original.order;
  const updated = sanitizeWorkout(
    editingCardio
      ? { ...input, id, createdAt: original.createdAt, ...(original.order ? { order: original.order } : {}) }
      : { ...original, ...input, id, createdAt: original.createdAt, ...(firstOrder ? { order: firstOrder } : {}) }
  );
  const additionalWithOrder = splitAnchor
    ? additionalInputs.map((entry, idx) => ({
        ...entry,
        order: {
          createdAt: splitAnchor.createdAt,
          originId: splitAnchor.originId,
          path: [...splitAnchor.path, idx + 1],
        },
      }))
    : additionalInputs;
  const additional = createWorkoutCandidates(additionalWithOrder);
  // An edit must preserve every split record or leave the original intact.
  if (!updated || additional.length !== additionalInputs.length || additional.some((record) => record.kind === 'cardio')) {
    return { workouts: next, updated: null, save: invalid };
  }

  next[index] = updated;
  next.push(...additional);
  const save = saveWorkouts(next, { isSample: false });
  if (save.status === 'failed') return { workouts: [...workouts], updated: null, save };
  return { workouts: next, updated, save };
}

export function deleteWorkout(workouts: ReadonlyArray<WorkoutRecord>, id: string) {
  const next = workouts.filter((item) => item.id !== id);
  const save = saveWorkouts(next, { isSample: false });
  return { workouts: save.status === 'failed' ? [...workouts] : next, save };
}

export function clearWorkouts(): WorkoutSaveResult {
  return saveWorkouts([], { isSample: false });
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
  for (const part of EXERCISE_GROUPS) {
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
  workouts: ReadonlyArray<WorkoutRecord>,
  options?: { presets?: Partial<ExercisePresetsMap>; timerPrefs?: TimerPrefs }
): string {
  const payload: {
    app: string;
    version: number;
    schemaVersion: number;
    exportedAt: string;
    workouts: ReadonlyArray<WorkoutRecord>;
    presets?: Partial<ExercisePresetsMap>;
    timerPrefs?: TimerPrefs;
  } = {
    app: 'マチョめも',
    version: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    workouts: (workouts || []).map(encodeWorkout),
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

type ValidateImportResult = { ok: true; workout: WorkoutRecord } | { ok: false; reason: string };

function validateImportWorkoutItem(item: unknown, fallbackIndex?: number): ValidateImportResult {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { ok: false, reason: 'データ形式がオブジェクトではありません' };
  }
  const obj = item as Record<string, unknown>;

  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
  if (!isValidLocalDateString(rawDate)) {
    return { ok: false, reason: '日付が不正または未指定' };
  }

  if (obj.kind === 'cardio') {
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `${generateId()}_${fallbackIndex || 0}`;
    const workout = sanitizeWorkout({ ...obj, id });
    return workout ? { ok: true, workout } : { ok: false, reason: '有酸素の種目・時間・距離のいずれかが不正です' };
  }
  if (obj.kind !== undefined && obj.kind !== 'strength') {
    return { ok: false, reason: '記録種別が不正です' };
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

  const parsedOrder = parseWorkoutSortOrder(obj.order);
  if (!parsedOrder.valid) {
    return { ok: false, reason: '並び順情報が不正です' };
  }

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
      ...(parsedOrder.order ? { order: parsedOrder.order } : {}),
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

  const validItems: WorkoutRecord[] = [];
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
    const merged = { ...loadPresets(), ...cleanPresets };
    if (writePreference('presets', merged)) savedPresets = merged;
  }

  const cleanTimer = sanitizeImportedTimerPrefs(settings.timerPrefs);
  if (cleanTimer && writePreference('timerPrefs', cleanTimer)) savedTimerPrefs = cleanTimer;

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
    ? existingWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter((w) => w !== null)
    : [];
  const incomingList = Array.isArray(importedWorkouts)
    ? importedWorkouts.map((item, idx) => sanitizeWorkout(item, idx)).filter((w) => w !== null)
    : [];

  let duplicateCount = 0;

  const next = resolvedMode === 'replace' ? [] : [...existingList];
  const seenIds = new Set(next.map((item) => item.id));
  const initialCount = next.length;
  for (const item of incomingList) {
    if (seenIds.has(item.id)) {
      duplicateCount += 1;
      continue;
    }
    seenIds.add(item.id);
    next.push(item);
  }

  const save = saveWorkouts(next, { isSample: false, tutorialCompleted: true });
  const workouts = save.status === 'failed' ? existingList : next;
  return {
    save,
    workouts,
    mode: resolvedMode,
    addedCount: save.status === 'failed' ? 0 : next.length - initialCount,
    duplicateCount,
    totalCount: workouts.length,
  };
}

export function importWorkoutsJson(jsonText: string): WorkoutRecord[] {
  const parsed = parseWorkoutsJson(jsonText);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  const result = applyImportedWorkouts([], parsed.workouts, 'replace');
  if (result.save.status === 'failed') throw new Error(result.save.message);
  return result.workouts;
}
