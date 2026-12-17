import type { Experience } from '@/types/analysis';
import type {
  IdeaLinkModelResponse,
  IdeaLinkReasonLabel,
  IdeaLinkResult,
  PastIdea,
} from '@/types/ideaLink';
import { confidenceLevelFromPercent } from '@/types/ideaLink';
import { PAST_IDEAS } from '@/data/ideaLinkSamples';
import { formatModelOutput } from '@/lib/formatModelOutput';
import { experienceText } from '@/lib/experienceUtils';

/**
 * 「昔のアイデアとのリンク」分析サービス層。
 *
 * analyzeExperienceIdeaLinks が画面から呼ぶ窓口。実際のモデル呼び出しは
 * callIdeaLinkModel に切り出してあり、将来ここだけを実APIへ差し替える。
 */

/** 体験本文から、昔のアイデアごとの関係を決める（モックの判定ルール） */
function relationFor(
  experience: Experience,
  pastIdea: PastIdea,
): {
  related: boolean;
  reasonLabel?: IdeaLinkReasonLabel;
  reason?: string;
} {
  const text = experienceText(experience);

  switch (pastIdea.id) {
    case 'I1': {
      // 教える・伝える・勉強を支える体験とつながる
      if (!/教え|説明|伝え|数学|分かりやす|勉強/.test(text)) return { related: false };
      return {
        related: true,
        reasonLabel: '共通する傾向',
        reason:
          '「分かりやすく人に教える・伝える」という同じ行動が、昔のアイデアI1とこの体験の両方に表れています。',
      };
    }
    case 'I2': {
      // 近所・手作り・喜ばれる体験は「共通する傾向」、街中の温かいやりとりは「状況」
      if (/近所|配った?|野菜|手作り|喜ばれ/.test(text)) {
        return {
          related: true,
          reasonLabel: '共通する傾向',
          reason:
            '「手作りのものを人に渡して喜んでもらう」という流れが、昔のアイデアI2と重なっています。',
        };
      }
      if (/パン屋|店員|駅前|通りがかり|直してくれ/.test(text)) {
        return {
          related: true,
          reasonLabel: '状況',
          reason:
            '「ご近所・街中の人との小さなやりとりで温かい気持ちになった」という状況が、昔のアイデアI2と似ています。',
        };
      }
      return { related: false };
    }
    case 'I3': {
      // 星・宇宙・記録して振り返る体験とつながる
      if (!/星|星座|宇宙|記録|ノート|書き留め|見返し/.test(text)) return { related: false };
      return {
        related: true,
        reasonLabel: '価値観',
        reason:
          '「見たものや感じたことを記録して、あとで振り返りたい」という価値観が、昔のアイデアI3と通じています。',
      };
    }
    default:
      return { related: false };
  }
}

/** 体験から新しいアイデアを作る（モックの生成ルール） */
function newIdeaFor(experience: Experience): {
  title: string;
  description: string;
  tags: string[];
} {
  const text = experienceText(experience);
  if (/教え|数学|説明/.test(text)) {
    return {
      title: '友達同士で教え合う小さな勉強会を、教えた内容を記録するノートとセットで開く',
      description:
        '週1回、友達と教え合う小さな勉強会を開きます。自分が教えた内容やうまく伝わった説明をノートに記録すれば、I1の「分かりやすく伝える工夫」とI3の「記録して振り返る」を両方試せます。',
      tags: ['教える', '友達', '記録'],
    };
  }
  if (/野菜|配って|近所/.test(text)) {
    return {
      title: '野菜のおすそ分けに、食べ方メモを1枚添える',
      description:
        '畑の野菜を配るとき、簡単な食べ方やレシピを手書きのメモにして添えます。「手作りのものを渡して喜んでもらう」流れを小さく続けられます。',
      tags: ['近所', '手作り', '喜ばれる'],
    };
  }
  if (/星|星座|宇宙/.test(text)) {
    return {
      title: '今日見えた星を1行で書き留める「星空ログ」を続けてみる',
      description:
        '星空ノートアプリの最初の一歩として、見えた星とその日の空の様子を1行だけ書き留める習慣を試します。記録がたまると振り返りが楽しくなります。',
      tags: ['星空', '記録', '観察'],
    };
  }
  if (/パン屋|店員/.test(text)) {
    return {
      title: '通り慣れたお店の人との小さな会話を1つ増やしてみる',
      description:
        'いつものお店で「いつものください」の代わりに、おすすめをひとつ聞いてみます。ご近所とのつながりを小さな習慣として楽しむ案です。',
      tags: ['近所', '日常', '喜ばれる'],
    };
  }
  if (/スマホ|30分/.test(text)) {
    return {
      title: 'スマホを置いて集中した時間を記録して、目標と比べてみる',
      description:
        '集中できた時間をノートに書き留め、「記録して振り返る」仕組みで自分の変化を見られるようにする案です。',
      tags: ['記録', '挑戦'],
    };
  }
  if (/写真|見返し/.test(text)) {
    return {
      title: '昔の写真を選んで、その日の思い出を1行書き添えて保存する',
      description:
        '見返した写真の中から1枚を選び、思い出を1行で書き添えて残します。記録して振り返る楽しさを小さく試す案です。',
      tags: ['記録', '振り返り'],
    };
  }
  if (/チェーン|直してくれ/.test(text)) {
    return {
      title: '困っている人を見かけたら声をかける「小さな助っ人メモ」',
      description:
        '助けてもらった経験を思い出して、自分からも小さな手助けができたときをメモに残す案です。ご近所とのつながりにもつながるかもしれません。',
      tags: ['近所', '手作り'],
    };
  }
  if (/図書室|本を一気に|宇宙の本/.test(text)) {
    return {
      title: '読んだ本の気になる点を「調べてみたいリスト」に書き足す',
      description:
        '図書室で読んだ宇宙の本から、もっと知りたいことをリストにして残します。記録・観察を大切にする案です。',
      tags: ['記録', '観察'],
    };
  }
  return {
    title: '今日の体験を1行で書き留める小さな記録ノート',
    description:
      '今日の体験を1行でノートに書き留め、あとで振り返って次に試したいことを考える小さな習慣の案です。',
    tags: ['記録'],
  };
}

/**
 * モックの生テキスト。見出しのゆれ（【】・番号・「体験から見えたこと」等）と
 * 簡体字（体验・关系・确信度）をわざと含め、表示前の formatModelOutput で
 * 正式な4見出しと日本語表記へ吸収されることを示す。
 */
function mockRawText(
  experience: Experience,
  relations: IdeaLinkModelResponse['relations'],
): string {
  const related = relations.filter((relation) => relation.related);
  const lines: string[] = [
    '## 【1. 体验から見えたこと】',
    `「${experience.title}」という体験からは、小さなやりとりの中で楽しさや発見を大切にしている傾向が見えるかもしれません。`,
  ];
  if (related.length) {
    lines.push(
      `また、${related.map((relation) => relation.pastIdeaId).join('と')}という昔のアイデアと、行動や価値観の一部がつながっているようです。`,
    );
  } else {
    lines.push('ただ、今回の体験だけでは昔のアイデアとの明確なつながりは見えませんでした。');
  }

  lines.push('### 過去のアイデアとの关系');
  for (const relation of relations.filter((item) => item.related)) {
    lines.push(
      `- ${relation.pastIdeaId}（${relation.reasonLabel}）: ${relation.reason}`,
    );
  }
  for (const relation of relations.filter((item) => !item.related)) {
    lines.push(`- ${relation.pastIdeaId}: 関係なし`);
  }

  lines.push('【新しいアイデア（提案）】');
  lines.push('体験をふくらませた小さな挑戦の案です。上の新しいアイデアの説明と合わせて読んでください。');
  lines.push('# 确信度');
  lines.push('体験が少ないため、結果は仮説として読んでください。');
  return lines.join('\n');
}

/**
 * モデル呼び出し部分。今はモック応答を返す。
 *
 * 【差し替え箇所】本物のモデルAPI（例: Adaption Responses API）に接続する際は、
 * この関数の中身を fetch 呼び出しに置き換え、応答JSONを
 * IdeaLinkModelResponse の形へ整えて返してください。引数・戻り値の形を
 * 保てば、呼び出し側（analyzeExperienceIdeaLinks）は無変更で動きます。
 */
async function callIdeaLinkModel(
  experience: Experience,
  pastIdeas: PastIdea[],
): Promise<IdeaLinkModelResponse> {
  // 実API差し替えまでのモック。体感のため最小限の待ち時間を入れる
  await new Promise((resolve) => setTimeout(resolve, 600));

  const relations = pastIdeas.map((pastIdea) => ({
    pastIdeaId: pastIdea.id,
    ...relationFor(experience, pastIdea),
  }));

  const hasPrimary = relations.some((relation) => relation.related);
  const relatedCount = relations.filter((relation) => relation.related).length;
  // 関係ありの数が多いほど確信度を上げる（モック用の決定的な計算）
  const confidencePercent = hasPrimary
    ? Math.min(85, 55 + relatedCount * 15)
    : 25;

  return {
    rawText: mockRawText(experience, relations),
    newIdea: newIdeaFor(experience),
    relations,
    confidencePercent,
    uncertainty: hasPrimary
      ? '今回の判断は1件の体験とサンプル3件のアイデアだけをもとにしています。体験が増えると、関係の強さや別のつながりが変わるかもしれません。'
      : '体験が少なく、昔のアイデアとの明確なつながりが見つかりませんでした。別の体験を選ぶか、体験を増やすと結果が変わる可能性があります。',
  };
}

/**
 * 画面から呼ぶ分析の窓口。
 * モデル応答の rawText は表示前に formatModelOutput で必ず整形し、
 * 整形に失敗した場合は formattedOk=false とともに rawText をそのまま返す。
 */
export async function analyzeExperienceIdeaLinks({
  experience,
  pastIdeas = PAST_IDEAS,
}: {
  experience: Experience;
  pastIdeas?: PastIdea[];
}): Promise<IdeaLinkResult> {
  const response = await callIdeaLinkModel(experience, pastIdeas);
  const sections = formatModelOutput(response.rawText);

  return {
    pastIdeas,
    sourceExperience: experience,
    newIdea: response.newIdea,
    relations: response.relations,
    sections: {
      insight: sections?.['新しい体験から見えたこと'] ?? '',
      relation: sections?.['昔のアイデアとの関係'] ?? '',
      developedIdea: sections?.['発展した新しいアイデア'] ?? '',
      confidence: sections?.['確信度と不確実性'] ?? '',
    },
    confidenceLevel: confidenceLevelFromPercent(response.confidencePercent),
    confidencePercent: response.confidencePercent,
    uncertainty: response.uncertainty,
    analyzedAt: new Date().toISOString(),
    formattedOk: Boolean(sections),
    rawText: sections ? '' : response.rawText,
  };
}
