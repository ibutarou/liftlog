import { normalizeExerciseName, normalizeForSearch } from '@/lib/calculations';
import { BODY_PARTS, EXERCISE_GROUPS, EXERCISE_GROUP_MAP } from '@/lib/constants';
import type { ExerciseGroup, ExercisePresetsMap, WorkoutRecord } from '@/types/workout';

export interface ExerciseOption {
  name: string;
  normalized: string;
  searchKey: string;
  group: 'current' | 'other';
  bodyPart: ExerciseGroup;
  isPreset: boolean;
}

export type ExerciseSubmissionResolution =
  | { status: 'empty' }
  | { status: 'commit'; name: string; bodyPart: ExerciseGroup; matchedExisting: boolean }
  | { status: 'ambiguous'; matches: ExerciseOption[] };

export function buildExerciseOptions({
  selectedBodyPart,
  exercisePresets,
  workouts,
  restrictKind,
}: {
  selectedBodyPart: ExerciseGroup;
  exercisePresets: ExercisePresetsMap;
  workouts: ReadonlyArray<WorkoutRecord>;
  restrictKind?: 'strength' | 'cardio';
}): ExerciseOption[] {
  const seen = new Set<string>();
  const options: ExerciseOption[] = [];

  const appendPartOptions = (partId: ExerciseGroup, group: 'current' | 'other') => {
    const partObj = EXERCISE_GROUP_MAP[partId];
    const presetList = Array.isArray(exercisePresets[partId])
      ? exercisePresets[partId]
      : partObj
      ? partObj.presets
      : [];

    for (const presetName of presetList) {
      const trimmed = presetName.trim();
      const norm = normalizeExerciseName(trimmed);
      const dedupKey = `${partId}:${norm}`;
      if (!norm || seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      options.push({
        name: trimmed,
        normalized: norm,
        searchKey: normalizeForSearch(trimmed),
        group,
        bodyPart: partId,
        isPreset: true,
      });
    }

    for (const w of workouts) {
      if ((w.kind === 'cardio' ? 'cardio' : w.bodyPart) !== partId || !w.exerciseName) continue;
      const trimmed = w.exerciseName.trim();
      const norm = normalizeExerciseName(trimmed);
      const dedupKey = `${partId}:${norm}`;
      if (!norm || seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      options.push({
        name: trimmed,
        normalized: norm,
        searchKey: normalizeForSearch(trimmed),
        group,
        bodyPart: partId,
        isPreset: false,
      });
    }
  };

  appendPartOptions(selectedBodyPart, 'current');
  if (restrictKind === 'cardio') return options;
  const otherGroups = restrictKind === 'strength' ? BODY_PARTS : EXERCISE_GROUPS;
  for (const part of otherGroups) {
    if (part.id !== selectedBodyPart) {
      appendPartOptions(part.id, 'other');
    }
  }

  return options;
}

export function resolveTypedExerciseSubmission(
  rawValue: string,
  selectedBodyPart: ExerciseGroup,
  options: ReadonlyArray<ExerciseOption>
): ExerciseSubmissionResolution {
  const trimmed = rawValue.trim();
  if (!trimmed) return { status: 'empty' };
  const searchKey = normalizeForSearch(trimmed);
  if (!searchKey) {
    return { status: 'commit', name: trimmed, bodyPart: selectedBodyPart, matchedExisting: false };
  }

  const exactMatches = options.filter((opt) => opt.searchKey === searchKey);
  if (exactMatches.length === 1) {
    return {
      status: 'commit',
      name: exactMatches[0].name,
      bodyPart: exactMatches[0].bodyPart,
      matchedExisting: true,
    };
  }
  if (exactMatches.length > 1) {
    return {
      status: 'ambiguous',
      matches: exactMatches,
    };
  }
  return {
    status: 'commit',
    name: trimmed,
    bodyPart: selectedBodyPart,
    matchedExisting: false,
  };
}

export function matchesHistorySearchQuery(
  record: Pick<WorkoutRecord, 'exerciseName' | 'memo'>,
  rawQuery: string
): boolean {
  const query = normalizeForSearch(rawQuery);
  if (!query) return true;
  const haystack = normalizeForSearch(`${record.exerciseName} ${record.memo || ''}`);
  return haystack.includes(query);
}
