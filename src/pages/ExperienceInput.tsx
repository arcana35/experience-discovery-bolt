import { useState } from 'react';
import type { Experience } from '@/types/analysis';
import type { ExperienceInput as ExperienceInputData } from '@/hooks/useAppData';
import PageHeader from '@/components/PageHeader';
import ExperienceForm from '@/components/ExperienceForm';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';

interface Props {
  experiences: Experience[];
  editing: Experience | null;
  onAdd: (input: ExperienceInputData) => boolean;
  onUpdate: (id: string, input: ExperienceInputData) => boolean;
  onLoadSamples: () => boolean;
  onDoneEditing: () => void;
  onNext: () => void;
  onGoLibrary: () => void;
}

export default function ExperienceInput(props: Props) {
  const [message, setMessage] = useState('');
  const [formKey, setFormKey] = useState(0);

  const submit = (input: ExperienceInputData) => {
    const saved = props.editing
      ? props.onUpdate(props.editing.id, input)
      : props.onAdd(input);
    if (saved) {
      setMessage(props.editing ? '経験を更新しました。' : '経験を保存しました。');
      props.onDoneEditing();
      setFormKey((value) => value + 1);
    }
    return saved;
  };

  return (
    <div>
      <PageHeader
        icon={<BookOpen size={20} />}
        title={props.editing ? '経験を編集' : '経験を記録'}
        subtitle="自由記述を中心に、写真、簡単な質問、選択肢、評価から記録できます。すべてを埋める必要はありません。"
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => props.onLoadSamples() && setMessage('サンプル経験を入れました。')}
              className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 transition hover:bg-white/10"
            >
              <Sparkles size={16} /> サンプルで試す
            </button>
            {props.experiences.length > 0 && (
              <button
                onClick={props.onNext}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/90 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-400"
              >
                発見へ進む <ArrowRight size={16} />
              </button>
            )}
          </div>
        }
      />
      {message && (
        <p className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-100">
          {message}
          <button onClick={props.onGoLibrary} className="ml-3 underline underline-offset-4">
            経験一覧を見る
          </button>
        </p>
      )}
      <div className="rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-7">
        <ExperienceForm
          key={`${props.editing?.id ?? 'new'}-${formKey}`}
          initial={props.editing}
          onSubmit={submit}
          onCancel={props.editing ? props.onDoneEditing : undefined}
        />
      </div>
    </div>
  );
}
