import { useMemo, useState } from 'react';
import type { AnalysisResult, Experience, ExperiencePhoto } from '@/types/analysis';
import type { ExperienceInput } from '@/hooks/useAppData';
import PhotoPicker from '@/components/PhotoPicker';
import { RECORD_MODES, type RecordMode } from '@/lib/recordModes';
import SignalOverview from '@/components/SignalOverview';
import { buildAnalysisSignals } from '@/lib/analysisSignals';
import { experienceCategories, experienceTitle, formatDate } from '@/lib/experienceUtils';
import { ArrowRight, BookOpen, Lightbulb, Plus, Save, Search, Sparkles, TrendingUp } from 'lucide-react';

interface DashboardProps {
  experiences: Experience[];
  result: AnalysisResult | null;
  analyzedCount: number;
  onAdd: (input: ExperienceInput) => boolean;
  onLoadSamples: () => boolean;
  onGoExperience: (mode?: RecordMode) => void;
  onGoLibrary: () => void;
  onGoAnalysis: () => void;
  onGoIdeas: () => void;
}

export default function Dashboard(props: DashboardProps) {
  const { experiences, result, analyzedCount } = props;
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<ExperiencePhoto | undefined>();
  const [message, setMessage] = useState('');
  const recent = [...experiences].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4);
  const latestDiscovery = result?.discoveries[0];
  const latestIdea = result?.ideas[0];
  const signals = useMemo(
    () => result?.signals ?? buildAnalysisSignals(experiences),
    [experiences, result?.signals],
  );

  const saveQuick = () => {
    if (!body.trim() && !photo) {
      setMessage('自由記述か写真のどちらかを入れてください。');
      return;
    }
    const saved = props.onAdd({
      title: body.trim().slice(0, 36) || photo?.description?.trim().slice(0, 36) || '写真の記録',
      body: body.trim(),
      categories: [],
      photo,
      answers: {},
      ratings: {},
      sourceType: photo ? (body.trim() ? 'mixed' : 'photo') : 'text',
    });
    if (!saved) {
      setMessage('保存容量が足りないため保存できませんでした。写真を削除するか、不要な経験を減らしてください。');
      return;
    }
    setBody('');
    setPhoto(undefined);
    setMessage('経験を保存しました。あとから経験一覧で詳しく編集できます。');
  };

  return (
    <div className="relative">
      <div className="pointer-events-none absolute -top-24 left-1/3 h-80 w-80 rounded-full bg-violet-500/10 blur-3xl" />
      <div className="pointer-events-none absolute right-0 top-72 h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
      <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#101b36] via-[#0d1730] to-[#160f2d] px-5 py-8 shadow-2xl shadow-black/20 sm:px-8 sm:py-10 lg:px-12">
        <div className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(circle_at_20%_20%,rgba(125,211,252,.18),transparent_28%),radial-gradient(circle_at_82%_12%,rgba(192,132,252,.16),transparent_30%),radial-gradient(circle_at_70%_88%,rgba(34,211,238,.12),transparent_34%)]" />
        <div className="relative mx-auto max-w-4xl text-center">
          <p className="text-xs font-medium tracking-[0.24em] text-sky-300/80">2026 — EXPERIENCE DISCOVERY AI</p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight text-white sm:text-5xl">
            あなたの経験には、<br className="hidden sm:block" />まだ気づいていないつながりがある。
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            小さな経験を置いていくと、共通点や意外な関連性が見えてきます。性格診断ではなく、経験の見方を変えるための探索です。
          </p>
          <div className="mt-8 rounded-3xl border border-white/10 bg-[#081225]/80 p-4 text-left shadow-xl backdrop-blur sm:p-5">
            <label htmlFor="quick-experience" className="text-base font-medium text-white">2026年、どんな経験があった？</label>
            <textarea
              id="quick-experience"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={5}
              placeholder="思いつくまま書いてください。短い一文でも大丈夫です。"
              className="mt-3 min-h-36 w-full resize-y rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-base leading-relaxed text-white placeholder:text-slate-500 focus:border-sky-300/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            />
            <div className="mt-4"><PhotoPicker photo={photo} onChange={setPhoto} compact /></div>
            {message && <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-300">{message}</p>}
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button onClick={saveQuick} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-400"><Save size={16} /> その場で保存</button>
              <button onClick={() => props.onGoExperience('free-text')} className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-100 ring-1 ring-white/10 transition hover:bg-white/10"><Plus size={16} /> 詳しく記録する</button>
              <button
                onClick={() => {
                  if (props.onLoadSamples()) {
                    setMessage('固定サンプル6件を入れました。発見画面へ進みます。');
                    props.onGoAnalysis();
                  } else {
                    setMessage('保存容量が足りないため、サンプルを入れられませんでした。');
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-400/10 px-4 py-2.5 text-sm text-violet-100 ring-1 ring-violet-300/25 transition hover:bg-violet-400/20"
              >
                <Sparkles size={16} /> サンプルで1分デモ
              </button>
            </div>
            <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="入力方式を選んで記録">
              {RECORD_MODES.map((item) => (
                <button
                  key={item.id}
                  onClick={() => props.onGoExperience(item.id)}
                  className="flex items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left transition hover:border-sky-300/40 hover:bg-sky-400/10"
                >
                  <item.icon size={18} className="shrink-0 text-sky-300" />
                  <span>
                    <span className="block text-sm font-medium text-white">{item.label}</span>
                    <span className="block text-[11px] text-slate-400">{item.description}</span>
                  </span>
                </button>
              ))}
            </div>
            <ol className="mt-5 grid gap-2 text-xs text-slate-400 sm:grid-cols-4" aria-label="デモの流れ">
              {['1. サンプルを入れる', '2. 分析を実行', '3. 発見の根拠を見る', '4. アイデアを選ぶ'].map((step) => (
                <li key={step} className="rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-white/5">{step}</li>
              ))}
            </ol>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <span>経験 {experiences.length}件</span><span>分析済み {analyzedCount}件</span>
            <span>発見 {result?.discoveries.length ?? 0}件</span><span>アイデア {result?.ideas.length ?? 0}件</span>
          </div>
        </div>
      </section>

      <section className="relative mt-6 grid gap-5 xl:grid-cols-[1.25fr_1fr_1fr]">
        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-medium text-white"><BookOpen size={16} className="text-sky-300" /> 最近の経験</h2>
            <button onClick={props.onGoLibrary} className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-sky-200">一覧を見る <ArrowRight size={14} /></button>
          </div>
          {recent.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {recent.map((experience) => (
                <button key={experience.id} onClick={props.onGoLibrary} className="overflow-hidden rounded-2xl border border-white/5 bg-[#0d1730] text-left transition hover:border-sky-300/30">
                  {experience.photo && <img src={experience.photo.dataUrl} alt="" className="h-28 w-full object-cover" />}
                  <div className="p-4">
                    <p className="line-clamp-2 text-sm font-medium leading-relaxed text-white">{experienceTitle(experience)}</p>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-400">{experience.body || experience.photo?.description || '写真の記録'}</p>
                    <p className="mt-3 text-[11px] text-slate-500">{formatDate(experience.date)}{experienceCategories(experience).length > 0 && ` ・ ${experienceCategories(experience).join('、')}`}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-white/10 p-6 text-sm leading-relaxed text-slate-500">まだ経験がありません。上の欄に一文だけ書くか、サンプルで試してください。</p>
          )}
        </article>

        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white"><TrendingUp size={16} className="text-cyan-300" /> 発見した傾向</h2>
          {latestDiscovery ? (
            <><h3 className="mt-4 text-base font-medium leading-relaxed text-white">{latestDiscovery.title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">{latestDiscovery.description}</p></>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-slate-500">経験を集めて分析すると、共通点や意外なつながりがここに現れます。</p>
          )}
          <button onClick={props.onGoAnalysis} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-400/10 px-4 py-2.5 text-sm text-cyan-100 ring-1 ring-cyan-300/25 transition hover:bg-cyan-400/20"><Search size={16} /> 発見する</button>
        </article>

        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white"><Lightbulb size={16} className="text-amber-300" /> 最新アイデア</h2>
          {latestIdea ? (
            <><h3 className="mt-4 text-base font-medium leading-relaxed text-white">{latestIdea.title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">{latestIdea.summary}</p><p className="mt-4 rounded-xl bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100 ring-1 ring-amber-300/15">次に試せる行動：{latestIdea.firstStep}</p></>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-slate-500">分析が終わると、経験をつなげた新しい挑戦の案が表示されます。</p>
          )}
          <button onClick={props.onGoIdeas} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100 ring-1 ring-amber-300/25 transition hover:bg-amber-400/20">アイデアを見る <ArrowRight size={16} /></button>
        </article>
      </section>

      {experiences.length > 0 && (
        <SignalOverview experiences={experiences} signals={signals} compact />
      )}
    </div>
  );
}
