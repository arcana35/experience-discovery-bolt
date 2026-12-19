import type { Experience } from '@/types/analysis';
import type {
  IdeaLinkModelResponse,
  IdeaLinkReasonLabel,
  IdeaLinkResult,
  NewIdeaNode,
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
 * callIdeaLinkModel に切り出してあり、サーバー側関数 /api/idea-link 経由で
 * 学習モデル adaption_gemma_3_4b_pt_experience_idea_link_ja_3c5d955f を呼ぶ。
 * APIが未接続・失敗した場合は、デモが止まらないよう既存のモック応答へ
 * フォールバックし、結果の source に 'mock' を入れる。
 */

/** 体験本文から、昔のアイデアごとの関係を決める（モックの判定ルール） */
function relationFor(
  experience: Experience,
  pastIdea: PastIdea,
): { related: boolean; reasonLabel?: IdeaLinkReasonLabel; reason?: string } {
  const text = experienceText(experience);
  switch (pastIdea.id) {
    case 'I1': {
      // 教える・伝える・勉強を支える体験とつながる
      const words = ['教え', '数学', '分かりやす', '説明', '勉強', '先生', '伝える'];
      if (words.some((word) => text.includes(word))) {
        return {
          related: true,
          reasonLabel: '共通する傾向',
          reason:
            '誰かに分かりやすく伝えようとする姿勢が、教え合う会のアイデアと重なります。',
        };
      }
      break;
    }
    case 'I2': {
      // 手作りのものを配る・近所の人を喜ばせる体験とつながる
      const words = ['配', '近所', '畑', '野菜', '手作り', '料理', '喜ば', '渡し'];
      if (words.some((word) => text.includes(word))) {
        return {
          related: true,
          reasonLabel: '価値観',
          reason:
            '身近な人に喜んでもらいたい気持ちが、手作りのものを配るアイデアと重なります。',
        };
      }
      break;
    }
    case 'I3': {
      // 星空・宇宙を観察して記録する体験とつながる
      const words = ['星', '星座', '宇宙', '観察', '記録', '図書'];
      if (words.some((word) => text.includes(word))) {
        return {
          related: true,
          reasonLabel: '共通する傾向',
          reason:
            '星空や宇宙への関心と記録したい気持ちが、星空ノートのアイデアと重なります。',
        };
      }
      break;
    }
    default:
      break;
  }
  // タグの重なりがあれば、弱い関係として拾う
  if (pastIdea.tags.some((tag) => tag && text.includes(tag))) {
    return {
      related: true,
      reasonLabel: '共通する傾向',
      reason: '体験の内容と昔のアイデアのテーマが重なっています。',
    };
  }
  return { related: false };
}

/** 関係の結果から、新しいアイデア（モック）を決める */
function newIdeaFor(
  experience: Experience,
  relations: IdeaLinkModelResponse['relations'],
): NewIdeaNode {
  const relatedIds = new Set(
    relations.filter((relation) => relation.related).map((r) => r.pastIdeaId),
  );
  if (relatedIds.has('I1')) {
    return {
      title: '15分だけの教え合い会',
      description:
        '短い時間で教え合う小さな会を試し、分かりやすく伝える工夫を記録する。',
      tags: ['教える', '友達', '分かりやすさ'],
    };
  }
  if (relatedIds.has('I2')) {
    return {
      title: 'おすそ分けメモ付き配りもの',
      description:
        '手作りのものを渡すときに一言メモを添えて、気持ちも一緒に伝える。',
      tags: ['近所', '手作り', '喜ばれる'],
    };
  }
  if (relatedIds.has('I3')) {
    return {
      title: '星空30秒記録',
      description: '見えた星と感想を30秒だけ記録して、後で振り返れるようにする。',
      tags: ['星空', '記録', '観察'],
    };
  }
  return {
    title: '体験の種まきメモ',
    description: `体験「${experience.title}」を一言メモにして、次の行動の種にする。`,
    tags: ['メモ', '振り返り'],
  };
}

/**
 * モックの生テキスト。整形関数（簡体字置換・見出し吸収）が効くことを示すため、
 * 見出しのゆれと簡体字をあえて含める。
 */
function buildMockRawText(
  experience: Experience,
  pastIdeas: PastIdea[],
  response: Omit<IdeaLinkModelResponse, 'rawText'>,
): string {
  const relationLines = response.relations.map((relation) => {
    const pastIdea = pastIdeas.find((idea) => idea.id === relation.pastIdeaId);
    const title = pastIdea?.title ?? relation.pastIdeaId;
    if (!relation.related) {
      return `- ${relation.pastIdeaId}「${title}」: 关系なし`;
    }
    const label =
      relation.reasonLabel === '共通する傾向'
        ? '共通する倾向'
        : (relation.reasonLabel ?? '共通する傾向');
    return `- ${relation.pastIdeaId}「${title}」: 関係あり（${label}）- ${relation.reason ?? ''}`;
  });
  return [
    '気づき',
    `体験「${experience.title}」から、人との関わりや小さな工夫への関心を发现しました。`,
    '',
    '過去のアイデアとの関係',
    ...relationLines,
    '',
    '新しいアイデア',
    `${response.newIdea.title}：${response.newIdea.description}`,
    '',
    '不確実性',
    `确信度は${response.confidencePercent}%です。${response.uncertainty}`,
  ].join('\n');
}

/** 既存のモック応答を組み立てる（API未接続・失敗時のフォールバック用） */
function buildMockModelResponse(
  experience: Experience,
  pastIdeas: PastIdea[],
): IdeaLinkModelResponse {
  const relations = pastIdeas.map((pastIdea) => ({
    pastIdeaId: pastIdea.id,
    ...relationFor(experience, pastIdea),
  }));
  const newIdea = newIdeaFor(experience, relations);
  const relatedCount = relations.filter((relation) => relation.related).length;
  const confidencePercent =
    relatedCount >= 2 ? 72 : relatedCount === 1 ? 64 : 48;
  const uncertainty =
    '体験の件数が限られるため、関係の強さはまだ不確実です。体験が増えると確信度は変わります。';
  const partial = { newIdea, relations, confidencePercent, uncertainty };
  return { ...partial, rawText: buildMockRawText(experience, pastIdeas, partial) };
}

/** APIへ送る体験（写真など重いデータは含めない） */
function serializeExperience(experience: Experience) {
  return {
    id: experience.id,
    title: experience.title,
    body: experience.body,
    date: experience.date,
    category: experience.category,
  };
}

interface IdeaLinkModelCall {
  rawText: string;
  source: 'model' | 'mock';
  modelName: string | null;
  /** ローカルモックへフォールバックしたときだけ入る構造化済み応答 */
  mockResponse?: IdeaLinkModelResponse;
}

/**
 * モデルを呼ぶ部分。サーバー側関数 /api/idea-link 経由で学習モデルを呼ぶ。
 * APIが未接続・失敗・タイムアウトの場合は既存のモック応答を返す。
 */
async function callIdeaLinkModel(
  experience: Experience,
  experiences: Experience[],
  pastIdeas: PastIdea[],
): Promise<IdeaLinkModelCall> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch('/api/idea-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-nova-client': 'web',
        },
        body: JSON.stringify({
          experience: serializeExperience(experience),
          experiences: experiences.map(serializeExperience),
          pastIdeas,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`idea-link api failed: ${response.status}`);
      }
      const data = (await response.json()) as {
        rawText?: unknown;
        source?: unknown;
        model?: unknown;
      };
      if (typeof data.rawText !== 'string' || !data.rawText.trim()) {
        throw new Error('idea-link api returned empty rawText');
      }
      return {
        rawText: data.rawText,
        source: data.source === 'model' ? 'model' : 'mock',
        modelName: typeof data.model === 'string' ? data.model : null,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // API未接続（Boltプレビュー等）・失敗時はデモが止まらないようモックへ戻す
    await new Promise((resolve) => setTimeout(resolve, 600));
    const mockResponse = buildMockModelResponse(experience, pastIdeas);
    return {
      rawText: mockResponse.rawText,
      source: 'mock',
      modelName: null,
      mockResponse,
    };
  }
}

const REASON_LABELS: IdeaLinkReasonLabel[] = ['共通する傾向', '価値観', '状況'];

/** 関係セクションから、昔のアイデア1件分の記述を取り出す */
function extractIdeaChunk(text: string, pastIdea: PastIdea): string | null {
  const idPattern = new RegExp(`\\b${pastIdea.id}\\b`);
  const idMatch = idPattern.exec(text);
  const titleIndex = pastIdea.title ? text.indexOf(pastIdea.title) : -1;
  const starts = [idMatch?.index ?? -1, titleIndex].filter((index) => index >= 0);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const rest = text.slice(start + pastIdea.id.length);
  const nextMatch = /\bI[123]\b/.exec(rest);
  const end = nextMatch ? start + pastIdea.id.length + nextMatch.index : text.length;
  return text.slice(start, end);
}

function cleanRelationReason(chunk: string, pastIdea: PastIdea): string {
  const cleaned = chunk
    .replace(pastIdea.id, '')
    .replace(`「${pastIdea.title}」`, '')
    .replace(/^\s*[-・*]?\s*/, '')
    .replace(/^[:：]\s*/, '')
    .replace(/関係あり\s*[（(][^）)]*[）)]\s*[-ー:：]?\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return cleaned || '体験と昔のアイデアの向きが重なっています。';
}

/** モデル応答の関係セクションから、関係あり／なしと理由ラベルを取り出す */
function parseRelations(
  relationText: string,
  pastIdeas: PastIdea[],
): IdeaLinkModelResponse['relations'] {
  return pastIdeas.map((pastIdea) => {
    const chunk = extractIdeaChunk(relationText, pastIdea);
    if (!chunk) return { pastIdeaId: pastIdea.id, related: false };
    if (chunk.includes('関係なし') && !chunk.includes('関係あり')) {
      return { pastIdeaId: pastIdea.id, related: false };
    }
    const reasonLabel = REASON_LABELS.find((label) => chunk.includes(label));
    const related = chunk.includes('関係あり') || Boolean(reasonLabel);
    if (!related) return { pastIdeaId: pastIdea.id, related: false };
    return {
      pastIdeaId: pastIdea.id,
      related: true,
      reasonLabel: reasonLabel ?? '共通する傾向',
      reason: cleanRelationReason(chunk, pastIdea),
    };
  });
}

/** モデル応答の発展セクションから、新しいアイデアのノードを取り出す */
function parseNewIdea(
  developedText: string,
  relations: IdeaLinkModelResponse['relations'],
  pastIdeas: PastIdea[],
  fallback: NewIdeaNode,
): NewIdeaNode {
  const lines = developedText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return fallback;
  const first = lines[0].replace(/^[-・*]\s*/, '').replace(/^[「『]|[」』]$/g, '');
  const separatorIndex = first.search(/[:：]/);
  const title =
    separatorIndex > 0 ? first.slice(0, separatorIndex).trim().slice(0, 40) : first.slice(0, 30);
  const description =
    separatorIndex > 0
      ? [first.slice(separatorIndex + 1).trim(), ...lines.slice(1)].filter(Boolean).join(' ')
      : lines.slice(1).join(' ') || first;
  const relatedTags = pastIdeas
    .filter((idea) =>
      relations.some((relation) => relation.pastIdeaId === idea.id && relation.related),
    )
    .flatMap((idea) => idea.tags);
  const tags = [...new Set(relatedTags)].slice(0, 3);
  return {
    title: title || fallback.title,
    description: description || fallback.description,
    tags: tags.length ? tags : fallback.tags,
  };
}

/** モデル応答の確信度セクションから、確信度（%）を取り出す */
function parseConfidencePercent(confidenceText: string): number {
  const percentMatch = /(\d{1,3})\s*%/.exec(confidenceText);
  if (percentMatch) {
    return Math.min(100, Math.max(0, Number(percentMatch[1])));
  }
  if (/確信度[^。\n]*高/.test(confidenceText)) return 75;
  if (/確信度[^。\n]*低/.test(confidenceText)) return 35;
  if (/確信度[^。\n]*中/.test(confidenceText)) return 55;
  return 50;
}

function parseUncertainty(confidenceText: string): string {
  const cleaned = confidenceText
    .replace(/確信度[:：]?\s*\d{1,3}\s*%/, '')
    .trim();
  return cleaned || confidenceText.trim();
}

/** 分析対象を先頭にした、最近の体験（最大4件）のリストを作る */
function normalizeExperiences(input: {
  experience: Experience;
  experiences?: Experience[];
}): Experience[] {
  const others = (input.experiences ?? []).filter(
    (item) => item.id !== input.experience.id,
  );
  return [input.experience, ...others].slice(0, 4);
}

/** 画面から呼ぶ窓口。体験と昔のアイデアのつながりを分析する */
export async function analyzeExperienceIdeaLinks(input: {
  experience: Experience;
  experiences?: Experience[];
  pastIdeas?: PastIdea[];
}): Promise<IdeaLinkResult> {
  const pastIdeas = input.pastIdeas ?? PAST_IDEAS;
  const experiences = normalizeExperiences(input);
  const call = await callIdeaLinkModel(input.experience, experiences, pastIdeas);
  // 表示前に必ず既存の出力整形（簡体字置換・見出し吸収・フォールバック）を通す
  const formatted = formatModelOutput(call.rawText);
  const sections = formatted
    ? {
        insight: formatted['新しい体験から見えたこと'],
        relation: formatted['昔のアイデアとの関係'],
        developedIdea: formatted['発展した新しいアイデア'],
        confidence: formatted['確信度と不確実性'],
      }
    : { insight: '', relation: '', developedIdea: '', confidence: '' };
  let relations: IdeaLinkModelResponse['relations'];
  let newIdea: NewIdeaNode;
  let confidencePercent: number;
  let uncertainty: string;
  if (call.mockResponse) {
    // ローカルモックへフォールバックした場合は、既存モックの構造化結果をそのまま使う
    relations = call.mockResponse.relations;
    newIdea = call.mockResponse.newIdea;
    confidencePercent = call.mockResponse.confidencePercent;
    uncertainty = call.mockResponse.uncertainty;
  } else {
    // モデル（またはサーバー側モック）の生テキストから構造化結果を取り出す
    relations = parseRelations(formatted ? sections.relation : call.rawText, pastIdeas);
    newIdea = parseNewIdea(
      formatted ? sections.developedIdea : '',
      relations,
      pastIdeas,
      buildMockModelResponse(input.experience, pastIdeas).newIdea,
    );
    const confidenceText = formatted ? sections.confidence : call.rawText;
    confidencePercent = parseConfidencePercent(confidenceText);
    uncertainty = parseUncertainty(confidenceText);
  }
  return {
    pastIdeas,
    sourceExperience: input.experience,
    newIdea,
    relations,
    sections,
    confidenceLevel: confidenceLevelFromPercent(confidencePercent),
    confidencePercent,
    uncertainty,
    analyzedAt: new Date().toISOString(),
    formattedOk: Boolean(formatted),
    rawText: formatted ? '' : call.rawText,
    source: call.source,
    modelName: call.modelName,
  };
}
