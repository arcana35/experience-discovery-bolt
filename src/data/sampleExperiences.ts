import type { Experience } from '@/types/analysis';

/**
 * デモ用に固定したサンプル経験。
 * 1分デモで「サンプルを入れる→分析→発見の根拠→アイデア」まで
 * 同じ流れを再現できるよう、ID・日付・評価・回答まで固定する。
 *
 * 意図的に含めている材料:
 * - 作る／直す経験と、人と関わる経験
 * - 一人で深める経験と、誰かと広げる経験
 * - 2026年内の時系列と、感情・評価のばらつき
 */
export function createSampleExperiences(): Experience[] {
  return [
    {
      id: 'sample-1',
      title: '文化祭の企画で、雨天用の代替プランを作った',
      body: 'ゼロから企画を立てて、告知デザインと当日の運営を担当した。雨で中止になりかけたが、屋内レイアウトへ切り替える代替プランを用意していたため実施できた。予定どおりにいかない場面でも、別の形へ組み替えられたのが嬉しかった。',
      date: '2026-11-02',
      categories: ['挑戦', 'イベント'],
      answers: {
        yesNo: { 'new-challenge': 'yes', cooperation: 'yes', 'self-started': 'yes', continue: 'yes' },
        choices: ['問題を解決した', '人と協力した'],
      },
      ratings: { fun: 5, difficulty: 5, retry: 5, initiative: 5 },
      sourceType: 'text',
      createdAt: '2026-11-02T10:00:00.000Z',
    },
    {
      id: 'sample-2',
      title: '意見を言いにくい場のために匿名アンケートアプリを作った',
      body: '友達と「意見が言いにくい場」について話すことが多く、匿名で意見を集める小さなアプリを独学で作った。実際に使ってもらい、反応を見て画面を3回作り直した。作ること自体より、使った人の反応で直していく過程が楽しかった。',
      date: '2026-09-20',
      categories: ['学び', '挑戦'],
      answers: {
        yesNo: { 'new-challenge': 'yes', cooperation: 'yes', 'self-started': 'yes', continue: 'yes' },
        choices: ['何かを作った', '誰かの役に立った'],
      },
      ratings: { fun: 5, difficulty: 4, retry: 5, initiative: 5 },
      sourceType: 'text',
      createdAt: '2026-09-20T10:00:00.000Z',
    },
    {
      id: 'sample-3',
      title: '一人で知らない街を歩き、現地の学生と話した',
      body: '一人で知らない街を旅して、言葉が十分に通じなくても身振りと翻訳アプリで乗り切った。夜市で隣にいた学生グループと一緒に食べ歩きし、自分と違う学生生活の話を聞くのが一番楽しかった。',
      date: '2026-08-12',
      categories: ['旅', '人間関係'],
      answers: {
        yesNo: { 'new-challenge': 'yes', cooperation: 'yes', 'self-started': 'yes', continue: 'yes' },
        choices: ['新しい場所を訪れた', '考え方が変わった'],
      },
      ratings: { fun: 5, difficulty: 3, retry: 5, initiative: 4 },
      sourceType: 'text',
      createdAt: '2026-08-12T10:00:00.000Z',
    },
    {
      id: 'sample-4',
      title: '新人向けマニュアルを図とチェックリストに作り直した',
      body: 'アルバイト先で口頭だけだった手順を図とチェックリストに整理したら、新人が迷う場面が減った。誰も気にしていなかった分かりにくさを可視化できたのが嬉しかった。地味な作業だったが、仕組みを整える感覚は好きかもしれない。',
      date: '2026-07-01',
      categories: ['仕事', '学び'],
      answers: {
        yesNo: { 'new-challenge': 'yes', cooperation: 'yes', 'self-started': 'yes', continue: 'yes' },
        choices: ['問題を解決した', '誰かの役に立った'],
      },
      ratings: { fun: 4, difficulty: 3, retry: 4, initiative: 4 },
      sourceType: 'text',
      createdAt: '2026-07-01T10:00:00.000Z',
    },
    {
      id: 'sample-5',
      title: '友人の悩みを聞き、最初の一歩を一緒に小さくした',
      body: '友人の悩みを深夜に聞いた。「どうすればいいか」を決めるのではなく、「今日やってみる最初の一歩は何か」を一緒に考えるやり方が合っていたらしい。その後も相談してもらうことが増えた。',
      date: '2026-06-15',
      categories: ['人間関係'],
      answers: {
        yesNo: { 'new-challenge': 'no', cooperation: 'yes', 'self-started': 'no', continue: 'yes' },
        choices: ['人と協力した', '誰かの役に立った'],
      },
      ratings: { fun: 4, difficulty: 3, retry: 4, initiative: 3 },
      sourceType: 'text',
      createdAt: '2026-06-15T10:00:00.000Z',
    },
    {
      id: 'sample-6',
      title: '読書会を始めて、違う解釈を聞くのが好きだと気づいた',
      body: '月1回、同じ本を読んだ人で集まる読書会を自分から始めた。最初は怖かったが、自分と違う解釈を聞くのが一番おもしろいと感じた。一人で読む時間と、誰かと話して見方が変わる時間の両方が必要だと気づいた。',
      date: '2026-05-04',
      categories: ['趣味', '人間関係'],
      answers: {
        yesNo: { 'new-challenge': 'yes', cooperation: 'yes', 'self-started': 'yes', continue: 'yes' },
        choices: ['新しい知識を得た', '考え方が変わった'],
      },
      ratings: { fun: 5, difficulty: 2, retry: 5, initiative: 5 },
      sourceType: 'text',
      createdAt: '2026-05-04T10:00:00.000Z',
    },
  ];
}
