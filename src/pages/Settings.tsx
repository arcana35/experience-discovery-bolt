import { useState } from 'react';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { isAdaptionAnalysisConfigured } from '@/services/analysisService';
import { Database, Settings as SettingsIcon, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';

interface Props {
  experienceCount: number;
  onLoadSamples: () => boolean;
  onClearData: () => void;
}

export default function Settings(props: Props) {
  const [message, setMessage] = useState('');

  return (
    <div>
      <PageHeader
        icon={<SettingsIcon size={20} />}
        title="設定"
        subtitle="保存・送信・分析接続の詳細です。"
      />
      {message && (
        <p className="mb-5 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-100" aria-live="polite">{message}</p>
      )}
      <p className="mb-5 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
        今の状態：経験{props.experienceCount}件 ・ 分析は{isAdaptionAnalysisConfigured ? 'Adaption接続設定済み' : 'デモ分析'} ・ 保存先はこのブラウザ内
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><Sparkles size={17} className="text-violet-300" /> サンプルで試す</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">デモ用の経験を6件入れます。すでに入っているサンプルは重複しません。</p>
          <button
            onClick={() => props.onLoadSamples() && setMessage('サンプル経験を入れました。すでに入っていた分は重複していません。')}
            className="mt-5 rounded-xl bg-violet-400/15 px-4 py-2.5 text-sm text-violet-100 ring-1 ring-violet-300/30 transition hover:bg-violet-400/25"
          >
            サンプル経験を入れる
          </button>
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-medium text-white"><Database size={17} className="text-sky-300" /> 保存データ</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            現在 {props.experienceCount}件の経験が、このブラウザの localStorage に保存されています。分析結果、発見への反応、アイデアの状態も同じ場所へ保存され、EmbeddingベクトルはIndexedDBへ保存されます。
          </p>
          <button
            onClick={() => {
              if (window.confirm('経験、分析結果、反応、アイデアの状態、Embeddingキャッシュをすべて削除しますか？この操作は戻せません。')) {
                props.onClearData();
                setMessage('保存データを削除しました。');
              }
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-400/10 px-4 py-2.5 text-sm text-rose-100 ring-1 ring-rose-300/25 transition hover:bg-rose-400/20"
          >
            <Trash2 size={15} /> 保存データをすべて削除
          </button>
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
            <li>{isAdaptionAnalysisConfigured ? 'Adaption接続設定済みです。キー未設定・接続失敗・応答不正時はデモ分析へ自動的に戻ります。' : '発見とアイデアはデモ分析です。Adaption接続設定は無効です。'}</li>
            <li>写真分析とAI追加質問もデモ表示で、外部AIは使っていません。</li>
            <li>改善比較の評価はデモデータです。</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
