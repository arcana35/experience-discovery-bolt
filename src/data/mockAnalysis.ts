import type {
  AnalysisResult,
  AdaptationComparison,
  Experience,
} from '@/types/analysis';

/**
 * モック分析データ。
 * Adaption Responses API に差し替える際は services/analysisService.ts を変更し、
 * このファイルはフォールバック用として残す。
 *
 * モックは「経験の本文・カテゴリからキーワードを拾い、本当にあった経験を根拠にする」
 * ことで、実際のAPIに近い挙動をするようにしている。
 */

function pickKeyword(
  text: string,
  keywords: string[],
): string | undefined {
  return keywords.find((k) => text.includes(k));
}

const CATEGORY_LABEL: Record<string, string> = {
  仕事: '仕事',
  学び: '学び',
  趣味: '趣味',
  人間関係: '人間関係',
  挑戦: '挑戦',
  旅: '旅',
  イベント: 'イベント',
  その他: 'その他',
};

export function buildMockAnalysis(experiences: Experience[]): AnalysisResult {
  const analyzedAt = new Date().toISOString();
  if (experiences.length === 0) {
    return {
      discoveries: [],
      ideas: [],
      analyzedAt,
      source: 'mock',
    };
  }

  const allText = experiences
    .map((e) => `${e.title} ${e.body} ${e.category ?? ''}`)
    .join(' / ');

  const discoveries: AnalysisResult['discoveries'] = [];
  const ideas: AnalysisResult['ideas'] = [];

  // --- 興味 ---
  const interestKeywords: Array<{ word: string; label: string }> = [
    { word: '作', label: 'ものづくり・制作' },
    { word: '開発', label: 'ものづくり・制作' },
    { word: 'デザイン', label: 'デザイン・表現' },
    { word: '旅', label: '知らない環境に飛び込むこと' },
    { word: '読書', label: '本や人の考えを巡らせること' },
  ];
  const hitInterest = interestKeywords.find((k) => allText.includes(k.word));
  if (hitInterest) {
    const evidence = experiences
      .filter(
        (e) =>
          `${e.title}${e.body}`.includes(hitInterest.word) ||
          e.category === '趣味' ||
          e.category === '学び',
      )
      .slice(0, 3)
      .map((e) => e.id);
    if (evidence.length > 0) {
      discoveries.push({
        id: 'd-interest',
        kind: 'interest',
        title: `「${hitInterest.label}」への興味が複数の経験から浮かび上がる`,
        description: `異なる場面で「${hitInterest.label}」に関わる行動を自発的に選んでいる可能性があります。これは性格ではなく、2025年の行動から読み取れる仮説です。`,
        evidenceExperienceIds: evidence,
      });
    }
  }

  // --- 強み ---
  const strengthKeywords: Array<{ word: string; label: string }> = [
    { word: '整理', label: '情報を形にする力' },
    { word: 'マニュアル', label: '情報を形にする力' },
    { word: '企画', label: 'ゼロから動かす力' },
    { word: '作り直', label: '反応を見て改善する力' },
    { word: '改善', label: '反応を見て改善する力' },
  ];
  const hitStrength = strengthKeywords.find((k) => allText.includes(k.word));
  if (hitStrength) {
    const evidence = experiences
      .filter((e) => `${e.title}${e.body}`.includes(hitStrength.word))
      .slice(0, 3)
      .map((e) => e.id);
    if (evidence.length > 0) {
      discoveries.push({
        id: 'd-strength',
        kind: 'strength',
        title: `「${hitStrength.label}」が発揮された場面が複数ある`,
        description: `複数の経験で「${hitStrength.label}」に関わる描写が見つかりました。得意・不得意の断定ではなく、今後の選択肢を広げるための仮説として受け取ってください。`,
        evidenceExperienceIds: evidence,
      });
    }
  }

  // --- 行動傾向 ---
  const behaviorKeywords = ['一人', '自分から', '始め', '独学'];
  const hitBehavior = behaviorKeywords.find((k) => allText.includes(k));
  if (hitBehavior) {
    const evidence = experiences
      .filter((e) => `${e.title}${e.body}`.includes(hitBehavior))
      .slice(0, 3)
      .map((e) => e.id);
    if (evidence.length > 0) {
      discoveries.push({
        id: 'd-behavior',
        kind: 'behavior',
        title: '他の誰かが用意した枠ではなく、自分から場を作る行動が目立つ',
        description:
          '待つのではなく動き出した経験が複数あります。これは特定の場面だけで起きた偶然かもしれません。過去の仮説として見てください。',
        evidenceExperienceIds: evidence,
      });
    }
  }

  // --- 変化 ---
  const changeKeywords = ['気づいた', '好きだと', '変わ', '作り直'];
  const hitChange = changeKeywords.find((k) => allText.includes(k));
  if (hitChange) {
    const evidence = experiences
      .filter((e) => `${e.title}${e.body}`.includes(hitChange))
      .slice(0, 3)
      .map((e) => e.id);
    if (evidence.length > 0) {
      discoveries.push({
        id: 'd-change',
        kind: 'change',
        title: '期間を通して「やり方」より「見方」が変わった経験がある',
        description:
          '途中で解釈ややり方を変えた経験が見つかります。当初の計画通りに進めなくても結果が残っていること自体が、次の挑戦の材料になるかもしれません。',
        evidenceExperienceIds: evidence,
      });
    }
  }

  // --- 矛盾 ---
  const hasSolo = experiences.some((e) =>
    `${e.title}${e.body}`.match(/一人|独学|自分で/),
  );
  const hasGroup = experiences.some(
    (e) =>
      e.category === '人間関係' ||
      `${e.title}${e.body}`.match(/一緒|相談|友達|友人|実行委員|読書会/),
  );
  if (hasSolo && hasGroup) {
    const evidence = experiences
      .filter(
        (e) =>
          `${e.title}${e.body}`.match(/一人|独学|自分で/) ||
          e.category === '人間関係' ||
          `${e.title}${e.body}`.match(/一緒|相談|友達|友人|実行委員|読書会/),
      )
      .slice(0, 3)
      .map((e) => e.id);
    discoveries.push({
      id: 'd-contradiction',
      kind: 'contradiction',
      title: '「一人で深める時間」と「誰かと広がる時間」の両方が大切になっている',
      description:
        '一人で集中した経験と、人と関わった経験がどちらも見つかります。矛盾ではなく、切り替えられている可能性があります。ここは確定ではなく仮説です。',
      evidenceExperienceIds: evidence,
    });
  }

  // --- アイデア ---
  const peopleEvidence = experiences
    .filter(
      (e) =>
        e.category === '人間関係' ||
        `${e.title}${e.body}`.match(/相談|友達|友人|悩み/),
    )
    .slice(0, 3);
  const makeEvidence = experiences
    .filter((e) => `${e.title}${e.body}`.match(/作|開発|アプリ|企画/))
    .slice(0, 3);

  if (makeEvidence.length > 0) {
    ideas.push({
      title: '「最初の一歩」を可視化する小さなツールを作る',
      summary:
        '経験の中で「行動の壁を小さくした」「作り直して改善した」という流れが複数あります。誰かが次の一歩を踏み出すための、小さくて完成度の低いツールを2026年に作ってみてはどうでしょうか。',
      reason:
        'ゼロから作った経験と、反応を見て改善した経験が噛み合うと、小さなものが短期間で形になる状態になりやすい。',
      firstStep:
        '来週、身近な人の「やりたいのにできていないこと」を3つ聞いて、そのうち1つを30分で作れる形に書き出す。',
      relatedDiscoveryIds: discoveries
        .filter((d) => d.kind === 'strength' || d.kind === 'interest')
        .map((d) => d.id!)
        .filter(Boolean),
    });
  }

  if (peopleEvidence.length > 0) {
    ideas.push({
      title: '「意見が言いにくい場」を対象にした小さな読書会・ワークショップ',
      summary:
        '匿名アンケートや友人との対話、読書会など、意見を引き出す場づくりの経験がつながります。既存のフォーマットを使わず、自分流の「意見を言いやすい場」を1回だけ開いてみてはどうでしょうか。',
      reason:
        '人との関わり方と、自分から場を始めた経験が重なっており、開催そのものより「参加者の反応を変える」ことに挑戦しやすい。',
      firstStep:
        '次の読書会や食事会で「今日は結論を出さずに意見だけ言う時間」を10分だけ設けてみる。',
      relatedDiscoveryIds: discoveries
        .filter((d) => d.kind === 'behavior' || d.kind === 'interest')
        .map((d) => d.id!)
        .filter(Boolean),
    });
  }

  // --- 汎用フォールバック（キーワードが少ない場合でも最低1件） ---
  if (ideas.length === 0) {
    const first = experiences[0];
    ideas.push({
      title: '普段の経験と逆の立場を1回だけ経験してみる',
      summary: `${first.title}と逆の立場（教える側↔教わる側、開催する側↔参加する側）を1回だけ試すと、これまでの経験の見方が変わる可能性があります。`,
      reason:
        '経験を違う角度から眺めると、共通点や意外なつながりが見えやすくなるため。あくまで仮説です。',
      firstStep: `今月中に、${first.title}に関係する人の立場を1回だけ体験してみる予定を入れる。`,
      relatedDiscoveryIds: discoveries.map((d) => d.id!),
    });
  }
  if (discoveries.length === 0) {
    discoveries.push({
      id: 'd-general',
      kind: 'behavior',
      title: '記録された経験すべてに共通する流れを確かめる余地がある',
      description:
        '今回のモック分析では強い共通点を見つけられませんでした。経験をもう1〜2件追加すると、つながりが見えてくる可能性があります。',
      evidenceExperienceIds: experiences.slice(0, 3).map((e) => e.id),
    });
  }

  return {
    discoveries,
    ideas,
    analyzedAt,
    source: 'mock',
  };
}

/** Adaptation Comparison 画面用のモック比較データ */
export function buildMockComparison(): AdaptationComparison {
  return {
    original:
      'あなたは挑戦好きで、人を引っ張るリーダータイプです。これからも積極的に新しいことを始めていくと良いでしょう。',
    improved:
      '2025年の経験の中で、あなたは「枠が用意されるのを待つ」より「小さくても自分から場を作る」行動を3回選んでいます（※仮説）。2026年も、最初の一歩が小さくて済む場を選ぶほど動きやすいかもしれません。たとえば、来月中に1回だけ主催側に回ってみるのはどうでしょう。',
    improvements: [
      '性格の断定（リーダータイプ）を、経験に基づく仮説（※仮説の注記つき）に置き換えた',
      '根拠となる経験（3件）とつながりを明示した',
      '「これからも」のような一般論を、時期と行動が具体な提案に変えた',
      '最初の一歩として、今できる小さな行動を1つに絞った',
    ],
    evaluation: [
      { label: '具体性', score: 88 },
      { label: '根拠の明確さ', score: 92 },
      { label: '押し付けがましさの少なさ', score: 85 },
      { label: '行動につなげやすさ', score: 90 },
    ],
  };
}
