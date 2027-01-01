'use client';

import { useRef, useState } from 'react';
import { inspectRecovery, parseRecoveryFile, recoverHistory } from '@/lib/historyRecovery';
import { ConfirmModal } from './ConfirmModal';
import { ImportJsonModal } from './ImportJsonModal';

interface Props {
  error: string;
  onRetry: () => Promise<unknown>;
}

export function HistoryRecovery({ error, onRetry }: Props) {
  const [source, setSource] = useState(inspectRecovery);
  const [pending, setPending] = useState<{ fileName: string; parsed: ReturnType<typeof parseRecoveryFile> } | null>(null);
  const [repair, setRepair] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function selectFile(file: File) {
    setBusy(true);
    setMessage('');
    try {
      setPending({ fileName: file.name, parsed: parseRecoveryFile(await file.text()) });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'ファイルを開けません。');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!source || busy) return;
    setBusy(true);
    setRepair(false);
    setPending(null);
    try {
      await recoverHistory(source, pending?.parsed);
      setDone(true);
      setMessage('復旧した履歴を確認しました。退避した原本はこのタブを閉じるまで保持されます。');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '復旧に失敗しました。');
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(source?.raw)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'machomemo-original-' + Date.now() + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <main className="history-recovery" inert={repair || !!pending} aria-busy={busy}>
        <h1 className="card-title">{done ? '履歴を復旧しました' : '履歴を読み込めません'}</h1>
        {!done && (
          <>
            <p>保存中の記録数を確認できません。記録の上書きと通常のバックアップを停止しています。</p>
            <p>{source?.issue === 'metadata'
              ? '履歴本体は読み取れます。管理情報だけを修復できます。'
              : source ? '正常なバックアップ（JSON）を選んでください。復元前にファイル名と件数を確認できます。' : error}</p>
          </>
        )}
        {message && <p role="alert">{message}</p>}
        {source && !done && (source.issue === 'metadata' ? (
          <button className="btn-primary-sm" disabled={busy} onClick={() => setRepair(true)}>管理情報を修復</button>
        ) : (
          <>
            <input type="file" hidden ref={fileInput} accept=".json,application/json" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void selectFile(file);
            }} />
            <button className="btn-primary-sm" disabled={busy} onClick={() => fileInput.current?.click()}>
              バックアップを選ぶ
            </button>
          </>
        ))}
        {source && <button className="btn-secondary-sm" onClick={download}>復旧前の原本をダウンロード</button>}
        <button className={done ? 'btn-primary-sm' : 'btn-ghost-sm'} disabled={busy} onClick={async () => {
          setBusy(true);
          if (!(await onRetry())) {
            setDone(false);
            setSource(inspectRecovery());
            setMessage('まだ読み込めません。ブラウザの保存設定と空き容量を確認してください。');
          }
          setBusy(false);
        }}>{done ? 'アプリに戻る' : '再読み込み'}</button>
      </main>
      <ImportJsonModal recovery pendingImport={pending} currentWorkoutCount={0}
        onClose={() => setPending(null)} onConfirmImport={confirm} />
      <ConfirmModal isOpen={repair} title="管理情報を修復しますか？"
        message="原本をこのタブに退避し、管理情報を作り直します。履歴本体は変更しません。"
        confirmLabel="修復する" cancelLabel="キャンセル" isDanger onCancel={() => setRepair(false)} onConfirm={confirm} />
    </>
  );
}
