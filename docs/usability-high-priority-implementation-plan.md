# 実装計画：種目検索・セット順保持・成長画面の件数明示（#5・#7・#8）

[UI/UX・操作性の改善調査](./ui-ux-usability-plan.md)で確定した方針のうち、優先度「高」の **#5（種目検索・確定）・#7（セット編集後の順序保持）** と、#7の編集操作と直接連動する **#8（成長画面の件数明示）** を実装するための詳細計画。

> 実装完了（ブランチ `feat/usability-search-order-growth`）。`npx tsc --noEmit`・`npm test`（137件合格）・`npm run build` を通過済み。実機・ヘッドレスブラウザでの視覚／IME検証は未実施。

---

## 1. 対象範囲と前提

### 対象
- **#7 訂正したセットの位置を保つ**：同日・同種目の記録を編集・分割しても、実施したセット順を次回入力・成長内訳・JSONバックアップ復元まで維持する。
- **#8 成長画面で数えているものを明示する**：種目選択欄・KPI・グラフ・推移履歴で「実施日数」と「保存記録件数」を明確に区別し、記録の分割で実施回数が増えて見えないようにする。
- **#5 種目検索・確定の一貫性と履歴検索の表記揺れ対応**：ひらがな・カタカナ・全半角をそろえた判定で、候補タップ・「開始」・Enterの結果を統一し、履歴検索も表記揺れに対応する。

### 対象外
- #6（履歴からの部位引き継ぎ）、#9（自己ベスト詳細表示）、#10（部位バランス連動）、#11（初回チュートリアル）、#12（アクセシビリティ）は別計画・別PRで扱う。
- 過去に保存済みの記録の自動統合（表記揺れのマージ）や、過去に順序が入れ替わったデータの推測による並べ替えは行わない。

### 互換性ポリシー
- 既存の `localStorage` データおよび v1〜v3 の JSON バックアップをそのまま読み込めること。
- PR #16（`fix/workout-record-safety`）で導入した複数タブ競合検知（`recordChanged`）・編集下書き復元（`editDraft.ts`）・破損時復旧（`historyRecovery.ts`）と整合すること。

---

## 2. ブランチ方針

PR #16（`fix/workout-record-safety`, `c9ced75`）で変更した `src/lib/storage.ts`・`src/lib/history.ts`・`src/lib/historyRecovery.ts`・`src/lib/calculations.ts` が #7 の変更対象と重なるため、以下のいずれかで作業ブランチを切る。

- **PR #16 が `main` にマージ済みの場合**：最新の `main` から `feat/usability-search-order-growth` を作成。
- **PR #16 が未マージの場合**：`fix/workout-record-safety` から `feat/usability-search-order-growth` を作成し、PR #16 マージ後に `main` へリベース／マージする（PR #16 自体には計画書や今回の変更を混ぜない）。

---

## 3. 実装ステップと詳細設計

### Step 1：#7 訂正したセットの位置を保つ（データ構造・ソート・保存・復元）

#### 1-1. 順序情報のデータ設計（`src/types/workout.ts`）
`createdAt` を書き換えず、かつ同じ日の他の記録（兄弟レコード）を一切変更せずに順序を厳密に表現するため、任意の順序メタデータ `WorkoutSortOrder` を `WorkoutRecordFields` に追加する。

```ts
export interface WorkoutSortOrder {
  createdAt: number; // 分割元レコードの作成時刻
  originId: string;  // 分割元レコードのID
  path: number[];    // 非負整数の辞書式パス（例: [0], [1], 再分割時は [1, 0], [1, 1]）
}
```

`WorkoutRecordFields` に `order?: WorkoutSortOrder` を追加する（未分割レコードでは省略可能）。

**この設計を選ぶ理由**
- **既存データと完全互換**：`order` がない記録は暗黙的に `{ createdAt: w.createdAt, originId: w.id, path: [] }` として扱うため、既存ソート順 `(date, createdAt, id)` と100%一致し、マイグレーション不要（`CURRENT_SCHEMA_VERSION = 3` を維持）。
- **同時刻（同一 `createdAt`）でも衝突しない**：`r1 (createdAt: 1000, id: 'a')` と `r2 (createdAt: 1000, id: 'b')` があっても、`r1` の分割後はどちらも `(1000, 'a', [0])`・`(1000, 'a', [1])` となり、`r2` の `(1000, 'b', [])` より必ず前に並ぶ。
- **再分割の連鎖でも衝突しない**：`[1]` を再分割すると `[1, 0]`・`[1, 1]` となり、`[0] < [1, 0] < [1, 1] < [2]` の全順序が保たれる。
- **他タブ編集と競合しない**：`r1` の分割時に `r2` を書き換えないため、別タブで `r2` を編集中でも `recordChanged` による不要な競合エラーが発生しない。

#### 1-2. ソート処理の更新（`src/lib/calculations.ts`）
`sortWorkoutsChronological` の比較順を以下に変更する。

1. `date`（昇順）
2. `order?.createdAt ?? createdAt`（昇順）
3. `order?.originId ?? id`（昇順・`localeCompare` ではなくコードポイント順または現行と同じ `localeCompare` に統一）
4. `order?.path ?? []` の辞書式比較（短い接頭辞が先：`[] < [0] < [0, 0] < [0, 1] < [1]`）
5. `id`（最終タイブレーク）

`sortWorkoutsNewestFirst` は `sortWorkoutsChronological(workouts).reverse()` のまま利用する。これにより、`getPreviousSessionSets`・`getExerciseHistoryWithPR`（`setDetails`）・`HistoryView`（新しい順）のすべてで実施順との一貫性が保たれる。

#### 1-3. 編集・分割時の付与ルール（`src/lib/storage.ts`）
`updateWorkout(workouts, id, input, additionalInputs)` の振る舞い：

- **分割なし（`additionalInputs.length === 0`）**：
  - `original.order` があればそのまま維持し、なければ付与しない。
- **分割あり（`additionalInputs.length > 0`）**：
  - 基準アンカーを決定：
    - `baseCreatedAt = original.order?.createdAt ?? original.createdAt`
    - `baseOriginId = original.order?.originId ?? original.id`
    - `basePath = original.order?.path ?? []`
  - 更新レコード（先頭）に `order: { createdAt: baseCreatedAt, originId: baseOriginId, path: [...basePath, 0] }` を付与（`id` と `createdAt` は `original` を維持）。
  - 追加レコード（`idx = 0, 1, ...`）に `order: { createdAt: baseCreatedAt, originId: baseOriginId, path: [...basePath, idx + 1] }` を付与。
  - `saveWorkouts` 失敗時は元の配列を変更せず返却する（現行の原子性を維持）。

#### 1-4. バリデーション・永続化・取込・復旧・下書き（`src/lib/storage.ts`, `src/lib/historyRecovery.ts`, `src/lib/editDraft.ts`, `src/lib/history.ts`）
- `sanitizeOrder(raw: unknown)` を `src/lib/storage.ts` に追加：
  - `raw === undefined` なら `undefined`（有効）。
  - オブジェクトでない、`createdAt` が有限数でない、`originId` が空文字、`path` が空配列・非整数・負数・深さ上限超過（例：最大64）の場合は不正と判定。
- `sanitizeWorkout`：
  - `obj.order !== undefined` のときに `sanitizeOrder` が失敗したら `null` を返す。成功すれば `order` を保持。
- `validateImportWorkoutItem`（JSONインポート）：
  - `obj.order !== undefined` で不正な場合は `{ ok: false, reason: '並び順情報が不正です' }` としてスキップ。有効なら `order` を保持して取り込む。
- `encodeWorkout` / `exportWorkoutsJson` / `applyImportedWorkouts` / `parseRecoveryFile` / `recoverHistory`：
  - `sanitizeWorkout` とオブジェクトスプレッド経由で `order` がそのまま保持されることを確認。
- `editDraft.ts`（`loadEditDraft`）および `history.ts`（`recordChanged`）：
  - `sanitizeWorkout` が `order` を保持するため、編集下書きの再読み込み復元と別タブ競合判定で `original` と現在値が正しく一致する。

---

### Step 2：#8 成長画面で数えているものを明示する

#### 2-1. 種目一覧の集計を「実施日数」基準に拡張（`src/types/workout.ts`, `src/lib/cardio.ts`）
`GrowthExerciseSummary` を拡張する。

```ts
export interface GrowthExerciseSummary {
  key: string;
  kind: 'strength' | 'cardio';
  name: string;
  group: ExerciseGroup;
  count: number;            // 互換維持：sessionDays と同値
  sessionDays: number;      // 全期間のユニーク実施日数
  recordCount: number;      // 全期間の保存レコード件数
  hasMultipleGroups: boolean; // 筋トレで同名・複数部位にまたがる場合 true
  lastDate: string;
}
```

- `getGrowthExercises` で種目ごとに `dates = new Set<string>()` と `groups = new Set<ExerciseGroup>()` を集計する。
- 集計キーは引き続き `${kind}:${normalizeExerciseName(trimmed)}`（#5 の `normalizeForSearch` は適用しない）。
- 並び順：`lastDate` 降順 → `sessionDays` 降順 → `recordCount` 降順 → `name` 昇順。

#### 2-2. 成長画面の表示文言・内訳の統一（`src/components/growth/GrowthView.tsx`）
| 箇所 | 変更前 | 変更後 |
|---|---|---|
| 種目選択 `<option>` | `ベンチプレス（胸 · 4回）` | `ベンチプレス（胸・累計3日）`（複数部位なら `複数部位・累計3日`） |
| 選択欄の補助表示（360px対策） | なし | 選択中の種目下に1行メタ情報（例：`累計 3日 ・ ${periodLabel} 1日`）を追加し、長い種目名で `<select>` 末尾が切れても日数が読めるようにする |
| KPI #3（全期間） | `最新セッション（1/1）` / `記録数: 3 回` | `直近の実施日（1/1）` / `累計実施: 3日` |
| KPI #3（期間指定） | `期間内最新（1/1）` / `期間内記録: 1 回` | `期間内最新（1/1）` / `${periodLabel}: 実施1日（累計3日）`（0日時は `選択期間の実施なし（累計3日）`） |
| グラフ凡例 | `各セッション` | `各実施日` |
| 推移履歴ヘッダーバッジ | `1 件` / `0件` | `${periodLabel}・実施${totalSessions}日`（種目なし時は `0日`） |
| 推移履歴の日別内訳（筋トレ複数記録日） | `計3セット ▾` | `計3セット・記録2件 ▾`（`aria-label` も同期） |
| 推移履歴の日別内訳（有酸素複数記録日） | `2件 ▾` | `記録2件 ▾` |
| 「さらに表示」ボタン | `さらに表示（残り N 件）` | `さらに表示（残り N 日）` |

#### 2-3. グラフ側の注記とペース未算出時の明示（`src/components/growth/CardioGrowthChart.tsx`, `src/components/growth/GrowthChart.tsx`）
- `CardioGrowthChart.tsx`：
  - 実施日はあるが選択指標の有効点数が 0 件のとき：
    - `pace`：タイトル `実施${history.entries.length}日・ペースを計算できる日なし`、補足 `同じ記録に距離と時間の両方が入力された日のみ、1kmあたりのペースを算出します。`
    - `distance`：タイトル `実施${history.entries.length}日・距離の記録なし`
    - `duration`：タイトル `実施${history.entries.length}日・時間の記録なし`
  - 有効点数が一部欠けているとき（`0 < validEntries.length < history.entries.length`）：
    - グラフ上部に `※ 実施${history.entries.length}日のうち、${metricLabel}の記録がある${validEntries.length}日を表示` を表示（ペース時は `ペースを計算できる${validEntries.length}日を表示`）。
  - 単一点キャプション（筋トレ・有酸素共通）：`※ 2日以上の実施記録から推移線が表示されます`

---

### Step 3：#5 種目検索・確定の一貫性と履歴検索の表記揺れ対応

#### 3-1. 純粋ロジックの切り出し（新規 `src/lib/exerciseSearch.ts`）
`ExerciseCombobox` 内の候補生成・確定判定・履歴検索マッチングを純粋関数として分離し、DOM なしで全パターンをユニットテスト可能にする。

1. **`buildExerciseOptions({ selectedBodyPart, exercisePresets, workouts, restrictKind })`**
   - 重複除去キーを現行の `${kindKey}:${norm}` から **`${partId}:${norm}`** に変更。
   - これにより、筋トレで同名・別部位（例：胸の「ランニング」と脚の「ランニング」）や筋トレ＋有酸素の同名があっても1行に潰れず、すべて候補として保持される。
   - 同一カテゴリ内ではプリセット優先、次に履歴の順で重複除去。

2. **`resolveTypedExerciseSubmission(rawValue, selectedBodyPart, options)`**
   - `trimmed = rawValue.trim()`。空なら `{ status: 'empty' }`。
   - `searchKey = normalizeForSearch(trimmed)` で `options` から **完全一致**（`opt.searchKey === searchKey`）を抽出。
   - 判定結果（確定仕様）：
     - **完全一致がちょうど1件**：`{ status: 'commit', name: match.name, bodyPart: match.bodyPart, matchedExisting: true }`
       - 例：胸選択中に「らんにんぐ」／「ﾗﾝﾆﾝｸﾞ」を入力し、登録先が有酸素「ランニング」1件のみ → 有酸素「ランニング」として自動確定し前回値を引き継ぐ。
       - 編集・種目変更中（`restrictKind` 指定あり）は `options` 自体が許可種別に絞られているため、筋トレ編集中に有酸素へ切り替わることはない。
     - **完全一致が2件以上**：`{ status: 'ambiguous', matches }`
       - 例：胸「ランニング」と有酸素「ランニング」の両方が存在、または複数部位に同名が存在 → 並び順で自動確定せず選択を求める。
     - **完全一致が0件**（部分一致のみ「ラン」、または該当なし）：`{ status: 'commit', name: trimmed, bodyPart: selectedBodyPart, matchedExisting: false }`
       - 現在のカテゴリで入力名のまま新規種目として開始する（部分一致での誤補完はしない）。

3. **`matchesHistorySearchQuery(record, rawQuery)`**
   - `normalizeForSearch(rawQuery)` が空なら `true`。
   - `normalizeForSearch(`${record.exerciseName} ${record.memo || ''}`).includes(query)` を返す。

#### 3-2. コンボボックスUIの更新（`src/components/record/ExerciseCombobox.tsx`, `src/app/globals.css`）
- **「開始」/「変更」ボタンと未選択Enterの共通化**：
  - `submitTypedExercise()` が `resolveTypedExerciseSubmission` を呼ぶ。
  - `status === 'commit'` → `commitSelection(result.name, result.bodyPart)`。
  - `status === 'ambiguous'` → メニューを開き、一致候補のみ（または最上部に強調表示）とインライン案内（`同じ読みの種目が複数あります。カテゴリを選んでください`）を表示し、入力値と日付を維持する。
- **候補の明示表示**：
  - `other` グループだけでなく、`ambiguous` 時や検索ヒット時にもカテゴリラベル（例：`有酸素`・`胸`）が視覚的・アクセシブルに判別できるようにする。
- **自由入力での新規作成の逃げ道**：
  - 入力値が空でなく、現在のカテゴリ内に `normalizeExerciseName` が一致する既存種目がない場合、候補リスト末尾に
    `「${trimmed}」を${selectedPartLabel}の新しい種目として${submitLabel ?? '入力'}`
    のアクション行を表示する。
  - これにより、「ランニング（有酸素）」が存在する状態でも、ユーザーが意図的に「らんにんぐ（胸）」を新規作成したい場合は明示的に選べる。
- **キーボード操作・IME保護の維持**：
  - `isComposing || keyCode === 229` での Enter 無視を維持。
  - 矢印キーでハイライト中の Enter、または候補タップは常に選択した候補を優先。
  - Esc でドロップダウン閉鎖、入力内容維持。

#### 3-3. 履歴検索の更新（`src/components/history/HistoryView.tsx`）
- `filtered` の検索判定を `matchesHistorySearchQuery(w, searchQuery)` に置き換え、種目名・メモともにひらがな・カタカナ・半角カナ・全角英数・大文字小文字の揺れを吸収する。

---

## 4. 変更対象ファイル一覧

| ファイル | 区分 | 変更概要 |
|---|---|---|
| [src/types/workout.ts](file:///Users/ibuki/Documents/programming/training_app/src/types/workout.ts) | 変更 | `WorkoutSortOrder` と `order?` 追加、`GrowthExerciseSummary` に `sessionDays`・`recordCount`・`hasMultipleGroups` 追加 |
| [src/lib/calculations.ts](file:///Users/ibuki/Documents/programming/training_app/src/lib/calculations.ts) | 変更 | `sortWorkoutsChronological` に `order` 比較を追加 |
| [src/lib/storage.ts](file:///Users/ibuki/Documents/programming/training_app/src/lib/storage.ts) | 変更 | `sanitizeOrder` 追加、`sanitizeWorkout`・`updateWorkout`・`validateImportWorkoutItem` で `order` の付与・検証・保持を実装 |
| [src/lib/cardio.ts](file:///Users/ibuki/Documents/programming/training_app/src/lib/cardio.ts) | 変更 | `getGrowthExercises` で `sessionDays`・`recordCount`・`hasMultipleGroups` を集計 |
| `src/lib/exerciseSearch.ts` | 新規 | 候補構築（部位別重複除去）、確定判定（`resolveTypedExerciseSubmission`）、履歴検索判定（`matchesHistorySearchQuery`） |
| [src/components/record/ExerciseCombobox.tsx](file:///Users/ibuki/Documents/programming/training_app/src/components/record/ExerciseCombobox.tsx) | 変更 | 共通確定判定の適用、複数一致時の選択案内、自由入力新規作成行の常設 |
| [src/components/history/HistoryView.tsx](file:///Users/ibuki/Documents/programming/training_app/src/components/history/HistoryView.tsx) | 変更 | 履歴検索を `matchesHistorySearchQuery` に統一 |
| [src/components/growth/GrowthView.tsx](file:///Users/ibuki/Documents/programming/training_app/src/components/growth/GrowthView.tsx) | 変更 | 実施日数と記録件数の明示、種目選択欄・KPI・凡例・推移履歴ヘッダー/内訳の文言統一 |
| [src/components/growth/CardioGrowthChart.tsx](file:///Users/ibuki/Documents/programming/training_app/src/components/growth/CardioGrowthChart.tsx) | 変更 | ペース/距離/時間の未算出日がある場合の空状態・除外件数キャプション追加 |
| [src/components/growth/GrowthChart.tsx](file:///Users/ibuki/Documents/programming/training_app/src/components/growth/GrowthChart.tsx) | 変更 | 単一点キャプションを「2日以上」に統一 |
| [src/app/globals.css](file:///Users/ibuki/Documents/programming/training_app/src/app/globals.css) | 変更 | 複数一致案内行・新規作成行・成長画面の累計日数メタ行の最小限スタイル調整（360px幅対応） |
| `tests/exerciseSearch.test.ts` | 新規 | #5 の全確定・検索パターン検証 |
| [tests/storage.test.ts](file:///Users/ibuki/Documents/programming/training_app/tests/storage.test.ts) | 変更 | #7 の分割順保持・再分割・同時刻・JSON書き出し/復元・重複IDマージ・破損order拒否・失敗時ロールバック検証 |
| [tests/calculations.test.ts](file:///Users/ibuki/Documents/programming/training_app/tests/calculations.test.ts) | 変更 | #7 の `sortWorkoutsChronological` / `getPreviousSessionSets` / `getExerciseHistoryWithPR` 順序検証 |
| [tests/cardio.test.ts](file:///Users/ibuki/Documents/programming/training_app/tests/cardio.test.ts) | 変更 | #8 の `getGrowthExercises`（実施日数・記録件数・複数部位・分割不変）検証 |

---

## 5. 検証計画

### 自動テスト・静的検証
1. `npm test`（Vitest 全テスト合格）
   - **#7 テストケース**：
     - 60×10×2 と 80×8×1 のうち先頭を 60×10＋65×10 に分割 → `getPreviousSessionSets` と `setDetails` が `60 → 65 → 80`（合計重量・セット数・各セット対応をすべて検証）
     - 分割なし、末尾分割、3分割、分割した記録の再編集（2段階分割）、同一 `createdAt` の2件、30セット上限前後
     - 兄弟レコードが非変更であること（別タブで `r2` を編集中に `r1` を分割しても `recordChanged(r2)` が `false`）
     - `exportWorkoutsJson` → 空環境へ `replace` 復元、および重複ID含む `merge` 取込、`recoverHistory` 復旧後に順序維持
     - 不正な `order` を含む JSON のスキップ／`inspectRecovery` の検知、保存失敗時の元データ保護
   - **#8 テストケース**：
     - 同日複数記録・分割編集前後で `sessionDays` が増えず `recordCount` のみ増えること
     - 7日・14日・30日・全期間で累計日数が不変、期間内日数が `entries.length` と一致すること
     - 筋トレ同名・別部位で `hasMultipleGroups: true` になること、筋トレと有酸素の同名種目が分離されること
     - 有酸素の距離のみ＋時間のみの同日別記録で `paceSecPerKm === null` が維持されること
   - **#5 テストケース**：
     - 「ランニング」「らんにんぐ」「ﾗﾝﾆﾝｸﾞ」×（候補選択／開始／Enter）で全9通りが有酸素「ランニング」に一致
     - 「べんちぷれす」の一意一致→胸「ベンチプレス」、部分一致「ラン」→新規扱い（誤補完しない）
     - 胸＋有酸素に同名「ランニング」、または胸＋脚に同名種目がある場合 → `ambiguous` を返し自動確定しない
     - `restrictKind: 'strength'` / `'cardio'`（種目変更・編集中）で許可範囲外へ切り替わらない
     - 自由入力での新規作成パス、履歴検索の種目名・メモのかな／全半角一致
2. `npx tsc --noEmit`（型エラー 0 件）
3. `npm run build`（本番ビルド成功）

### ブラウザ操作検証（360×800 / 390×844 CSS px）
本番ビルドを起動し、架空データで以下を確認する。
- **シナリオA（#5）**：胸選択中に「らんにんぐ」「ﾗﾝﾆﾝｸﾞ」で「開始」・Enter・候補タップを行い、有酸素の前回20分が表示されること。同名複数カテゴリ時は候補選択案内が出ること。ドロップダウンから自由入力で新規作成できること。履歴検索で「らんにんぐ」およびメモの表記揺れがヒットすること。
- **シナリオB（#7・#8 連動）**：同日ベンチプレス `60×10×2` と `80×8×1` を用意し、2セット目を `65kg` に訂正。翌日の前回表示・重量コピー・回数コピーが `60 → 65 → 80` であること。JSON書き出し→空環境へ復元後も同じ順序であること。同時に成長画面で実施日数が「1日」のまま増えず、日別内訳に「計3セット・記録2件 → 計3セット・記録3件」と表示されること。
- **シナリオC（#8 有酸素・期間切替）**：複数日にわたるデータで 7日／14日／30日／全期間を切り替え、種目選択欄の累計日数が一定、履歴バッジが期間内日数と一致すること。同日に距離のみ＋時間のみを記録した有酸素で「実施1日・ペースを計算できる日なし」が表示されること。360px幅で長い種目名でも折り返し・はみ出し崩れがないこと。

---

## 6. リスクと未確認事項
- 実機 iOS Safari / Android Chrome での日本語 IME 変換確定時 Enter の挙動（`isComposing` / `keyCode === 229`）は自動ブラウザでは完全に再現できないため、実装後に実機確認を推奨する。
- `tests/storage.test.ts` の既存テスト（分割編集の完全一致アサーション）は `order` フィールド付与に合わせて期待値を更新する必要がある。
