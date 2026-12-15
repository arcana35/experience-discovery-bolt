# Project memory

## Product intent & audience

- ハッカソン提出用Webアプリ「2026 — Experience Discovery AI」。複数の経験入力からAIが共通点・意外なつながりを根拠付きで発見し、新しい挑戦のアイデアを提案する。
- 性格診断ではなく「経験の見方が変わること」が価値。AIは性格・能力を断定せず、必ず仮説＋根拠経験（experienceId）を示す。
- 日本語UI。ログイン・写真入力・外部DBなし。経験データはlocalStorageに保存。

## Brand personality & voice

- 洗練され、記憶に残るトーン。発見の驚きと知的な信頼感。
- 文言は仮説ベース（「〜かもしれません」等）で断定を避ける。

## Visual design & UX direction

- ダークネイビー基調、白＋淡い青中心。Connection Map画面のみ紫・ピンクの発光表現を許容。
- カードUI中心：発見カード、アイデアカード、比較用左右2カラム。
- レスポンシブ必須（PC/スマホ両方で崩れない）。
- 主な画面: Home/Dashboard, Experience Input, Analysis, Connection Map, Idea Discovery, Adaptation Comparison。

## Decisions, constraints & rationale

- 技術: React + TypeScript + Tailwind CSS（Vite）。 lucide-reactアイコン使用。
- **プレビュー互換性のためViteは5系に固定**（Boltのブラウザ内実行環境はVite 7でプレビューが起動しない既知問題あり）。Reactプラグインも対応版に合わせる。ダウングレード済みでビルド・型チェック成功を確認。
- 型: `AnalysisResult` = `discoveries(title, description, evidenceExperienceIds)` + `ideas(title, summary, reason, firstStep)`。
- 経験入力: タイトル・本文必須、日時・カテゴリ任意。サンプル経験をワンクリック投入するボタンあり（デモ即起動用、6件）。
- 分析処理は独立したサービス層に分離。将来的にAdaption Responses APIへ差し替え可能な構成。APIキーは埋め込まず、現状はモック分析。
- API失敗時はモック結果へフォールバック＋再試行ボタン。デモが止まらない設計。
- Adaptation Comparison（元出力と改善後出力の左右比較、改善点・評価表示）は現状モックデータ。
- Connection Map: 経験・興味・能力・価値観をノード＋線で表示（静的配置）。ノード選択で関連経験を表示。
- 優先順位: Experience Input → Analysis → Idea Discovery を最優先、次に Home/Dashboard、Connection Map、Adaptation Comparison。
- コードは画面・型・モックデータ・分析サービスを分離し、チームメンバーが読みやすくAPI差し替えしやすい構成。

## Open questions & assumptions

- Adaption Responses APIの実エンドポイント・仕様は未確定（サービス層のエンドポイント定数差し替えで接続想定）。
- 分析結果の品質・表示件数（発見カード数など）はハッカソン後に調整の可能性。
- localStorage容量・複数デバイス同期は非対応のまま（要件上問題なしと想定）。
- Vite 5へのダウングレード後、ユーザー側でプレビューが正常に表示されるかは未確認（リロード案内済み、エラー時は再調査）。