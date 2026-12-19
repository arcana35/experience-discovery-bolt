/**
 * Vercel Function: POST /api/analyze
 *
 * Adaption Responses APIへの接続をサーバー側だけで行う。
 * - APIキーは環境変数 ADAPTION_API_KEY から読む。ブラウザへは渡さない。
 * - キー未設定時は 503 を返し、クライアントがモック分析へフォールバックする。
 * - 写真dataUrlは受け取っても破棄し、説明文だけをAdaptionへ送る。
 *
 * 注意: 現在のhandlerはA側（discovery）だけを実行する。下記のB側profileと
 * mode='comparison' の並列実行は、このファイルではまだhandlerへ接続されていない。
 * - A（経験発見）: ADAPTION_API_KEY_A / ADAPTION_MODEL_A、未設定時は
 *   ADAPTION_API_KEY / ADAPTION_MODEL へ戻る。
 * - B（アイデアリンク／別視点）: ADAPTION_API_KEY_B / ADAPTION_MODEL_B。
 *   後輩Adaptionの実モデルが決まったら、ここへ設定するだけで差し替わる。
 *   未設定の間はAのキー／モデルへ別視点promptを渡し、dedicatedModel=false
 *   として返す（後輩モデル接続済みとは表示しない）。
 * 片方だけ失敗しても、成功した側と失敗理由を返して比較画面を壊さない。
 */

import {
  cleanupAdaptionText,
  parseAdaptionHeadingSections,
} from '../src/lib/adaptionOutputCleanup.js';

const ADAPTION_RESPONSES_ENDPOINT =
  'https://api.prod.adaptionlabs.ai/api/v1/responses';
const DEFAULT_MODEL = 'qwen4-35b-a3b';
const UPSTREAM_TIMEOUT_MS = 50_000;
const MAX_EXPERIENCES = 60;
const MAX_EXPERIENCE_TEXT_CHARS = 60_000;

/** Vercel Functionの実行上限。プラン上限を超える場合はプラットフォーム側で丸められる。 */
export const maxDuration = 60;

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

type JsonRecord = Record<string, unknown>;

interface SanitizedExperience {
  id: string;
  title: string;
  body: string;
  date?: string;
  categories: string[];
  photoDescription?: string;
  answers?: JsonRecord;
  ratings?: JsonRecord;
  createdAt?: string;
}

const DISCOVERY_KINDS = new Set([
  'interest',
  'behavior',
  'motivation',
  'growth',
  'hidden',
  'contradiction',
]);
const CONFIDENCES = new Set(['高', '中', '低']);
const IDEA_DIRECTIONS = new Set(['practical', 'exploratory', 'unexpected']);
const IDEA_DIFFICULTIES = new Set(['易しい', '普通', '難しい']);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function cleanStringArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const cleaned = cleanString(item, maxLength);
    if (cleaned && !result.includes(cleaned)) result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

/** モデルが返した表示用文字列だけを整える。IDや入力データには使わない。 */
function cleanModelString(value: unknown, maxLength: number): string {
  return cleanupAdaptionText(cleanString(value, maxLength * 2))
    .trim()
    .slice(0, maxLength);
}

function cleanModelStringArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const cleaned = cleanModelString(item, maxLength);
    if (cleaned && !result.includes(cleaned)) result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

function cleanNumberRecord(
  value: unknown,
  allowedKeys: string[],
): JsonRecord | undefined {
  if (!isRecord(value)) return undefined;
  const result: JsonRecord = {};
  for (const key of allowedKeys) {
    const item = value[key];
    if (typeof item === 'number' && Number.isFinite(item)) {
      result[key] = Math.max(0, Math.min(5, item));
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function cleanFiniteNumber(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : undefined;
}

function cleanEnum(value: unknown, allowed: Set<string>): string | undefined {
  const cleaned = cleanString(value, 80);
  return allowed.has(cleaned) ? cleaned : undefined;
}

/** 位置ではなく内容からIDを作る。再生成で別項目へ前回の反応が付くのを防ぐ。 */
function stableId(prefix: string, parts: string[]): string {
  let hash = 2166136261;
  const text = parts.join('\u0000');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function cleanAnswers(value: unknown): JsonRecord | undefined {
  if (!isRecord(value)) return undefined;
  const result: JsonRecord = {};

  if (isRecord(value.yesNo)) {
    const yesNo: JsonRecord = {};
    for (const [key, answer] of Object.entries(value.yesNo).slice(0, 20)) {
      if (answer === 'yes' || answer === 'no' || answer === 'unknown') {
        yesNo[cleanString(key, 120)] = answer;
      }
    }
    if (Object.keys(yesNo).length > 0) result.yesNo = yesNo;
  }

  const choices = cleanStringArray(value.choices, 20, 160);
  if (choices.length > 0) result.choices = choices;

  const otherChoice = cleanString(value.otherChoice, 300);
  if (otherChoice) result.otherChoice = otherChoice;

  const inputMode = cleanString(value.inputMode, 40);
  if (inputMode) result.inputMode = inputMode;
  const prompt = cleanString(value.prompt, 500);
  if (prompt) result.prompt = prompt;
  const selectedOptions = cleanStringArray(value.selectedOptions, 10, 200);
  if (selectedOptions.length > 0) result.selectedOptions = selectedOptions;

  if (isRecord(value.followUps)) {
    const followUps: JsonRecord = {};
    for (const [key, answer] of Object.entries(value.followUps).slice(0, 20)) {
      const cleaned = cleanString(answer, 1000);
      if (cleaned) followUps[cleanString(key, 200)] = cleaned;
    }
    if (Object.keys(followUps).length > 0) result.followUps = followUps;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * 入力経験をAdaptionへ送ってよい形へ落とす。
 * photo.dataUrl / photo.name はここで必ず除外する。
 */
export function sanitizeExperiences(value: unknown): SanitizedExperience[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const experiences: SanitizedExperience[] = [];

  const candidates = value.slice(0, MAX_EXPERIENCES);
  const maxBodyChars = Math.max(
    800,
    Math.min(6000, Math.floor(MAX_EXPERIENCE_TEXT_CHARS / Math.max(1, candidates.length))),
  );
  for (const item of candidates) {
    if (!isRecord(item)) continue;
    const id = cleanString(item.id, 160);
    if (!id || seen.has(id)) continue;

    const photo = isRecord(item.photo) ? item.photo : undefined;
    const photoDescription = [
      cleanString(photo?.description, 1000),
      cleanString(photo?.aiDescription, 1000),
    ]
      .filter(Boolean)
      .join('\n');

    const categories = cleanStringArray(item.categories, 12, 80);
    const legacyCategory = cleanString(item.category, 80);
    if (legacyCategory && !categories.includes(legacyCategory)) {
      categories.push(legacyCategory);
    }

    const title = cleanString(item.title, 300);
    const body = cleanString(item.body, maxBodyChars);
    const answers = cleanAnswers(item.answers);
    if (!title && !body && !photoDescription && !answers) continue;

    seen.add(id);
    experiences.push({
      id,
      title,
      body,
      date: cleanString(item.date, 40) || undefined,
      categories,
      photoDescription: photoDescription || undefined,
      answers,
      ratings: cleanNumberRecord(item.ratings, [
        'fun',
        'difficulty',
        'retry',
        'initiative',
      ]),
      createdAt: cleanString(item.createdAt, 40) || undefined,
    });
  }

  return experiences;
}

const SIGNAL_CONFIDENCES = new Set(['高', '中', '低']);

function sanitizeEmotions(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 60).flatMap((item) => {
    if (!isRecord(item)) return [];
    const experienceId = cleanString(item.experienceId, 160);
    if (!experienceId) return [];
    return [{
      experienceId,
      valence: cleanFiniteNumber(item.valence, -1, 1) ?? 0,
      arousal: cleanFiniteNumber(item.arousal, 0, 1) ?? 0,
      labels: cleanStringArray(item.labels, 6, 60),
      confidence: cleanEnum(item.confidence, SIGNAL_CONFIDENCES) ?? '低',
      source: cleanEnum(item.source, new Set(['rating', 'text-rule', 'rating+text-rule', 'model'])) ?? 'text-rule',
      evidence: cleanStringArray(item.evidence, 6, 160),
    }];
  });
}

function sanitizeTopics(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((item) => {
    if (!isRecord(item)) return [];
    const label = cleanString(item.label, 160);
    if (!label) return [];
    return [{
      id: cleanString(item.id, 160) || undefined,
      label,
      experienceIds: cleanStringArray(item.experienceIds, 60, 160),
      representativeExperienceIds: cleanStringArray(item.representativeExperienceIds, 6, 160),
      keywords: cleanStringArray(item.keywords, 10, 60),
      averageSimilarity: cleanFiniteNumber(item.averageSimilarity, -1, 1),
      firstSeenAt: cleanString(item.firstSeenAt, 40) || undefined,
      lastSeenAt: cleanString(item.lastSeenAt, 40) || undefined,
      source: cleanEnum(item.source, new Set(['category-keyword', 'embedding'])) ?? 'category-keyword',
      confidence: cleanEnum(item.confidence, SIGNAL_CONFIDENCES) ?? '低',
    }];
  });
}

function sanitizeTimeTopics(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((item) => {
    if (!isRecord(item)) return [];
    const label = cleanString(item.label, 160);
    if (!label) return [];
    return [{
      topicId: cleanString(item.topicId, 160) || undefined,
      label,
      recentCount: cleanFiniteNumber(item.recentCount, 0, 1000) ?? 0,
      previousCount: cleanFiniteNumber(item.previousCount, 0, 1000) ?? 0,
      trend: cleanEnum(item.trend, new Set(['increasing', 'stable', 'decreasing', 'new', 'resolved', 'insufficient-data'])) ?? 'insufficient-data',
      firstSeenAt: cleanString(item.firstSeenAt, 40) || undefined,
      lastSeenAt: cleanString(item.lastSeenAt, 40) || undefined,
      durationDays: cleanFiniteNumber(item.durationDays, 0, 10000) ?? 0,
      evidenceExperienceIds: cleanStringArray(item.evidenceExperienceIds, 20, 160),
      confidence: cleanEnum(item.confidence, SIGNAL_CONFIDENCES) ?? '低',
      note: cleanString(item.note, 300) || undefined,
    }];
  });
}

function sanitizeNovelty(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((item) => {
    if (!isRecord(item)) return [];
    const experienceId = cleanString(item.experienceId, 160);
    if (!experienceId) return [];
    return [{
      experienceId,
      noveltyScore: cleanFiniteNumber(item.noveltyScore, 0, 1) ?? 0,
      reasons: cleanStringArray(item.reasons, 6, 200),
      nearestExperienceIds: cleanStringArray(item.nearestExperienceIds, 6, 160),
      confidence: cleanEnum(item.confidence, SIGNAL_CONFIDENCES) ?? '低',
      method: cleanEnum(item.method, new Set(['category-keyword-rating', 'embedding-distance'])) ?? 'category-keyword-rating',
    }];
  });
}

function sanitizeMonthly(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 24).flatMap((item) => {
    if (!isRecord(item)) return [];
    const label = cleanString(item.label, 80);
    if (!label) return [];
    return [{
      startAt: cleanString(item.startAt, 40) || undefined,
      label,
      count: cleanFiniteNumber(item.count, 0, 1000) ?? 0,
      averageValence: cleanFiniteNumber(item.averageValence, -1, 1) ?? null,
      experienceIds: cleanStringArray(item.experienceIds, 60, 160),
    }];
  });
}

function sanitizePairs(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((item) => {
    if (!isRecord(item)) return [];
    const aExperienceId = cleanString(item.aExperienceId, 160);
    const bExperienceId = cleanString(item.bExperienceId, 160);
    if (!aExperienceId || !bExperienceId) return [];
    return [{
      aExperienceId,
      bExperienceId,
      similarity: cleanFiniteNumber(item.similarity, -1, 1) ?? 0,
      relation: cleanEnum(item.relation, new Set(['close', 'distant', 'contrast'])) ?? 'close',
      reason: cleanString(item.reason, 300) || undefined,
    }];
  });
}

/**
 * ローカル計算シグナルから、説明に必要な要約だけを送る。
 * 未知フィールドは通さない。写真dataUrl等をsignalsへ混ぜてもAdaptionへ届かない。
 */
export function summarizeSignals(value: unknown): JsonRecord | undefined {
  if (!isRecord(value)) return undefined;
  const embedding = isRecord(value.embedding) ? value.embedding : undefined;

  return {
    method: cleanEnum(value.method, new Set(['lightweight-rules', 'embedding+lightweight-rules'])),
    emotions: sanitizeEmotions(value.emotions),
    topics: sanitizeTopics(value.topics),
    timeTopics: sanitizeTimeTopics(value.timeTopics),
    novelty: sanitizeNovelty(value.novelty),
    monthly: sanitizeMonthly(value.monthly),
    embedding: embedding
      ? {
          model: cleanString(embedding.model, 160) || undefined,
          source: cleanEnum(embedding.source, new Set(['embedding', 'fallback'])),
          closePairs: sanitizePairs(embedding.closePairs),
          distantPairs: sanitizePairs(embedding.distantPairs),
          contrastPairs: sanitizePairs(embedding.contrastPairs),
          fallbackReason: cleanString(embedding.fallbackReason, 300) || undefined,
        }
      : undefined,
    limitations: cleanStringArray(value.limitations, 10, 300),
  };
}

function sanitizeScoredLabels(value: unknown, key: 'label' | 'direction'): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).flatMap((item) => {
    if (!isRecord(item)) return [];
    const name = key === 'direction'
      ? cleanEnum(item.direction, IDEA_DIRECTIONS)
      : cleanString(item.label, 80) || undefined;
    if (!name) return [];
    return [{ [key]: name, score: cleanFiniteNumber(item.score, -100, 100) ?? 0 }];
  });
}

export function sanitizeIdeaPreferences(value: unknown): JsonRecord | undefined {
  if (!isRecord(value)) return undefined;
  const feedbackCount =
    typeof value.feedbackCount === 'number' && Number.isFinite(value.feedbackCount)
      ? Math.max(0, Math.min(1000, Math.floor(value.feedbackCount)))
      : 0;
  if (feedbackCount === 0) return undefined;
  const reasonCounts: JsonRecord = {};
  if (isRecord(value.reasonCounts)) {
    for (const key of ['fits-me', 'too-hard', 'time-consuming', 'fresh', 'already-done', 'not-now']) {
      const count = cleanFiniteNumber(value.reasonCounts[key], 0, 1000);
      if (count !== undefined) reasonCounts[key] = Math.floor(count);
    }
  }
  return {
    feedbackCount,
    summary: cleanString(value.summary, 600),
    likedDirections: sanitizeScoredLabels(value.likedDirections, 'direction'),
    avoidedDirections: sanitizeScoredLabels(value.avoidedDirections, 'direction'),
    likedLabels: sanitizeScoredLabels(value.likedLabels, 'label'),
    avoidedLabels: sanitizeScoredLabels(value.avoidedLabels, 'label'),
    preferredDifficulty: cleanEnum(value.preferredDifficulty, IDEA_DIFFICULTIES),
    reasonCounts,
    note: '直近のアイデアへの反応の集計であり、性格・能力の判定ではありません。',
  };
}

export function sanitizeDiscoveryFeedback(value: unknown): JsonRecord | undefined {
  if (!isRecord(value)) return undefined;
  const fits = cleanStringArray(value.fits, 6, 200);
  const slightlyOff = cleanStringArray(value.slightlyOff, 6, 200);
  const doesNotFit = cleanStringArray(value.doesNotFit, 6, 200);
  if (fits.length + slightlyOff.length + doesNotFit.length === 0) return undefined;
  return { fits, slightlyOff, doesNotFit };
}

export type AdaptionPerspective = 'discovery' | 'idea-link';

/** B側（アイデアリンク視点）へ渡す、過去アイデアの要約だけ。未知フィールドは通さない。 */
export function sanitizeOldIdeas(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 6).flatMap((item) => {
    if (!isRecord(item)) return [];
    const title = cleanString(item.title, 160);
    if (!title) return [];
    return [{
      title,
      summary: cleanString(item.summary, 400),
      firstStep: cleanString(item.firstStep, 300),
    }];
  });
}

export function buildAdaptionRequest(
  experiences: SanitizedExperience[],
  signals: JsonRecord | undefined,
  model: string,
  ideaPreferences?: JsonRecord,
  discoveryFeedback?: JsonRecord,
  perspective: AdaptionPerspective = 'discovery',
  oldIdeas: JsonRecord[] = [],
): JsonRecord {
  const instructions = [
    perspective === 'idea-link'
      ? 'あなたは、最近の経験と昔のアイデアのつながりを見る分析者です。昔のアイデアが今の経験でどう生きるか、組み合わせると何が新しくなるかを、根拠付きの仮説として示してください。関係が薄い場合は無理に結ばず、その不確実性をuncertaintyへ書いてください。'
      : 'あなたは、ユーザーの経験記録から「自分でも気づいていない可能性」を根拠付きの仮説として発見する分析者です。',
    '性格・能力・健康状態を断定しないでください。入力にない事実を作らないでください。',
    '感情・意味の近さ・話題・時系列・新しさのシグナルは候補を選ぶ材料であり、発見が正しい証拠ではありません。',
    '各発見には、入力に実在するexperienceIdだけをevidenceExperienceIdsとして付けてください。反対側の根拠があればcounterEvidenceExperienceIdsへ入れ、なければ空配列にしてください。',
    '根拠が弱い場合はconfidenceを「低」にし、uncertaintyに何がまだ分からないかを書いてください。',
    'アイデアは小さく始められるものにし、根拠経験と最初の一歩を示してください。実行を強制する表現は避けてください。',
    'ideaPreferencesがある場合は、最近の好みとしてアイデアの方向・難易度・最初の一歩の調整にだけ使ってください。性格・能力の判定には使わないでください。難しすぎる／時間がかかるという反応があれば、最初の一歩を小さくしてください。',
    'discoveryFeedbackがある場合は、前回発見への本人の反応です。doesNotFitの仮説はそのまま繰り返さず、別の切り口か、より弱い仮説として扱ってください。fitsは深める材料にしてよいですが、断定には使わないでください。',
    '出力はJSONオブジェクトだけにしてください。Markdownや説明文を付けないでください。',
    'JSON形式: {"discoveries":[{"title":string,"description":string,"reason":string,"evidenceExperienceIds":string[],"counterEvidenceExperienceIds":string[],"confidence":"高"|"中"|"低","kind":"interest"|"behavior"|"motivation"|"growth"|"hidden"|"contradiction","uncertainty":string}],"ideas":[{"title":string,"summary":string,"reason":string,"firstStep":string,"direction":"practical"|"exploratory"|"unexpected","difficulty":"易しい"|"普通"|"難しい","evidenceExperienceIds":string[],"featureLabels":string[],"relatedDiscoveryIndexes":number[]}]}',
    'discoveriesは最大6件、ideasは最大6件。relatedDiscoveryIndexesはdiscoveries配列の0始まりindexです。',
  ].join('\n');

  const input = JSON.stringify({
    experiences,
    signals: signals ?? null,
    ideaPreferences: ideaPreferences ?? null,
    discoveryFeedback: discoveryFeedback ?? null,
    ...(perspective === 'idea-link' ? { oldIdeas } : {}),
    note: 'photoDescriptionは写真の説明文のみで、写真データ自体は含まれていません。',
  });

  return { model, instructions, input };
}

function extractOutputText(payload: unknown): string {
  if (!isRecord(payload)) return '';
  if (typeof payload.output_text === 'string') return payload.output_text;

  const texts: string[] = [];
  const collect = (value: unknown): void => {
    if (typeof value === 'string') return;
    if (Array.isArray(value)) {
      value.forEach(collect);
      return;
    }
    if (!isRecord(value)) return;
    if (typeof value.text === 'string') texts.push(value.text);
    if (typeof value.output_text === 'string') texts.push(value.output_text);
    collect(value.content);
    collect(value.output);
    collect(value.message);
  };
  collect(payload.output);

  if (texts.length === 0 && Array.isArray(payload.choices)) {
    for (const choice of payload.choices) {
      if (isRecord(choice) && isRecord(choice.message)) {
        const content = choice.message.content;
        if (typeof content === 'string') texts.push(content);
      }
    }
  }

  return [...new Set(texts.map((text) => text.trim()).filter(Boolean))].join('\n').trim();
}

function parseModelJson(text: string): JsonRecord {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  if (start < 0) throw new Error('Adaption応答からJSONを取り出せませんでした');

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i++) {
    const char = candidate[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        const parsed: unknown = JSON.parse(candidate.slice(start, i + 1));
        if (!isRecord(parsed)) throw new Error('Adaption応答のJSONがオブジェクトではありません');
        return parsed;
      }
    }
  }
  throw new Error('Adaption応答からJSONを取り出せませんでした');
}

function sectionBodies(
  sections: ReturnType<typeof parseAdaptionHeadingSections>,
  keys: string[],
): string {
  return sections
    .filter((section) => keys.includes(section.key))
    .map((section) => section.body.trim())
    .filter(Boolean)
    .join('\n\n');
}

function firstMeaningfulLine(text: string, maxLength = 80): string {
  for (const rawLine of text.split('\n')) {
    const line = rawLine
      .trim()
      .replace(/^(?:[-・●○■□*]\s*|\d+\s*[.)．、]\s*)/, '')
      .replace(/^(名前|タイトル|題名|アイデア名)[:：]\s*/, '')
      .replace(/^[「『"']|[」』"']$/g, '')
      .trim();
    if (!line) continue;
    const sentence = line.split('。')[0]?.trim() || line;
    return sentence.slice(0, maxLength);
  }
  return '';
}

function evidenceIdsFromHeadingText(
  text: string,
  experiences: SanitizedExperience[],
): string[] {
  const found: Array<{ id: string; index: number }> = [];
  const add = (id: string, index: number) => {
    if (index >= 0 && !found.some((item) => item.id === id)) {
      found.push({ id, index });
    }
  };

  experiences.forEach((experience, index) => {
    add(experience.id, text.indexOf(experience.id));
    if (experience.title.length >= 3) {
      add(experience.id, text.indexOf(experience.title));
    }
    const alias = new RegExp(`(?:^|[^A-Za-z0-9])E${index + 1}(?![0-9])`);
    const aliasMatch = alias.exec(text);
    if (aliasMatch) add(experience.id, aliasMatch.index);
    const japaneseAlias = new RegExp(`(?:経験|記録)${index + 1}(?![0-9])`);
    const japaneseMatch = japaneseAlias.exec(text);
    if (japaneseMatch) add(experience.id, japaneseMatch.index);
  });

  return found.sort((a, b) => a.index - b.index).map((item) => item.id);
}

/**
 * JSONではなく見出し文章で返った場合の救済。
 * 根拠経験を特定でき、発見とアイデアの両方を拾えた場合だけ通常形式へ変換する。
 * 拾えない場合は例外にして、既存のdemo fallbackへ戻す。
 */
function parseHeadingModelOutput(
  text: string,
  experiences: SanitizedExperience[],
): JsonRecord {
  const sections = parseAdaptionHeadingSections(text);
  const recognized = sections.some((section) => section.key !== 'other');
  if (!recognized) {
    throw new Error('Adaption応答からJSONを取り出せませんでした');
  }

  const evidenceText = sections
    .filter((section) => section.key !== 'unlinked')
    .map((section) => section.body)
    .join('\n');
  const evidenceExperienceIds = evidenceIdsFromHeadingText(evidenceText, experiences);
  const unlinkedText = sectionBodies(sections, ['unlinked']);
  const counterEvidenceExperienceIds = evidenceIdsFromHeadingText(
    unlinkedText,
    experiences,
  ).filter((id) => !evidenceExperienceIds.includes(id));

  const discoveryText = sectionBodies(sections, [
    'discovery',
    'overview',
    'tendency',
    'links',
    'newExperience',
  ]);
  const ideaText = sectionBodies(sections, ['idea']);
  const uncertaintyText = sectionBodies(sections, ['uncertainty']);
  const confidenceMatch =
    uncertaintyText.match(/確信度\s*[:：]?\s*(高|中|低)/) ??
    uncertaintyText.match(/^\s*(高|中|低)(?:[。\s]|$)/m);

  const discoveryTitle =
    firstMeaningfulLine(sectionBodies(sections, ['tendency', 'discovery'])) ||
    firstMeaningfulLine(sectionBodies(sections, ['overview', 'newExperience']));
  const ideaTitle = firstMeaningfulLine(ideaText);
  const firstStepText = sectionBodies(sections, ['firstStep']);
  const firstStepLine = ideaText
    .split('\n')
    .find((line) => /最初の一歩|次の一歩|まずは|まず/.test(line));

  if (!discoveryTitle || !discoveryText || !ideaTitle || !ideaText || evidenceExperienceIds.length === 0) {
    throw new Error('Adaption応答の見出し形式から有効な発見またはアイデアを取り出せませんでした');
  }

  return {
    discoveries: [
      {
        title: discoveryTitle,
        description: discoveryText,
        reason: sectionBodies(sections, ['links', 'tendency', 'reason']) || discoveryText,
        evidenceExperienceIds,
        counterEvidenceExperienceIds,
        confidence: confidenceMatch?.[1] ?? '低',
        kind: 'hidden',
        uncertainty:
          uncertaintyText ||
          '見出し形式の応答から整形したため、根拠の強さは慎重に確認してください。',
      },
    ],
    ideas: [
      {
        title: ideaTitle,
        summary: ideaText,
        reason:
          sectionBodies(sections, ['ideaRelation', 'newExperience', 'reason']) ||
          discoveryText,
        firstStep:
          firstMeaningfulLine(firstStepText, 300) ||
          firstMeaningfulLine(firstStepLine ?? '', 300) ||
          'まずは小さく試し、反応を記録する。',
        direction: 'exploratory',
        difficulty: '普通',
        evidenceExperienceIds,
        featureLabels: [],
        relatedDiscoveryIndexes: [0],
      },
    ],
  };
}

function parseModelOutput(
  text: string,
  experiences: SanitizedExperience[],
): JsonRecord {
  try {
    return parseModelJson(text);
  } catch (jsonError) {
    try {
      return parseHeadingModelOutput(text, experiences);
    } catch {
      // 見出し形式でも拾えない応答は、元のJSON失敗として扱いdemoへ戻す。
      throw jsonError;
    }
  }
}

function validEvidenceIds(value: unknown, validIds: Set<string>): string[] {
  return cleanStringArray(value, 20, 160).filter((id) => validIds.has(id));
}

/**
 * モデル出力を既存AnalysisResult形式へ厳密に正規化する。
 * 根拠IDが入力に存在しない発見は落とし、有効な発見・アイデアが
 * どちらか欠けたら例外にしてクライアント側のモックへ戻す。
 */
export function normalizeAdaptionResult(
  payload: unknown,
  experiences: SanitizedExperience[],
  analyzedAt = new Date().toISOString(),
): JsonRecord {
  const parsed = parseModelOutput(extractOutputText(payload), experiences);
  const validIds = new Set(experiences.map((experience) => experience.id));

  const discoveries: JsonRecord[] = [];
  const discoveryIdByOriginalIndex = new Map<number, string>();
  if (Array.isArray(parsed.discoveries)) {
    for (const [originalIndex, item] of parsed.discoveries.slice(0, 6).entries()) {
      if (!isRecord(item)) continue;
      const title = cleanModelString(item.title, 160);
      const description = cleanModelString(item.description, 1200);
      const evidenceExperienceIds = validEvidenceIds(
        item.evidenceExperienceIds,
        validIds,
      );
      if (!title || !description || evidenceExperienceIds.length === 0) {
        continue;
      }
      const counterEvidenceExperienceIds = validEvidenceIds(
        item.counterEvidenceExperienceIds,
        validIds,
      ).filter((id) => !evidenceExperienceIds.includes(id));
      const kind = cleanModelString(item.kind, 40);
      const confidence = cleanModelString(item.confidence, 10);

      const id = stableId('discovery-api', [title, ...evidenceExperienceIds]);
      if (discoveries.some((discovery) => discovery.id === id)) continue;
      discoveryIdByOriginalIndex.set(originalIndex, id);
      discoveries.push({
        id,
        title,
        description,
        reason: cleanModelString(item.reason, 1000) || undefined,
        evidenceExperienceIds,
        counterEvidenceExperienceIds,
        // 自己申告confidenceの上限: 根拠1件のみ、または反証がある場合は「高」にしない
        confidence:
          CONFIDENCES.has(confidence) &&
          !(confidence === '高' && (evidenceExperienceIds.length < 2 || counterEvidenceExperienceIds.length > 0))
            ? confidence
            : confidence === '高'
              ? '中'
              : '低',
        discoveredAt: analyzedAt,
        kind: DISCOVERY_KINDS.has(kind) ? kind : 'hidden',
        uncertainty:
          cleanModelString(item.uncertainty, 600) ||
          '記録の数が限られるため、別の経験では当てはまらない可能性があります。',
      });
    }
  }

  const ideas: JsonRecord[] = [];
  if (Array.isArray(parsed.ideas)) {
    for (const item of parsed.ideas.slice(0, 6)) {
      if (!isRecord(item)) continue;
      const title = cleanModelString(item.title, 160);
      const summary = cleanModelString(item.summary, 1000);
      const reason = cleanModelString(item.reason, 1000);
      const firstStep = cleanModelString(item.firstStep, 600);
      const evidenceExperienceIds = validEvidenceIds(item.evidenceExperienceIds, validIds);
      if (!title || !summary || !reason || !firstStep || evidenceExperienceIds.length === 0) continue;

      const direction = cleanModelString(item.direction, 40);
      const difficulty = cleanModelString(item.difficulty, 20);
      const relatedDiscoveryIds = Array.isArray(item.relatedDiscoveryIndexes)
        ? item.relatedDiscoveryIndexes
            .filter(
              (index): index is number =>
                typeof index === 'number' &&
                Number.isInteger(index) &&
                discoveryIdByOriginalIndex.has(index),
            )
            .map((index) => discoveryIdByOriginalIndex.get(index) as string)
        : [];

      const id = stableId('idea-api', [title, ...evidenceExperienceIds]);
      if (ideas.some((idea) => idea.id === id)) continue;
      ideas.push({
        id,
        title,
        summary,
        reason,
        firstStep,
        direction: IDEA_DIRECTIONS.has(direction) ? direction : 'practical',
        difficulty: IDEA_DIFFICULTIES.has(difficulty) ? difficulty : '普通',
        evidenceExperienceIds,
        featureLabels: cleanModelStringArray(item.featureLabels, 8, 80),
        relatedDiscoveryIds: [...new Set(relatedDiscoveryIds)],
      });
    }
  }

  if (discoveries.length === 0 || ideas.length === 0) {
    throw new Error('Adaption応答に有効な発見またはアイデアがありません');
  }

  return {
    discoveries,
    ideas,
    analyzedAt,
    source: 'api',
    inputExperienceIds: experiences.map((experience) => experience.id),
  };
}

export interface AdaptionProfile {
  id: 'a' | 'b';
  perspective: AdaptionPerspective;
  apiKey?: string;
  model: string;
  /** 専用のキー／モデルが環境変数で設定されているか（値そのものは返さない）。 */
  dedicatedModel: boolean;
}

/**
 * A/Bの接続先を環境変数から決める。
 * 後輩モデル接続時は ADAPTION_MODEL_B（必要なら ADAPTION_API_KEY_B も）を
 * Vercelへ設定するだけで、B側だけが差し替わる。フロント変更は不要。
 */
export function resolveAdaptionProfiles(
  env: Record<string, string | undefined>,
): [AdaptionProfile, AdaptionProfile] {
  const sharedKey = env.ADAPTION_API_KEY?.trim() || undefined;
  const sharedModel = env.ADAPTION_MODEL?.trim() || DEFAULT_MODEL;
  const keyA = env.ADAPTION_API_KEY_A?.trim() || undefined;
  const modelA = env.ADAPTION_MODEL_A?.trim() || undefined;
  const keyB = env.ADAPTION_API_KEY_B?.trim() || undefined;
  const modelB = env.ADAPTION_MODEL_B?.trim() || undefined;
  return [
    {
      id: 'a',
      perspective: 'discovery',
      apiKey: keyA ?? sharedKey,
      model: modelA ?? sharedModel,
      dedicatedModel: Boolean(keyA || modelA || sharedKey),
    },
    {
      id: 'b',
      perspective: 'idea-link',
      apiKey: keyB ?? sharedKey,
      model: modelB ?? sharedModel,
      dedicatedModel: Boolean(keyB || modelB),
    },
  ];
}

class AdaptionCallError extends Error {
  readonly code: string;
  readonly upstreamStatus?: number;

  constructor(code: string, upstreamStatus?: number) {
    super(code);
    this.name = 'AdaptionCallError';
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

async function callAdaption(
  profile: AdaptionProfile,
  experiences: SanitizedExperience[],
  signals: JsonRecord | undefined,
  ideaPreferences: JsonRecord | undefined,
  discoveryFeedback: JsonRecord | undefined,
  oldIdeas: JsonRecord[],
): Promise<JsonRecord> {
  if (!profile.apiKey) throw new AdaptionCallError('ADAPTION_NOT_CONFIGURED');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(ADAPTION_RESPONSES_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${profile.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(
        buildAdaptionRequest(
          experiences,
          signals,
          profile.model,
          ideaPreferences,
          discoveryFeedback,
          profile.perspective,
          oldIdeas,
        ),
      ),
      signal: controller.signal,
    });
    if (!upstream.ok) {
      const detail = (await upstream.text().catch(() => '')).slice(0, 500);
      console.error(
        `[api/analyze] Adaption upstream error (${profile.id})`,
        upstream.status,
        detail,
      );
      throw new AdaptionCallError('ADAPTION_UPSTREAM_ERROR', upstream.status);
    }
    const payload: unknown = await upstream.json();
    return normalizeAdaptionResult(payload, experiences);
  } catch (error) {
    if (error instanceof AdaptionCallError) throw error;
    console.error(
      `[api/analyze] Adaption request failed (${profile.id})`,
      error instanceof Error ? error.message : 'unknown',
    );
    const timedOut = error instanceof Error && error.name === 'AbortError';
    throw new AdaptionCallError(
      timedOut ? 'ADAPTION_TIMEOUT' : 'ADAPTION_INVALID_RESPONSE',
    );
  } finally {
    clearTimeout(timer);
  }
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 6;
const MAX_REQUEST_BYTES = 256_000;
const rateLimitBuckets = new Map<string, number[]>();

function headerValue(req: ApiRequest, name: string): string {
  const value = req.headers?.[name] ?? req.headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

/**
 * 公開エンドポイントの最低限の防御。
 * Serverlessインスタンスをまたぐ完全な制限ではないため、実APIキー運用時は
 * Vercel側のWAF/rate limitや認証も併用する。
 */
function requestAllowed(req: ApiRequest, cost = 1): { ok: true } | { ok: false; status: number; error: string } {
  if (headerValue(req, 'x-nova-client') !== 'web') {
    return { ok: false, status: 403, error: 'CLIENT_REQUIRED' };
  }
  const origin = headerValue(req, 'origin');
  const host = headerValue(req, 'host');
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return { ok: false, status: 403, error: 'ORIGIN_NOT_ALLOWED' };
    } catch {
      return { ok: false, status: 403, error: 'ORIGIN_NOT_ALLOWED' };
    }
  }
  const contentLength = Number(headerValue(req, 'content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return { ok: false, status: 413, error: 'REQUEST_TOO_LARGE' };
  }
  // x-forwarded-for の先頭はクライアントが偽装できる場合があるため、
  // プラットフォームが付ける x-real-ip を優先し、無ければ末尾の値を使う。
  const forwarded = headerValue(req, 'x-forwarded-for')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const key =
    headerValue(req, 'x-real-ip') || forwarded[forwarded.length - 1] || 'unknown';
  const now = Date.now();
  const recent = (rateLimitBuckets.get(key) ?? []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
  if (recent.length + cost > RATE_LIMIT_MAX) {
    rateLimitBuckets.set(key, recent);
    return { ok: false, status: 429, error: 'RATE_LIMITED' };
  }
  for (let i = 0; i < cost; i++) recent.push(now);
  rateLimitBuckets.set(key, recent);
  if (rateLimitBuckets.size > 1000) {
    for (const [bucketKey, times] of rateLimitBuckets) {
      if (times.every((time) => now - time >= RATE_LIMIT_WINDOW_MS)) rateLimitBuckets.delete(bucketKey);
    }
  }
  return { ok: true };
}

function parseRequestBody(body: unknown): JsonRecord {
  const encoder = new TextEncoder();
  if (
    typeof body === 'string' &&
    encoder.encode(body).length > MAX_REQUEST_BYTES
  ) {
    throw new Error('REQUEST_TOO_LARGE');
  }
  if (isRecord(body)) {
    // content-length が無い／偽装された場合でも、解析済み本文の実サイズで上限を守る。
    if (encoder.encode(JSON.stringify(body)).length > MAX_REQUEST_BYTES) {
      throw new Error('REQUEST_TOO_LARGE');
    }
    return body;
  }
  if (typeof body === 'string' && body.trim()) {
    const parsed: unknown = JSON.parse(body);
    if (isRecord(parsed)) return parsed;
  }
  throw new Error('リクエスト本文がJSONオブジェクトではありません');
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const allowed = requestAllowed(req);
  if (!allowed.ok) {
    res.status(allowed.status).json({ error: allowed.error });
    return;
  }

  // 二つのAdaption比較は今回は行わないため、A側（discovery）だけを使う。
  const [profile] = resolveAdaptionProfiles(process.env);
  if (!profile.apiKey) {
    // キー未設定は正常なデモ状態。クライアントがモックへ戻る。
    res.status(503).json({ error: 'ADAPTION_NOT_CONFIGURED' });
    return;
  }

  let experiences: SanitizedExperience[];
  let signals: JsonRecord | undefined;
  let ideaPreferences: JsonRecord | undefined;
  let discoveryFeedback: JsonRecord | undefined;
  try {
    const body = parseRequestBody(req.body);
    experiences = sanitizeExperiences(body.experiences);
    signals = summarizeSignals(body.signals);
    ideaPreferences = sanitizeIdeaPreferences(body.ideaPreferences);
    discoveryFeedback = sanitizeDiscoveryFeedback(body.discoveryFeedback);
  } catch (error) {
    if (error instanceof Error && error.message === 'REQUEST_TOO_LARGE') {
      res.status(413).json({ error: 'REQUEST_TOO_LARGE' });
    } else {
      res.status(400).json({ error: 'INVALID_REQUEST' });
    }
    return;
  }

  if (experiences.length === 0) {
    res.status(400).json({ error: 'NO_EXPERIENCES' });
    return;
  }

  try {
    const result = await callAdaption(
      profile,
      experiences,
      signals,
      ideaPreferences,
      discoveryFeedback,
      [],
    );
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof AdaptionCallError && error.code === 'ADAPTION_UPSTREAM_ERROR') {
      res.status(502).json({
        error: error.code,
        upstreamStatus: error.upstreamStatus,
      });
      return;
    }
    if (error instanceof AdaptionCallError && error.code === 'ADAPTION_TIMEOUT') {
      res.status(504).json({ error: error.code });
      return;
    }
    res.status(502).json({ error: 'ADAPTION_INVALID_RESPONSE' });
  }
}
