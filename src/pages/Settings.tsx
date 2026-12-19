import { useRef, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { isAdaptionAnalysisConfigured } from '@/services/analysisService';
import type { AnalysisResult } from '@/types/analysis';
import {
  buildDemoReadiness,
  type DemoAnalysisStatus,
  type DemoReadinessTone,
} from '@/lib/demoReadiness';
import {
  loadStoredBytes,
  MAX_BACKUP_FILE_BYTES,
  parseBackupJson,
  type BackupData,
} from '@/services/experienceStorage';
import { Database, Download, Settings as SettingsIcon, ShieldCheck, Sparkles, Trash2, Upload } from 'lucide-react';

interface Props {
  experienceCount: number;
  analysisStatus: DemoAnalysisStatus;
  analysisResult: AnalysisResult | null;
  staleExperienceCount: number;
  semanticPointCount: number;
  onGoAnalysis: () => void;
  onLoadSamples: () => boolean;
  onExportData: () => unknown;
  onImportData: (data: BackupData) => boolean;
  onClearData: () => void;
}

const READINESS_TONE_CLASS: Record<DemoReadinessTone, string> = {
  ok: 'text-emerald-100',
  attention: 'text-amber-100',
  neutral: 'text-slate-100',
};

export default function Settings(props: Props) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const backupInputRef = useRef<HTMLInputElement>(null);

  const showMessage = (text: string) => {
    setError('');
    setMessage(text);
  };

  const showError = (text: string) => {
    setMessage('');
    setError(text);
  };

  /**
   * 検証が通るまでは既存データへ触れず、確認ダイアログの後でのみ置き換える。
   * 壊れたJSON・形式違い・巨大ファイルでは確認も置換も行わない。
   */
  const handleBackupFile = async (file: File) => {
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showError('ファイルが大きすぎます（上限10MB）。既存のデータは変更していません。');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      showError('ファイルを読み取れませんでした。既存のデータは変更していません。');
      return;
    }
    const parsed = parseBackupJson(text);
    if (!parsed.ok) {
      showError(`${parsed.error}既存のデータは変更していません。`);
      return;
    }
    const exportedDate = parsed.exportedAt ? new Date(parsed.exportedAt) : null;
    const exportedAt =
      exportedDate && !Number.isNaN(exportedDate.getTime())
        ? `、${exportedDate.toLocaleString('ja-JP')}に保存`
        : '';
    const confirmed = window.confirm(
      `バックアップ（経験${parsed.data.experiences.length}件、分析結果${parsed.data.analysisResult ? 'あり' : 'なし'}${exportedAt}）で、現在の経験・分析結果・発見への反応・アイデアの状態を置き換えますか？現在のデータは上書きされ、戻せません。`,
    );
    if (!confirmed) {
      showMessage('読み込みを中止しました。既存のデータは変更していません。');
      return;
    }
    if (props.onImportData(parsed.data)) {
      showMessage(`バックアップを読み込みました。経験${parsed.data.experiences.length}件を復元しました。`);
    } else {
      showError('保存容量が足りないため、バックアップを読み込めませんでした。');
    }
  };

  // 保存・削除・読み込みの直後にも古い値を出さないよう、描画のたびに測り直す
  const readiness = buildDemoReadiness({
    experienceCount: props.experienceCount,
    analysisStatus: props.analysisStatus,
    analysisResult: props.analysisResult,
    staleExperienceCount: props.staleExperienceCount,
    semanticPointCount: props.semanticPointCount,
    adaptionConfigured: isAdaptionAnalysisConfigured,
    storageBytes: loadStoredBytes(),
  });
  const readinessItems = [
    readiness.experience,
    readiness.analysis,
    readiness.unreflected,
    readiness.mode,
    readiness.semanticSpace,
    readiness.storage,
  ];

  return (
    <div>
      <PageHeader
        icon={<SettingsIcon size={20} />}
        title="設定"
        subtitle="デモ準備と、保存・送信・分析接続の確認です。"
      />
      {message && (
        <p className="mb-5 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-100" aria-live="polite">{message}</p>
      )}
      {error && (
        <p className="mb-5 rounded-2xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-100" role="alert">{error}</p>
      )}
      <section
        aria-labelledby="demo-readiness-heading"
        className="mb-5 rounded-2xl border border-white/5 bg-white/[0.03] p-4 sm:p-5"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="demo-readiness-heading" className="text-base font-medium text-white">デモ準備</h2>
          <span className="text-xs text-slate-500">発表前に確認</span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">
          {readinessItems.map((item) => (
            <div key={item.label} className="rounded-xl bg-[#081225]/60 px-3 py-2.5 ring-1 ring-white/5">
              <dt className="text-[11px] text-slate-500">{item.label}</dt>
              <dd className={`mt-0.5 text-sm font-medium ${READINESS_TONE_CLASS[item.tone]}`}>
                {item.nextAction === 'analysis' ? (
                  <button
                    onClick={props.onGoAnalysis}
                    aria-label={`${item.label}: ${item.value}。発見で分析する`}
                    className="text-left underline decoration-amber-300/40 underline-offset-4 hover:text-white"
                  >
                    {item.value}
                  </button>
                ) : (
                  item.value
                )}
              </dd>
            </div>
          ))}
          <div className="rounded-xl bg-[#081225]/60 px-3 py-2.5 ring-1 ring-white/5">
            <dt className="text-[11px] text-slate-500">バックアップ</dt>
            <dd className="mt-0.5 text-sm font-medium">
              <a
                href="#settings-backup"
                className="text-sky-200 underline decoration-sky-300/40 underline-offset-4 hover:text-sky-100"
              >
                下の「保存データ」から保存
              </a>
            </dd>
          </div>
        </dl>
        {readiness.storage.tone === 'attention' && (
          <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2.5 text-xs leading-relaxed text-amber-100" role="alert">
            保存容量が上限の目安に近づいています。写真を追加すると保存できない場合があるため、先に下の「保存データ」からバックアップを保存し、不要な写真付き経験を減らしてください。
          </p>
        )}
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><Sparkles size={17} className="text-violet-300" /> サンプルで試す</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">デモ用の経験を6件入れます。すでに入っているサンプルは重複しません。</p>
          <button
            onClick={() => {
              if (props.experienceCount > 0 && !window.confirm('サンプル6件を今の経験に追加します。既存の経験は消えません。続けますか？')) return;
              if (props.onLoadSamples()) {
                showMessage('サンプル経験を入れました。すでに入っていた分は重複していません。');
              } else {
                showError('保存容量が足りないため、サンプルを入れられませんでした。');
              }
            }}
            className="mt-5 rounded-xl bg-violet-400/15 px-4 py-2.5 text-sm text-violet-100 ring-1 ring-violet-300/30 transition hover:bg-violet-400/25"
          >
            サンプル経験を入れる
          </button>
        </Card>

        <Card id="settings-backup" className="scroll-mt-24 p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><Database size={17} className="text-sky-300" /> 保存データ</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            経験、分析結果、発見への反応、アイデアの状態、入力途中の下書き（写真そのものは含みません）はこのブラウザの localStorage に保存され、EmbeddingベクトルはIndexedDBへ保存されます。
          </p>
          <button
            onClick={() => {
              const blob = new Blob([JSON.stringify(props.onExportData(), null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `nova-backup-${new Date().toISOString().slice(0, 10)}.json`;
              link.click();
              // click直後に解放すると一部ブラウザでダウンロードが始まらない場合がある。
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              showMessage('バックアップJSONを保存しました。写真データも含まれるため、取り扱いに注意してください。');
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-sky-400/10 px-4 py-2.5 text-sm text-sky-100 ring-1 ring-sky-300/25 transition hover:bg-sky-400/20"
          >
            <Download size={15} /> バックアップを保存
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // 同じファイルを選び直せるよう、選択状態を毎回空に戻す
              event.target.value = '';
              if (file) void handleBackupFile(file);
            }}
          />
          <button
            onClick={() => backupInputRef.current?.click()}
            className="ml-2 mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-400/10 px-4 py-2.5 text-sm text-violet-100 ring-1 ring-violet-300/25 transition hover:bg-violet-400/20"
          >
            <Upload size={15} /> バックアップを読み込む
          </button>
          <button
            onClick={() => {
              if (window.confirm('経験、分析結果、反応、アイデアの状態、入力途中の下書き、Embeddingキャッシュをすべて削除しますか？この操作は戻せません。')) {
                props.onClearData();
                showMessage('保存データを削除しました。');
              }
            }}
            className="ml-2 mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-400/10 px-4 py-2.5 text-sm text-rose-100 ring-1 ring-rose-300/25 transition hover:bg-rose-400/20"
          >
            <Trash2 size={15} /> 保存データをすべて削除
          </button>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            バックアップを読み込むと、現在の経験・分析結果・反応・アイデアの状態を置き換えます。壊れたファイルや10MBを超えるファイルは読み込まず、現在のデータを変えません。
          </p>
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><ShieldCheck size={17} className="text-emerald-300" /> プライバシー</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-400">
            <li>写真はブラウザ内だけで縮小され、外部へ送信されません。</li>
            <li>経験や回答は、この端末のブラウザ内に保存されます。</li>
            <li>{isAdaptionAnalysisConfigured ? 'Adaption接続が有効なため、分析時だけ経験テキスト・写真説明文・回答・評価とシグナル要約をサーバー経由でAdaptionへ送ります。写真データは送りません。' : 'Adaption接続は無効なため、経験テキストを外部APIへ送りません。'}</li>
            <li>Embeddingは分析時だけブラウザ内のWeb Workerで計算し、経験文を外部APIへ送りません。</li>
            <li>初回だけ、モデルファイル（約135MB）を取得する通信があります。取得後はブラウザキャッシュを使います。</li>
            <li>APIキーは画面やコードへ埋め込んでいません。</li>
            <li>写真に写った人物の性格・能力・感情は推測しません。</li>
          </ul>
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><Sparkles size={17} className="text-amber-300" /> 分析接続の範囲</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-400">
            <li>意味の近さ、話題クラスター、新しさはEmbeddingで計算します。失敗時はカテゴリ・キーワード判定へ戻ります。</li>
            <li>{isAdaptionAnalysisConfigured ? 'Adaption接続設定済みです。キー未設定・接続失敗・応答不正・時間切れ時はデモ分析へ自動的に戻り、理由を表示します。' : '発見とアイデアはデモ分析です。Adaption接続設定は無効です。'}</li>
            <li>写真分析とAI追加質問もデモ表示で、外部AIは使っていません。</li>
            <li>学習済みモデルは現行APIでホストされておらず未接続です。公開版の分析はAdaption APIの現行モデルを使います。</li>
            <li>x²+1の拡大案は現在デモ生成で、Adaption実生成には未接続です。</li>
            <li>改善比較の評価はデモデータです。</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
