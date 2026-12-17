import type {
  AdaptationComparison,
  AnalysisResult,
  AnalysisSignals,
  Discovery,
  Experience,
  Idea,
  DiscoveryFeedbackSummary,
  IdeaPreferenceProfile,
} from '@/types/analysis';
import { applyPreferencesToIdeas } from '@/lib/ideaPreferences';
import { experienceText, experienceTitle } from '@/lib/experienceUtils';
import {
  attachSignalsToDiscoveries,
  buildAnalysisSignals,
} from '@/lib/analysisSignals';

/**
 * デモ用のモック分析。
 * 入力された経験だけを根拠にし、性格や能力を断定しない。
 * Adaption Responses API へ差し替える際は services/analysisService.ts を変更する。
 */

function matching(experiences: Experience[], pattern: RegExp): Experience[] {
  return experiences.filter((experience) =>
    pattern.test(experienceText(experience)),
  );
}

function ids(experiences: Experience[], limit = 3): string[] {
  return [...new Set(experiences.map((experience) => experience.id))].slice(0, limit);
}

function confidence(evidenceCount: number): Discovery['confidence'] {
  // デモ分析の言葉一致だけで「高」は付けない。2件以下は弱い仮説として扱う。
  return evidenceCount >= 3 ? '中' : '低';
}

export function buildMockAnalysis(
  experiences: Experience[],
  preparedSignals?: AnalysisSignals,
  preferenceProfile?: IdeaPreferenceProfile,
  discoveryFeedback?: DiscoveryFeedbackSummary,
): AnalysisResult {
  const analyzedAt = new Date().toISOString();
  const signals = preparedSignals ?? buildAnalysisSignals(experiences);
  if (experiences.length === 0) {
    return {
      discoveries: [],
      ideas: [],
      analyzedAt,
      source: 'mock',
      inputExperienceIds: [],
      signals,
    };
  }

  const discoveries: Discovery[] = [];
  const addDiscovery = (discovery: Discovery) => {
    if (discovery.evidenceExperienceIds.length > 0) discoveries.push(discovery);
  };

  const interestEvidence = matching(
    experiences,
    /作|開発|デザイン|写真|読書|旅|学|技術|創作|アプリ/,
  );
  addDiscovery({
    id: 'd-interest',
    kind: 'interest',
    title: '作ることや知らない世界へ触れることへの興味が見える',
    description:
      '複数の経験で、制作・学習・探索に関わる行動が選ばれている可能性があります。性格の断定ではなく、記録された行動からの仮説です。',
    reason: '制作、学習、旅、写真など、興味の手がかりになる言葉を含む経験を根拠にしました。',
    evidenceExperienceIds: ids(interestEvidence),
    confidence: confidence(interestEvidence.length),
    discoveredAt: analyzedAt,
  });

  const behaviorEvidence = matching(
    experiences,
    /自分から|始め|独学|企画|作り直|改善|整理|挑戦/,
  );
  addDiscovery({
    id: 'd-behavior',
    kind: 'behavior',
    title: '待つより、小さく始めて直していく行動が目立つ',
    description:
      '自分から始めたり、反応を見て作り直したりした経験があります。場面によっては偶然の可能性もあるため、仮説として見てください。',
    reason: '開始、改善、整理、挑戦に触れた経験を根拠にしました。',
    evidenceExperienceIds: ids(behaviorEvidence),
    confidence: confidence(behaviorEvidence.length),
    discoveredAt: analyzedAt,
  });

  const motivationEvidence = matching(
    experiences,
    /嬉し|楽し|好き|役に立|相談|友達|友人|一緒|協力|意見/,
  );
  addDiscovery({
    id: 'd-motivation',
    kind: 'motivation',
    title: '人の反応や対話が、続ける力になっている可能性がある',
    description:
      '楽しさや嬉しさ、誰かとの関わりが書かれた経験があります。本人が明示していない動機は断定せず、次回確かめる材料として扱います。',
    reason: '感情や人との関わりに触れた経験を根拠にしました。',
    evidenceExperienceIds: ids(motivationEvidence),
    confidence: confidence(motivationEvidence.length),
    discoveredAt: analyzedAt,
  });

  const sorted = [...experiences].sort((a, b) =>
    (a.date ?? a.createdAt).localeCompare(b.date ?? b.createdAt),
  );
  const growthEvidence = matching(
    experiences,
    /気づ|変わ|作り直|改善|最初は|その後|できるよう/,
  );
  if (sorted.length >= 2 && growthEvidence.length > 0) {
    addDiscovery({
      id: 'd-growth',
      kind: 'growth',
      title: 'やり方や見方を途中で変えた経験がある',
      description:
        '当初の進め方に固執せず、途中で解釈や方法を変えた記録があります。成長の断定ではなく、変化の兆候として見てください。',
      reason: '気づき、変更、改善に触れた経験と時系列を根拠にしました。',
      evidenceExperienceIds: ids(growthEvidence),
      confidence: confidence(growthEvidence.length),
      discoveredAt: analyzedAt,
    });
  }

  const soloEvidence = matching(experiences, /一人|独学|自分で/);
  const groupEvidence = matching(
    experiences,
    /一緒|相談|友達|友人|協力|読書会|実行委員/,
  );
  if (soloEvidence.length > 0 && groupEvidence.length > 0) {
    addDiscovery({
      id: 'd-hidden',
      kind: 'hidden',
      title: '一人で深める時間と、誰かと広げる時間をつないでいる',
      description:
        '一人で取り組んだ経験と、人と関わった経験の両方があります。どちらか一方ではなく、切り替えながら可能性を広げている仮説です。',
      reason: '単独の経験と共同の経験が別々に記録されていることを根拠にしました。',
      evidenceExperienceIds: ids([...soloEvidence, ...groupEvidence], 4),
      confidence: '中',
      discoveredAt: analyzedAt,
    });
    addDiscovery({
      id: 'd-contradiction',
      kind: 'contradiction',
      title: '「一人で集中したい」と「人と関わりたい」が両立している',
      description:
        '矛盾に見える二つの傾向が記録されています。どちらが本当か決めるのではなく、場面ごとの使い分けとして眺める材料です。',
      reason: '単独と共同、両方の経験を根拠と反対側の根拠として示しました。',
      evidenceExperienceIds: ids(soloEvidence),
      counterEvidenceExperienceIds: ids(
        groupEvidence.filter((experience) => !soloEvidence.some((solo) => solo.id === experience.id)),
      ),
      confidence: '中',
      discoveredAt: analyzedAt,
    });
  }

  if (discoveries.length === 0) {
    addDiscovery({
      id: 'd-general',
      kind: 'hidden',
      title: '共通点を見つけるには、もう少し経験の材料が必要',
      description:
        '今回のデモ分析では強い共通点を見つけられませんでした。経験をもう1〜2件追加すると、つながりが見えてくる可能性があります。',
      reason: '根拠が不足しているため、無理に傾向を断定していません。',
      evidenceExperienceIds: ids(experiences),
      confidence: '低',
      discoveredAt: analyzedAt,
    });
  }

  const first = experiences[0];
  const makeEvidence = matching(experiences, /作|開発|アプリ|企画|整理/);
  const peopleEvidence = matching(
    experiences,
    /相談|友達|友人|協力|読書会|意見/,
  );
  const exploreEvidence = matching(experiences, /旅|写真|新しい|挑戦|学/);
  const relatedFor = (...wanted: string[]) =>
    discoveries
      .filter((discovery) => discovery.id && wanted.includes(discovery.id))
      .map((discovery) => discovery.id as string);

  const ideas: Idea[] = [
    {
      id: 'idea-practical',
      direction: 'practical',
      title: '身近な困りごとを小さな道具にしてみる',
      summary:
        'これまで作ったり整理したりした経験を活かし、身近な人の小さな困りごとを30分で試せる形にします。',
      reason: '制作や改善の経験を、すぐ試せる行動へつなげる案です。',
      firstStep: '身近な人に「面倒だと感じていること」を3つ聞き、1つだけ紙に描いてみる。',
      difficulty: '易しい',
      evidenceExperienceIds: ids(makeEvidence.length ? makeEvidence : [first]),
      featureLabels: ['小さく始める', '反応を見て直す'],
      relatedDiscoveryIds: relatedFor('d-interest', 'd-behavior'),
    },
    {
      id: 'idea-exploratory',
      direction: 'exploratory',
      title: '意見を言いやすい小さな場を一度開いてみる',
      summary:
        '対話や協力の経験を材料に、結論を急がず意見だけを出し合う短い場を試します。',
      reason: '人との関わりが記録されているため、新しい分野として場づくりを試す案です。',
      firstStep: '次の集まりで、10分だけ「結論を出さずに意見を言う時間」を設けてみる。',
      difficulty: '普通',
      evidenceExperienceIds: ids(peopleEvidence.length ? peopleEvidence : [first]),
      featureLabels: ['対話', '場づくり'],
      relatedDiscoveryIds: relatedFor('d-motivation', 'd-hidden'),
    },
    {
      id: 'idea-unexpected',
      direction: 'unexpected',
      title: `「${experienceTitle(first)}」と逆の立場を一度経験してみる`,
      summary:
        '教える側と教わる側、開く側と参加する側など、普段と逆の立場を一度だけ試し、経験の見方を変えます。',
      reason: '一見関係のない立場を組み合わせると、隠れた共通点が見えやすくなるためです。',
      firstStep: '今月中に、逆の立場を体験できる予定を1つ入れる。',
      difficulty: '普通',
      evidenceExperienceIds: ids(exploreEvidence.length ? exploreEvidence : [first]),
      featureLabels: ['視点の切り替え', '意外な組み合わせ'],
      relatedDiscoveryIds: relatedFor('d-contradiction', 'd-growth', 'd-hidden'),
    },
  ];

  // 前回「当てはまる」を前へ、「当てはまらない」は弱い仮説として後ろへ回す。
  const feedbackRank = (discovery: Discovery) => {
    if (!discoveryFeedback) return 1;
    if (discoveryFeedback.fits.includes(discovery.title)) return 0;
    if (discoveryFeedback.doesNotFit.includes(discovery.title)) return 3;
    if (discoveryFeedback.slightlyOff.includes(discovery.title)) return 2;
    return 1;
  };
  const orderedDiscoveries = discoveries
    .map((discovery) => {
      if (discoveryFeedback?.doesNotFit.includes(discovery.title)) {
        return {
          ...discovery,
          confidence: '低' as const,
          uncertainty:
            '前回「当てはまらない」と反応された仮説です。新しい根拠が増えるまでは弱く扱います。',
        };
      }
      if (discoveryFeedback?.slightlyOff.includes(discovery.title)) {
        return {
          ...discovery,
          uncertainty:
            '前回「少し違う」と反応された仮説です。合っている部分と違う部分を分けて見てください。',
        };
      }
      return discovery;
    })
    .sort((a, b) => feedbackRank(a) - feedbackRank(b));

  return {
    discoveries: attachSignalsToDiscoveries(orderedDiscoveries, experiences, signals),
    ideas: preferenceProfile
      ? applyPreferencesToIdeas(ideas, preferenceProfile)
      : ideas,
    analyzedAt,
    source: 'mock',
    inputExperienceIds: experiences.map((experience) => experience.id),
    signals,
  };
}

export function buildMockComparison(): AdaptationComparison {
  return {
    original:
      'あなたは挑戦好きで、人を引っ張るリーダータイプです。これからも積極的に新しいことを始めていくと良いでしょう。',
    improved:
      '記録された経験では、枠が用意されるのを待つより、小さくても自分から場を作る行動が複数見られます（仮説）。次も、最初の一歩が小さくて済む場を選ぶと動きやすいかもしれません。',
    improvements: [
      '性格の断定を、経験に基づく仮説へ置き換えた',
      '根拠となる経験とのつながりを示した',
      '一般論を、具体的な次の一歩へ変えた',
      '押し付けにならない言い方にした',
    ],
    evaluation: [
      { label: '根拠との整合性', score: 92 },
      { label: '具体性', score: 88 },
      { label: '新規性', score: 76 },
      { label: '分析の一貫性', score: 86 },
      { label: 'アイデアの実用性', score: 90 },
    ],
  };
}
