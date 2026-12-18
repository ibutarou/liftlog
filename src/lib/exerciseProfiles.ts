import type { BodyPartId } from '@/types/workout';

export const INDIRECT_SET_FACTOR = 0.5;

type MovementPattern =
  | 'horizontalPush' | 'verticalPush'
  | 'horizontalPull' | 'verticalPull'
  | 'hipHinge' | 'kneeDominant' | 'isolation' | 'core';

export interface ExerciseProfile {
  name: string;
  primaryPart: BodyPartId;
  movementPattern: MovementPattern;
  secondaryParts: readonly BodyPartId[];
  aliases: readonly string[];
}

function profile(
  name: string,
  primaryPart: BodyPartId,
  movementPattern: MovementPattern,
  secondaryParts: readonly BodyPartId[],
  aliases: readonly string[]
): ExerciseProfile {
  return { name, primaryPart, movementPattern, secondaryParts, aliases };
}

// Estimates at the granularity of the six recorded body parts. Stabilizers are omitted.
export const EXERCISE_PROFILES: readonly ExerciseProfile[] = [
  profile('ベンチプレス', 'chest', 'horizontalPush', ['shoulders', 'arms'], ['バーベルベンチプレス', 'Bench Press', 'Barbell Bench Press']),
  profile('インクラインダンベルプレス', 'chest', 'horizontalPush', ['shoulders', 'arms'], ['インクラインダンベルベンチプレス', 'Incline Dumbbell Press']),
  profile('ダンベルフライ', 'chest', 'isolation', [], ['Dumbbell Fly']),
  profile('ディップス', 'chest', 'verticalPush', ['arms', 'shoulders'], ['Dips']),

  profile('懸垂（チンニング）', 'back', 'verticalPull', ['arms'], ['懸垂', 'チンニング', 'Pull-up', 'Pull Up', 'Chin-up', 'Chin Up']),
  profile('ラットプルダウン', 'back', 'verticalPull', ['arms'], ['ラットプル', 'Lat Pulldown']),
  profile('ベントオーバーロウ', 'back', 'horizontalPull', ['arms', 'shoulders'], ['ベントオーバーロー', 'Bent Over Row']),
  profile('シーテッドロウ', 'back', 'horizontalPull', ['arms', 'shoulders'], ['シーテッドロー', 'Seated Row']),
  profile('デッドリフト', 'back', 'hipHinge', ['legs'], ['Deadlift']),

  profile('スクワット', 'legs', 'kneeDominant', [], ['バーベルスクワット', 'Squat']),
  profile('レッグプレス', 'legs', 'kneeDominant', [], ['Leg Press']),
  profile('ルーマニアンデッドリフト', 'legs', 'hipHinge', ['back'], ['RDL', 'Romanian Deadlift']),
  profile('ブルガリアンスクワット', 'legs', 'kneeDominant', [], ['Bulgarian Split Squat']),
  profile('レッグエクステンション', 'legs', 'isolation', [], ['Leg Extension']),

  profile('ショルダープレス', 'shoulders', 'verticalPush', ['arms'], ['ダンベルショルダープレス', 'Shoulder Press']),
  profile('サイドレイズ', 'shoulders', 'isolation', [], ['ラテラルレイズ', 'Lateral Raise']),
  profile('リアデルトフライ', 'shoulders', 'isolation', ['back'], ['リアレイズ', 'Rear Delt Fly']),
  profile('フロントレイズ', 'shoulders', 'isolation', [], ['Front Raise']),

  profile('バーベルカール', 'arms', 'isolation', [], ['Barbell Curl']),
  profile('ダンベルカール', 'arms', 'isolation', [], ['Dumbbell Curl']),
  profile('トライセプスプレスダウン', 'arms', 'isolation', [], ['プレスダウン', 'Triceps Pushdown']),
  profile('フレンチプレス', 'arms', 'isolation', [], ['French Press']),

  profile('アブローラー', 'core', 'core', [], ['腹筋ローラー', 'Ab Wheel Rollout']),
  profile('ハンギングレッグレイズ', 'core', 'core', [], ['Hanging Leg Raise']),
  profile('ケーブルクランチ', 'core', 'core', [], ['Cable Crunch']),
  profile('プランク', 'core', 'core', [], ['Plank']),
];
