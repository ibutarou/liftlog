import { CURRENT_SCHEMA_VERSION, STORAGE_KEYS } from '@/lib/constants';
import { withHistoryLock } from '@/lib/history';
import { encodeWorkout, parseWorkoutsJson, sanitizeWorkout, validMetadata } from '@/lib/storage';
import type { ParseWorkoutsResult } from '@/types/workout';

type Backup = Extract<ParseWorkoutsResult, { ok: true }>;
type Snapshot = { workouts: string | null; meta: string | null };
export type Recovery = { issue: 'history' | 'metadata'; raw: Snapshot };

function readRaw(): Snapshot {
  return {
    workouts: localStorage.getItem(STORAGE_KEYS.workouts),
    meta: localStorage.getItem(STORAGE_KEYS.meta),
  };
}

// Reading a damaged store must never trigger migrations or seed the tutorial.
export function inspectRecovery(): Recovery | null {
  let raw: Snapshot;
  try {
    raw = readRaw();
  } catch {
    return null;
  }
  try {
    const list = JSON.parse(raw.workouts ?? '[]');
    if (!Array.isArray(list) || list.some(item => !sanitizeWorkout(item))) return { issue: 'history', raw };
  } catch {
    return { issue: 'history', raw };
  }
  try {
    if (raw.meta !== null && !validMetadata(JSON.parse(raw.meta))) return { issue: 'metadata', raw };
  } catch {
    return { issue: 'metadata', raw };
  }
  return null;
}

export function parseRecoveryFile(text: string): Backup {
  const parsed = parseWorkoutsJson(text);
  if (!parsed.ok) throw new Error(parsed.error);
  if (parsed.skippedCount || new Set(parsed.workouts.map(w => w.id)).size !== parsed.totalCount) {
    throw new Error('不正な記録またはIDの重複があります。別のバックアップを選んでください。');
  }
  return parsed;
}

export async function recoverHistory(source: Recovery, backup?: Backup) {
  return withHistoryLock(() => {
    const { raw, issue } = source;
    const before = JSON.stringify(raw);
    const current = inspectRecovery();
    if (current?.issue !== issue || JSON.stringify(current.raw) !== before) {
      throw new Error('保存内容が変わったか、読み込めません。再読み込みしてください。');
    }
    if ((issue === 'history') !== Boolean(backup)) throw new Error('復旧方法を確認してください。');
    let replacement = raw.workouts;
    if (backup) {
      if (backup.skippedCount || backup.workouts.length !== backup.totalCount) {
        throw new Error('一部の記録を復元できません。');
      }
      const verified = parseRecoveryFile(JSON.stringify(backup.workouts));
      replacement = JSON.stringify(verified.workouts.map(encodeWorkout));
    }

    // Separate from the shared history, so a failed write cannot destroy the source.
    const key = 'liftlog_recovery_' + Date.now();
    try {
      sessionStorage.setItem(key, before);
      if (sessionStorage.getItem(key) !== before) throw new Error();
    } catch {
      throw new Error('原本を退避できないため中止しました。原本をダウンロードし、空き容量を確認してください。');
    }
    if (JSON.stringify(readRaw()) !== before) throw new Error('履歴が変更されました。再読み込みしてください。');
    if (replacement !== raw.workouts && replacement !== null) {
      try {
        localStorage.setItem(STORAGE_KEYS.workouts, replacement);
      } catch {
        throw new Error('履歴を書き込めませんでした。ブラウザの空き容量を確認してください。');
      }
    }
    const meta = JSON.stringify({
      initialized: true, tutorialCompleted: true, isSample: false, schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    try {
      localStorage.setItem(STORAGE_KEYS.meta, meta);
    } catch {
      throw new Error('履歴本体は保持されています。管理情報を更新できませんでした。再読み込みしてください。');
    }
    const saved = readRaw();
    if (saved.workouts !== replacement || saved.meta !== meta) {
      throw new Error('復旧結果を確認できません。再読み込みしてください。');
    }
  });
}
