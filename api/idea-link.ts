/**
 * 「昔のアイデアとのリンク」用のサーバー側関数（Vercel形式）。
 *
 * POSTで体験（分析対象＋最近の体験）と昔のアイデアI1〜I3を受け取り、
 * 学習モデル adaption_gemma_3_4b_pt_experience_idea_link_ja_3c5d955f
 * （Gemma 3 4B LoRA）へ、学習データに合わせたプロンプトで問い合わせる。
 *
 * 接続先は環境変数で差し替え可能:
 * - MODEL_API_URL: モデルAPIのエンドポイント
 *   （未設定時は既存のAdaption Responses APIエンドポイント）
 * - MODEL_API_KEY: モデルAPIのキー（未設定時は ADAPTION_API_KEY_B / ADAPTION_API_KEY）
 * - MODEL_NAME: モデル名（未設定時は学習モデル名、または ADAPTION_MODEL_B）
 *
 * モデルAPIが未設定・失敗・タイムアウトの場合は、デモが止まらないよう
 * 既存モック相当の4見出し応答を source: 'mock' で返す。
 * 応答にはモデル使用かモックかを示す source / isMock フラグを含める。
 */

export const maxDuration = 30;

export const IDEA_LINK_MODEL_NAME =
  'adaption_gemma_3_4b_pt_experience_idea_link_ja_3c5d955f';

const DEFAULT_MODEL_API_URL = 'https://api.prod.adaptionlabs.ai/api/v1/responses';
const MODEL_TIMEOUT_MS = 20000;
const MAX_EXPERIENCES = 4;
const MAX_PAST_IDEAS = 3;
const MAX_TEXT_LENGTH = 2000;

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

interface ExperienceInput {
  id?: string;
  title?: string;
  body?: string;
  text?: string;
  date?: string;
  category?: string;
  categories?: string[];
}

interface PastIdeaInput {
  id?: string;
  title?: string;
  description?: string;
  tags?: string[];
}

interface IdeaLinkRequestBody {
  experience?: ExperienceInput;
  experiences?: ExperienceInput[];
  pastIdeas?: PastIdeaInput[];
}

function headerValue(
  headers: ApiRequest['headers'],
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function requestAllowed(req: ApiRequest): boolean {
  if (headerValue(req.headers, 'x-nova-client') === 'web') return true;
  const origin = headerValue(req.headers, 'origin');
  const host = headerValue(req.headers, 'host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function parseRequestBody(body: unknown): IdeaLinkRequestBody | null {
  if (!body) return null;
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as IdeaLinkRequestBody;
    } catch {
      return null;
    }
  }
  if (typeof body === 'object') return body as IdeaLinkRequestBody;
  return null;
}

function clip(value: unknown, max = MAX_TEXT_LENGTH): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function experienceText(item: ExperienceInput): string {
  const body = clip(item.body ?? item.text);
  const title = clip(item.title, 200);
  return body || title;
}

function normalizeExperiences(body: IdeaLinkRequestBody): ExperienceInput[] {
  const list: ExperienceInput[] = [];
  if (Array.isArray(body.experiences)) list.push(...body.experiences);
  if (
    body.experience &&
    !list.some((item) => item.id && item.id === body.experience?.id)
  ) {
    list.unshift(body.experience);
  }
  return list.filter((item) => experienceText(item)).slice(0, MAX_EXPERIENCES);
}

function normalizePastIdeas(body: IdeaLinkRequestBody): PastIdeaInput[] {
  if (!Array.isArray(body.pastIdeas)) return [];
  return body.pastIdeas
    .filter((item) => clip(item.title, 200) || clip(item.description))
    .slice(0, MAX_PAST_IDEAS);
}

function pastIdeaLabel(idea: PastIdeaInput, index: number): string {
  return clip(idea.id, 20) || `I${index + 1}`;
}

function buildPrompt(
  experiences: ExperienceInput[],
  pastIdeas: PastIdeaInput[],
): string {
  const experienceLines = experiences.map((item, index) => {
    const meta = [
      clip(item.date, 40),
      clip(item.category, 80),
      (item.categories ?? []).join('、'),
    ]
      .filter(Boolean)
      .join(' / ');
    const title = clip(item.title, 200);
    const head = title ? `${title}: ` : '';
    return `${index + 1}. ${meta ? `[${meta}] ` : ''}${head}${experienceText(item)}`;
  });
  const ideaLines = pastIdeas.map((idea, index) => {
    const tags = (idea.tags ?? []).filter(Boolean).join('／');
    return [
      `${pastIdeaLabel(idea, index)}: ${clip(idea.title, 200)}`,
      `説明: ${clip(idea.description)}`,
      tags ? `タグ: ${tags}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  });
  return [
    '最近の体験（先頭の体験が分析の中心です）:',
    ...experienceLines,
    '',
    '昔のアイデア:',
    ...ideaLines,
    '',
    '上記の最近の体験と昔のアイデアのつながりを分析してください。',
  ].join('\n');
}

const MODEL_INSTRUCTIONS = [
  'あなたは、最近の体験と昔のアイデアのつながりを見つける分析モデルです。',
  '体験に書かれていない事実を断定せず、根拠が弱い場合はその旨を書いてください。',
  '出力は日本語で、次の4見出しをこの順番・この表記のまま行頭に置いてください。',
  '新しい体験から見えたこと',
  '昔のアイデアとの関係',
  '発展した新しいアイデア',
  '確信度と不確実性',
  '「昔のアイデアとの関係」では、I1〜I3すべてについて1件ずつ、',
  '「- I1「タイトル」: 関係あり（共通する傾向）- 理由の説明」または',
  '「- I2「タイトル」: 関係なし - 理由の説明」の形式で書いてください。',
  '理由ラベルは「共通する傾向」「価値観」「状況」のいずれか1つを使ってください。',
  '「発展した新しいアイデア」の1行目は「新しいアイデア名：説明」の形式にしてください。',
  '「確信度と不確実性」には「確信度：○%」の形で数値を含め、不確実な点も書いてください。',
].join('\n');

const MOCK_KEYWORDS: Record<string, string[]> = {
  I1: ['教え', '数学', '分かりやす', '説明', '勉強', '先生'],
  I2: ['配', '近所', '畑', '野菜', '手作り', '料理', '喜ば'],
  I3: ['星', '星座', '宇宙', '観察', '記録', '本'],
};

function buildMockRawText(
  experiences: ExperienceInput[],
  pastIdeas: PastIdeaInput[],
): string {
  const text = experiences.map(experienceText).join(' ');
  const relations = pastIdeas.map((idea, index) => {
    const label = pastIdeaLabel(idea, index);
    const keywords = MOCK_KEYWORDS[label] ?? [];
    const related = keywords.some((word) => text.includes(word));
    return { idea, label, related };
  });
  const relatedCount = relations.filter((item) => item.related).length;
  const confidencePercent =
    relatedCount >= 2 ? 72 : relatedCount === 1 ? 64 : 48;
  const first = experiences[0];
  const newIdea = relations.find(
    (item) => item.related && item.label === 'I1',
  )
    ? '15分だけの教え合い会：短い時間で教え合う小さな会を試す。'
    : relations.find((item) => item.related && item.label === 'I2')
      ? 'おすそ分けメモ付き配りもの：渡すときに一言メモを添えて気持ちも伝える。'
      : relations.find((item) => item.related && item.label === 'I3')
        ? '星空30秒記録：見えた星と感想を30秒だけ記録して振り返る。'
        : '体験の種まきメモ：今日の体験を一言メモにして次の行動の種にする。';
  const relationLines = relations.map(({ idea, label, related }) => {
    const title = clip(idea.title, 200);
    return related
      ? `- ${label}「${title}」: 関係あり（共通する傾向）- 体験の内容と昔のアイデアの向きが重なっています。`
      : `- ${label}「${title}」: 関係なし - 体験の内容とは直接の重なりが見えません。`;
  });
  return [
    '新しい体験から見えたこと',
    `体験「${clip(first?.title, 200) || experienceText(first ?? {}).slice(0, 60)}」から、人との関わりや小さな工夫への関心が見えます。`,
    '',
    '昔のアイデアとの関係',
    ...relationLines,
    '',
    '発展した新しいアイデア',
    newIdea,
    '',
    '確信度と不確実性',
    `確信度：${confidencePercent}%（体験の件数が限られるため、関係の強さはまだ不確実です）。`,
  ].join('\n');
}

function extractModelText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const record = data as Record<string, unknown>;
  if (typeof record.output_text === 'string') return record.output_text;
  if (Array.isArray(record.output)) {
    const parts: string[] = [];
    for (const item of record.output) {
      if (!item || typeof item !== 'object') continue;
      const content = (item as Record<string, unknown>).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (part && typeof part === 'object') {
          const text = (part as Record<string, unknown>).text;
          if (typeof text === 'string') parts.push(text);
        }
      }
    }
    if (parts.length) return parts.join('');
  }
  if (Array.isArray(record.choices)) {
    const first = record.choices[0] as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    if (typeof message?.content === 'string') return message.content;
    if (typeof first?.text === 'string') return first.text;
  }
  if (typeof record.text === 'string') return record.text;
  if (typeof record.response === 'string') return record.response;
  const result = record.result as Record<string, unknown> | undefined;
  if (typeof result?.text === 'string') return result.text;
  return '';
}

async function callModel(
  prompt: string,
): Promise<{ rawText: string; model: string } | { fallbackReason: string }> {
  const apiKey =
    process.env.MODEL_API_KEY ||
    process.env.ADAPTION_API_KEY_B ||
    process.env.ADAPTION_API_KEY;
  if (!apiKey) return { fallbackReason: 'model_not_configured' };
  const url = process.env.MODEL_API_URL || DEFAULT_MODEL_API_URL;
  const model =
    process.env.MODEL_NAME || process.env.ADAPTION_MODEL_B || IDEA_LINK_MODEL_NAME;
  const isChatCompletions = url.includes('/chat/completions');
  const payload = isChatCompletions
    ? {
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: MODEL_INSTRUCTIONS },
          { role: 'user', content: prompt },
        ],
      }
    : { model, instructions: MODEL_INSTRUCTIONS, input: prompt, temperature: 0.2 };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) return { fallbackReason: `model_http_${response.status}` };
    const data: unknown = await response.json().catch(() => null);
    const rawText = extractModelText(data).trim();
    if (!rawText) return { fallbackReason: 'model_empty_response' };
    return { rawText, model };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return { fallbackReason: timedOut ? 'model_timeout' : 'model_error' };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  if (!requestAllowed(req)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  const body = parseRequestBody(req.body);
  if (!body) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  const experiences = normalizeExperiences(body);
  const pastIdeas = normalizePastIdeas(body);
  if (experiences.length === 0 || pastIdeas.length === 0) {
    res.status(400).json({ error: 'missing_experience_or_past_ideas' });
    return;
  }
  const prompt = buildPrompt(experiences, pastIdeas);
  const modelResult = await callModel(prompt);
  if ('rawText' in modelResult) {
    res.status(200).json({
      source: 'model',
      isMock: false,
      model: modelResult.model,
      rawText: modelResult.rawText,
    });
    return;
  }
  res.status(200).json({
    source: 'mock',
    isMock: true,
    model: null,
    rawText: buildMockRawText(experiences, pastIdeas),
    fallbackReason: modelResult.fallbackReason,
  });
}
