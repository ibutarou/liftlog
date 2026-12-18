export type BodyPartId = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core';

export type TabId = 'record' | 'growth' | 'balance' | 'history';

export type ThemeMode = 'light' | 'dark';

export type PeriodValue = 7 | 14 | 30 | 'all';

export type GrowthMetric = 'oneRM' | 'volume';

export type BalanceChartType = 'radar' | 'bar';

export type BalanceMetric = 'weeklyAdjusted' | 'sets' | 'volume';

export type ImportMode = 'merge' | 'replace';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';

export type ToastVariant = 'default' | 'pr' | 'error';

export type BalanceAdviceLevel = 'info' | 'warning' | 'success';

export interface BodyPartConfig {
  id: BodyPartId;
  label: string;
  color: string;
  presets: readonly string[];
}

export interface PeriodOption {
  value: PeriodValue;
  label: string;
}

export interface Workout {
  id: string;
  date: string;
  bodyPart: BodyPartId;
  exerciseName: string;
  weight: number;
  reps: number;
  sets: number;
  memo: string;
  createdAt: number;
}

export interface WorkoutInput {
  id?: string;
  date: string;
  bodyPart: BodyPartId;
  exerciseName: string;
  weight: number;
  reps: number;
  sets: number;
  memo?: string;
  createdAt?: number;
}

export interface RealtimeSetRow {
  weight: string;
  reps: string;
  completed: boolean;
  isAutoPrefilled?: boolean;
}

export interface RealtimeFieldError {
  setIndex: number;
  field: 'weight' | 'reps' | 'completed';
}

export interface RealtimeDraft {
  date?: string;
  bodyPart: BodyPartId;
  exerciseName: string;
  memo: string;
  sets: RealtimeSetRow[];
}

export type ExercisePresetsMap = Record<BodyPartId, string[]>;

export interface StorageMeta {
  initialized: boolean;
  isSample: boolean;
  tutorialCompleted: boolean;
  schemaVersion: number;
}

export interface StorageErrorInfo {
  context: string;
  name: string;
  message: string;
  timestamp: number;
}

export type WorkoutSaveResult =
  | { status: 'saved' }
  | { status: 'partial'; message: string }
  | { status: 'failed'; message: string };

export interface MigrationResult {
  migrated: boolean;
  fromVersion: number;
  toVersion: number;
}

export interface TimerPrefs {
  durationSec: number;
  muted: boolean;
  autoStart: boolean;
}

export interface TimerState extends TimerPrefs {
  remainingMs: number;
  endTimestamp: number | null;
  status: TimerStatus;
  visible: boolean;
  expandedMobile: boolean;
  compact: boolean;
}

export interface PreviousSessionSet {
  weight: number;
  reps: number;
}

export interface PreviousSessionResult {
  date: string;
  bodyPart: BodyPartId;
  sets: PreviousSessionSet[];
}

export interface SessionSetDetail {
  id: string;
  weight: number;
  reps: number;
  sets: number;
  oneRM: number;
  volume: number;
}

export interface SessionHistoryEntry extends Workout {
  oneRM: number;
  volume: number;
  recordIds: string[];
  setDetails: SessionSetDetail[];
  isMultiWeight: boolean;
  isFirstRecord: boolean;
  isOneRMPR: boolean;
  isVolumePR: boolean;
  oneRMDelta: number;
  volumeDelta: number;
}

export interface ExerciseHistoryResult {
  entries: SessionHistoryEntry[];
  bestOneRM: number;
  bestOneRMDate: string | null;
  bestVolume: number;
  bestVolumeDate: string | null;
  latestEntry: SessionHistoryEntry | null;
  totalSessions: number;
}

export interface ExercisePeriodHistoryResult extends ExerciseHistoryResult {
  period: PeriodValue;
  allTimeBestOneRM: number;
  allTimeBestOneRMDate: string | null;
  allTimeBestVolume: number;
  allTimeBestVolumeDate: string | null;
  allTimeTotalSessions: number;
}

export interface WorkoutWithMetrics extends Workout {
  oneRM: number;
  volume: number;
}

export interface UniqueExerciseSummary {
  name: string;
  bodyPart: BodyPartId;
  count: number;
  lastDate: string;
  bestOneRM: number;
}

export interface PRCheckResult {
  hasHistory: boolean;
  isOneRMPR: boolean;
  isVolumePR: boolean;
  oneRM: number;
  volume: number;
  prevBestOneRM: number;
  prevBestVolume: number;
  oneRMDelta: number;
  volumeDelta: number;
}

export interface BodyPartStatItem {
  id: BodyPartId;
  label: string;
  color: string;
  sets: number;
  volume: number;
  sessions: number;
  setsShare: number;
  volumeShare: number;
  indirectSets: number;
  adjustedSets: number;
  weeklyDirectSets: number;
  weeklyIndirectSets: number;
  weeklyAdjustedSets: number;
  trainingDays: number;
  involvedDays: number;
  lastDirectDate: string | null;
  lastInvolvedDate: string | null;
  daysSinceDirect: number | null;
  daysSinceInvolved: number | null;
}

export interface BodyPartStatsResult {
  period: PeriodValue | undefined;
  totalWorkouts: number;
  totalSets: number;
  totalVolume: number;
  historyDays: number;
  averagingDays: number;
  trainingDays: number;
  bodyweightSets: number;
  unclassifiedExercises: number;
  pushSets: number;
  pullSets: number;
  parts: BodyPartStatItem[];
}

export interface BalanceAdviceItem {
  category?: 'overdue' | 'missing' | 'indirect' | 'lower' | 'movement';
  parts?: BodyPartId[];
  level: BalanceAdviceLevel;
  title: string;
  message: string;
}

export interface CalendarBodyPartBadge {
  id: BodyPartId;
  label: string;
  color: string;
}

export interface CalendarDayCell {
  dateStr: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  count: number;
  totalSets: number;
  totalVolume: number;
  bodyParts: CalendarBodyPartBadge[];
}

export interface CalendarMonthData {
  year: number;
  monthIndex: number;
  monthLabel: string;
  trainedDaysCount: number;
  monthTotalWorkouts: number;
  monthTotalSets: number;
  cells: CalendarDayCell[];
}

export interface SwipeDragState {
  direction: -1 | 0 | 1;
  neighborTab: TabId | null;
  currentOffsetPx: number;
  neighborOffsetPx: number | null;
  stride: number;
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TutorialPopoverPosition {
  top: number;
  left: number;
  spotlight: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
}

export interface WeightSliderBounds {
  min: number;
  max: number;
  step: number;
  value: number;
}

export interface GrowthChartLayout {
  isCompact: boolean;
  W: number;
  H: number;
  margin: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  maxLabels: number;
}

export interface YAxisScale {
  min: number;
  max: number;
  ticks: number[];
}

export type ValidationResult =
  | {
      valid: true;
      value: {
        date: string;
        exerciseName: string;
        weight: number;
        reps: number;
        sets: number;
      };
    }
  | {
      valid: false;
      field: 'date' | 'exerciseName' | 'weight' | 'reps' | 'sets';
      error: string;
    };

export type RealtimeSetValidationResult =
  | { valid: true; weight: number; reps: number }
  | { valid: false; field: 'weight' | 'reps'; error: string };

export type BuildWorkoutsFromRealtimeResult =
  | {
      valid: true;
      records: Array<{
        date: string;
        bodyPart: BodyPartId;
        exerciseName: string;
        weight: number;
        reps: number;
        sets: number;
        memo: string;
      }>;
      totalSets: number;
      totalVolume: number;
      bestOneRM: number;
    }
  | {
      valid: false;
      error: string;
      field?: 'date' | 'exerciseName' | 'weight' | 'reps' | 'completed';
      setIndex?: number;
    };

export type ParseWorkoutsResult =
  | {
      ok: true;
      workouts: Workout[];
      totalCount: number;
      validCount: number;
      skippedCount: number;
      skippedReasons: string[];
      importedPresets: Partial<ExercisePresetsMap> | null;
      importedTimerPrefs: TimerPrefs | null;
      hasSettings: boolean;
    }
  | {
      ok: false;
      error: string;
      totalCount: number;
      validCount: number;
      skippedCount: number;
      skippedReasons: string[];
    };

export interface ApplyImportedWorkoutsResult {
  save: WorkoutSaveResult;
  workouts: Workout[];
  mode: ImportMode;
  addedCount: number;
  duplicateCount: number;
  totalCount: number;
}

export interface ApplyImportedSettingsResult {
  presets: ExercisePresetsMap | null;
  timerPrefs: TimerPrefs | null;
}

export interface PresetMutationResult {
  presets: ExercisePresetsMap;
  added: boolean;
  reason?: 'invalid_part' | 'empty' | 'duplicate';
}

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ConfirmModalOptions {
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDanger?: boolean;
}

export interface ImportStatusBannerState {
  level: 'success' | 'warning' | 'error';
  title: string;
  details: string;
}

export type PlateCalculationStatus =
  | 'zero_or_negative'
  | 'below_bar'
  | 'bar_only'
  | 'no_plates_enabled'
  | 'exact'
  | 'approximate';

export interface PlateItem {
  weightKg: number;
  count: number;
}

export interface PlateCalculationResult {
  status: PlateCalculationStatus;
  targetWeightKg: number;
  barWeightKg: number;
  targetPerSideKg: number;
  perSidePlateKg: number;
  achievedTotalKg: number;
  differenceKg: number;
  shortfallKg: number;
  excessKg: number;
  isExact: boolean;
  plates: PlateItem[];
}

export interface PlateCalculatorPrefs {
  barWeightKg: number;
  enabledPlatesKg: number[];
}

