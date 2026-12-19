# マチョめも｜モバイルUI改善の実装報告

2026年12月19日　`feat/mobile-ui-ux-improvements`

[改訂版レビュー](ui_ux_review_report.md)の8件に続き、原本・旧版に残っていた11項目の追加改善を実装した。両者には同じIDの追加対応が含まれる。記録の保存条件、重量・回数の計算、保存データの形式は維持した。

## 追加改善の結果

| 360px幅の記録 | 成長履歴の内訳 | 履歴カレンダー |
| --- | --- | --- |
| ![タイマーと次の操作](ui_ux_evidence/followup/360-timer.png) | ![セットの内訳を展開](ui_ux_evidence/followup/360-breakdown.png) | ![曜日と日付の整列](ui_ux_evidence/followup/360-calendar.png) |

| 対象 | 変更内容 |
| --- | --- |
| UX-04・08 | 記録の補助操作とタイマーを高さ44px以上に変更。前回値コピーは最小幅48px、間隔8px。タイマーの展開と終了は12px離した。[自重ボタン](ui_ux_evidence/followup/360-direct.png)は「自重」と表示し、読み上げ名に0kgを残した。 |
| UX-03・09 | [プレート換算](ui_ux_evidence/followup/360-plate.png)・[設定](ui_ux_evidence/followup/360-settings.png)・[種目編集](ui_ux_evidence/followup/360-editor.png)は上下の操作を固定し、本文だけスクロールする。[バーと使用プレートの設定](ui_ux_evidence/followup/360-prefs.png)を折りたたみ式に変更。案内の[最終画面](ui_ux_evidence/followup/360-intro5.png)まで主ボタンの位置を統一した。 |
| UX-07 | 639px以下では推移履歴を4列に変更し、メモは別行に表示。複数の記録がある日はセット数を押すと内訳が開く。収まりきらない場合は横スクロールの案内を維持した。 |
| UX-05・11・12 | 体幹・腹筋を朱色（`#dc4327`）に変更し、胸の青紫と区別した。[履歴検索](ui_ux_evidence/followup/360-history.png)はカード内幅まで拡大。部位は横1列でスクロールでき、編集と削除の間隔は12px。360幅ではカレンダー左右の余白を7px、列間を2pxにして日付幅44pxを確保した。 |
| UX-16 | [全データ削除の確認](ui_ux_evidence/followup/360-all.png)に件数を追加。個別削除後は次のカード、末尾なら前のカード、一覧が空なら検索欄へ移動する。全削除後は設定ボタンに戻る。 |
| UX-10・13 | [7日間の集計](ui_ux_evidence/followup/360-summary.png)を横並びにし、幅が足りない場合は折り返す。種目の入力例とサンプル表示を短縮。設定・テーマは44px角、間隔8px。推定1RMの式はまとまって次行に移る。 |

### 追加検証

既存テスト87件、型チェック、本番ビルド、差分の空白チェックに合格。Chromium 151の独立したテスト環境で15通りの操作を確認した。削除・全削除にはテスト用の記録だけを使用した。

| 画面 | 日付セル幅 | 推移履歴の表示幅／表幅 | 初回案内6段階の主ボタン上端Y |
| --- | ---: | ---: | ---: |
| [360×800](ui_ux_evidence/followup/360-breakdown.png) | 44 | 314／314 | 670 |
| [390×844](ui_ux_evidence/followup/390-breakdown.png) | 48.3 | 344／344 | 714 |
| [430×932](ui_ux_evidence/followup/430-breakdown.png) | 50.3 | 384／384 | 802 |

単位はCSS px。表幅は75kg×8回と77.5kg×7回を同日に保存して測定した。360幅で1セット目の完了後、次のスライダーボタン下端はY=658.25、タイマー上端はY=669。展開後も完了ボタンとの間に19.5px残る。部位フィルターの横スワイプ、[長い英字の種目名と5桁の総重量](ui_ux_evidence/followup/360-large.png)、[横向きの設定](ui_ux_evidence/followup/360-landscape.png)、案内の再視聴後の履歴保持、削除確認でEnterを押した際の取消も確認した。

実機のソフトキーボード、片手の到達性、文字拡大200%、VoiceOver・TalkBackは未検証。以下は追加改善に着手する前の記録。

## 初回実装（改訂版の8件）

## 休憩中の2セット目

ベンチプレス75kgを8回で完了し、タイマーを動かしたまま2セット目のスライダーをタップ。360×800では、以前はパネルがすべて隠れていた。修正後は画面が必要な分だけ自動で移動し、回数と完了まで見える。

| 変更前 | 変更後 |
| --- | --- |
| ![開いた操作欄が見えない](ui_ux_evidence/360-direct.png) | ![内訳と完了まで見える](ui_ux_evidence/after/360-direct.png) |

| 画面幅 | 変更前に見えたパネルの高さ | 変更後の完了ボタン下端Y | タイマー上端Y | 両者の間隔 |
| --- | ---: | ---: | ---: | ---: |
| [360](ui_ux_evidence/after/360-direct.png) | 0 | 666.5 | 686 | 19.5 |
| [390](ui_ux_evidence/after/390-direct.png) | 44 | 710.5 | 730 | 19.5 |
| [430](ui_ux_evidence/after/430-direct.png) | 132 | 798.5 | 818 | 19.5 |

単位はCSS px。変更前のパネル全高は195px。変更後は3幅ともパネル全体が見えた。

## 実装内容

| ID | 変更内容 | 関連ファイル・確認画像 |
| --- | --- | --- |
| UX-01 | フォーカスが外れても開いた行を特定し、固定バーの上に8pxの余白を確保。高さが足りないときは重量と微調整を優先。パネルの高さ変更時にも再計算する。 | [表示位置](src/hooks/useSetInputViewport.ts)・[6セット目](ui_ux_evidence/after/360-last.png) |
| UX-08 | 片側プレートの内訳を見出しの下に移し、14pxの数字で折り返す。75kgなら20×1、5×1、2.5×1まで読める。 | [重量パネル](src/components/record/WeightSliderPanel.tsx)・[内訳](ui_ux_evidence/after/360-direct.png) |
| UX-03 | 換算の操作列をスクロール領域の外に置いた。高さ44px以上の反映ボタンに対象セットと入力中の重量を表示する。 | [換算画面](src/components/overlays/PlateCalculatorModal.tsx)・[通常](ui_ux_evidence/after/360-plate.png)・[高さ480px](ui_ux_evidence/after/360-small.png) |
| UX-04 | モバイルの個別コピー、まとめてコピー、前セット、開閉を44×44px以上に拡大。コピー間は6px確保した。 | [共通CSS](src/app/globals.css)・[前回値](ui_ux_evidence/after/360-prev.png) |
| UX-17 | 操作のない通常通知は最新1件とし、タブ移動・記録開始・ダイアログ表示時に古い通知を閉じる。通知本文はタップを遮らず、エラーと取り消し操作は集約しない。 | [通知](src/hooks/useToast.ts)・[画面遷移](src/components/MachoMemoApp.tsx)・[保存直後](ui_ux_evidence/after/360-saved.png) |
| UX-07 | 成長表の右側に続きがあるときだけ、背景色に合わせたフェードと「横にスワイプ」を表示する。 | [成長画面](src/components/growth/GrowthView.tsx)・[表](ui_ux_evidence/after/360-growth.png) |
| UX-16 | 履歴の削除確認に年月日、種目、重量、回数、セット数を追加。キャンセルへの初期フォーカスを維持した。 | [確認文](src/components/MachoMemoApp.tsx)・[削除確認](ui_ux_evidence/after/360-delete.png) |
| UX-18 | 詳細分析の未選択ボタンにテーマの背景と1pxの枠を指定。ダークの文字と背景の輝度比は3.59対1から9.85対1になった。 | [共通CSS](src/app/globals.css)・[ダーク表示](ui_ux_evidence/after/360-detail.png) |

## 検証

- 既存テスト87件、型チェック、本番ビルド、差分の空白チェックに合格。
- Playwright・Chromium 151のタッチ有効環境で10通りを確認。360×800、390×844、430×932で記録から保存、成長表の右端、履歴の削除取消、ダーク表示の詳細分析、再選択まで操作した。
- 6セット目は360幅でタイマー展開、390幅で最小化、430幅で通常表示を試した。パネルを閉じると元の表示に戻り、行削除後の「元に戻す」も動作した。
- 3幅で表示高を320px縮め、[重量と回数の表示](ui_ux_evidence/after/360-keyboard.png)、未完了行の保存確認と入力への復帰を検証。360×480では換算ボタンも確認。iOS・Android実機のソフトキーボード、読み上げ、実際の片手操作は未検証。
