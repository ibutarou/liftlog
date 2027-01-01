import type { BodyPartConfig, BodyPartId, PeriodOption, TabId } from '@/types/workout';

export const BODY_PARTS: readonly BodyPartConfig[] = [
  {
    id: 'chest',
    label: '胸',
    color: '#2563eb',
    presets: ['ベンチプレス', 'インクラインダンベルプレス', 'ダンベルフライ', 'ディップス'],
  },
  {
    id: 'back',
    label: '背中',
    color: '#0284c7',
    presets: ['懸垂（チンニング）', 'ラットプルダウン', 'ベントオーバーロウ', 'シーテッドロウ', 'デッドリフト'],
  },
  {
    id: 'legs',
    label: '脚',
    color: '#059669',
    presets: ['スクワット', 'レッグプレス', 'ルーマニアンデッドリフト', 'ブルガリアンスクワット', 'レッグエクステンション'],
  },
  {
    id: 'shoulders',
    label: '肩',
    color: '#d97706',
    presets: ['ショルダープレス', 'サイドレイズ', 'リアデルトフライ', 'フロントレイズ'],
  },
  {
    id: 'arms',
    label: '腕',
    color: '#db2777',
    presets: ['バーベルカール', 'ダンベルカール', 'トライセプスプレスダウン', 'フレンチプレス'],
  },
  {
    id: 'core',
    label: '体幹/腹筋',
    color: '#dc2626',
    presets: ['アブローラー', 'ハンギングレッグレイズ', 'ケーブルクランチ', 'プランク'],
  },
] as const;

export const BODY_PART_MAP: Record<BodyPartId, BodyPartConfig> = BODY_PARTS.reduce(
  (acc, part) => {
    acc[part.id] = part;
    return acc;
  },
  {} as Record<BodyPartId, BodyPartConfig>
);

export const CARDIO_LEGACY_LABELS: Record<'walk' | 'run' | 'bike', string> = {
  walk: 'ウォーキング',
  run: 'ランニング',
  bike: 'バイク',
};

const CARDIO_GROUP = {
  id: 'cardio',
  label: '有酸素',
  color: 'var(--text-muted)',
  presets: ['ウォーキング', 'ランニング', 'バイク'],
} as const;

export const EXERCISE_GROUPS = [...BODY_PARTS, CARDIO_GROUP];
export const EXERCISE_GROUP_MAP = { ...BODY_PART_MAP, cardio: CARDIO_GROUP };

export const PERIOD_OPTIONS: readonly PeriodOption[] = [
  { value: 7, label: '直近7日', shortLabel: '7日' },
  { value: 14, label: '直近14日', shortLabel: '14日' },
  { value: 30, label: '直近30日', shortLabel: '30日' },
  { value: 'all', label: '全期間', shortLabel: '全期間' },
] as const;

export const STORAGE_KEYS = {
  workouts: 'liftlog_workouts_v1',
  meta: 'liftlog_meta_v1',
  theme: 'liftlog_theme_v1',
  presets: 'liftlog_presets_v1',
  timerPrefs: 'liftlog_timer_prefs_v1',
  realtimeDraft: 'liftlog_realtime_draft_v1',
  cardioDraft: 'liftlog_cardio_draft_v1',
  platePrefs: 'liftlog_plate_prefs_v1',
} as const;

export const PLATE_CONFIG = {
  defaultBarWeightKg: 20,
  barWeightPresets: [
    { weightKg: 20, label: '20kg', desc: '標準バー' },
    { weightKg: 15, label: '15kg', desc: '軽量バー' },
    { weightKg: 10, label: '10kg', desc: 'EZバー等' },
    { weightKg: 0, label: '0kg', desc: 'マシン等' },
  ] as const,
  allPlateWeightsKg: [25, 20, 15, 10, 5, 2.5, 1.25] as const,
  defaultEnabledPlatesKg: [20, 15, 10, 5, 2.5, 1.25] as const,
} as const;

export const TAB_ORDER: readonly TabId[] = ['record', 'growth', 'balance', 'history'] as const;

export const TIMER_CONFIG = {
  defaultDurationSec: 90,
  minDurationSec: 15,
  maxDurationSec: 3600,
  stepDeltaSec: 15,
  tickIntervalMs: 200,
  flashDurationMs: 950,
  autoHideDelayMs: 2200,
  warningThresholdSec: 10,
  vibratePattern: [220, 100, 220, 100, 320] as const,
} as const;

export const REALTIME_CONFIG = {
  defaultSetCount: 3,
  maxSets: 30,
  weightStepKg: 2.5,
  repsStep: 1,
} as const;

export const SWIPE_CONFIG = {
  lockStartDistancePx: 7,
  lockHorizontalRatio: 1.15,
  minDistancePx: 42,
  flickDistancePx: 28,
  flickVelocityPxPerMs: 0.28,
  horizontalRatio: 1.2,
  maxDurationMs: 1200,
  transitionFallbackMs: 230,
  stageGapPx: 16,
} as const;

export const UI_TIMING = {
  toastDurationMs: 3800,
  resizeDebounceMs: 120,
} as const;

export const CURRENT_SCHEMA_VERSION = 3;
