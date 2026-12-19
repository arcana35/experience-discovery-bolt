import type {
  AnalysisResult,
  DiscoveryFeedback,
  Experience,
  IdeaExpansion,
  IdeaFeedback,
  IdeaStatus,
} from '@/types/analysis';
import type { YesNoSignal } from '@/lib/inputQuestions';
import { isAnalysisFallbackReason } from '@/lib/analysisFallback';
import { CATEGORY_OPTIONS } from '@/lib/experienceUtils';

const EXPERIENCES_KEY = 'eda2026:experiences';
const ANALYSIS_KEY = 'eda2026:analysis-result';
const FEEDBACK_KEY = 'eda2026:discovery-feedback';
const IDEA_STATE_KEY = 'eda2026:idea-state';
const IDEA_FEEDBACK_KEY = 'eda2026:idea-feedback';
const IDEA_EXPANSION_KEY = 'eda2026:idea-expansions';
const YES_NO_SIGNAL_KEY = 'eda2026:yesno-signals';
const YES_NO_ANSWERED_KEY = 'eda2026:yesno-answered';
const CHOICE_RECENT_KEY = 'eda2026:choice-recent-prompts';
const INPUT_DRAFT_KEY = 'eda2026:input-drafts';

export interface IdeaState {
  saved: boolean;
  status: IdeaStatus;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanStoredString(value: unknown, max = 10000): string | undefined {
  return typeof value === 'string' && value.trim() ? value.slice(0, max) : undefined;
}

function cleanStoredDate(value: unknown): string | undefined {
  const text = cleanStoredString(value, 60);
  if (!text) return undefined;
  // 2026-02-30 のような存在しない日付は、Dateが翌月へ繰り上げてしまうため落とす。
  const datePart = text.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [year, month, day] = datePart.split('-').map(Number);
    const check = new Date(year, month - 1, day);
    if (
      check.getFullYear() !== year ||
      check.getMonth() !== month - 1 ||
      check.getDate() !== day
    ) {
      return undefined;
    }
  }
  const date = new Date(text.length <= 10 ? `${text}T00:00:00` : text);
  return Number.isNaN(date.getTime()) ? undefined : text;
}

function cleanStoredStringList(value: unknown, maxItems = 20, maxLength = 300): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim().slice(0, maxLength))
      .filter(Boolean),
  )].slice(0, maxItems);
}

function normalizeExperience(value: unknown): Experience | null {
  if (!isRecord(value)) return null;
  const id = cleanStoredString(value.id, 200);
  if (!id) return null;
  const body = typeof value.body === 'string' ? value.body.slice(0, 20000) : '';
  const title =
    cleanStoredString(value.title, 300) || body.trim().slice(0, 36) || '写真の記録';
  const categories = cleanStoredStringList(value.categories, 12, 80);
  const legacyCategory = cleanStoredString(value.category, 80);
  if (categories.length === 0 && legacyCategory) categories.push(legacyCategory);

  const photo = isRecord(value.photo) && typeof value.photo.dataUrl === 'string' && value.photo.dataUrl.startsWith('data:image/')
    ? {
        dataUrl: value.photo.dataUrl,
        name: cleanStoredString(value.photo.name, 200),
        description: cleanStoredString(value.photo.description, 2000),
        aiDescription: cleanStoredString(value.photo.aiDescription, 2000),
      }
    : undefined;

  let answers: Experience['answers'];
  if (isRecord(value.answers)) {
    const yesNo: Record<string, 'yes' | 'no' | 'unknown'> = {};
    if (isRecord(value.answers.yesNo)) {
      for (const [key, answer] of Object.entries(value.answers.yesNo).slice(0, 30)) {
        if (answer === 'yes' || answer === 'no' || answer === 'unknown') yesNo[key.slice(0, 160)] = answer;
      }
    }
    const followUps: Record<string, string> = {};
    if (isRecord(value.answers.followUps)) {
      for (const [key, answer] of Object.entries(value.answers.followUps).slice(0, 30)) {
        const cleaned = cleanStoredString(answer, 2000);
        if (cleaned) followUps[key.slice(0, 200)] = cleaned;
      }
    }
    answers = {
      yesNo: Object.keys(yesNo).length ? yesNo : undefined,
      choices: cleanStoredStringList(value.answers.choices),
      otherChoice: cleanStoredString(value.answers.otherChoice, 500),
      followUps: Object.keys(followUps).length ? followUps : undefined,
      inputMode: ['free-text', 'photo', 'choice', 'yes-no', 'detailed'].includes(String(value.answers.inputMode))
        ? value.answers.inputMode as NonNullable<Experience['answers']>['inputMode']
        : undefined,
      prompt: cleanStoredString(value.answers.prompt, 1000),
      promptId: cleanStoredString(value.answers.promptId, 200),
      selectedOptions: cleanStoredStringList(value.answers.selectedOptions),
    };
  }

  let ratings: Experience['ratings'];
  if (isRecord(value.ratings)) {
    ratings = {};
    for (const key of ['fun', 'difficulty', 'retry', 'initiative'] as const) {
      const rating = value.ratings[key];
      if (typeof rating === 'number' && Number.isFinite(rating)) {
        ratings[key] = Math.max(0, Math.min(5, rating));
      }
    }
  }

  return {
    id,
    title,
    body,
    date: cleanStoredDate(value.date),
    categories,
    category: categories[0],
    photo,
    answers,
    ratings,
    sourceType: ['text', 'photo', 'mixed', 'choice', 'yes-no'].includes(String(value.sourceType))
      ? value.sourceType as Experience['sourceType']
      : undefined,
    createdAt: cleanStoredDate(value.createdAt) ?? new Date().toISOString(),
    updatedAt: cleanStoredDate(value.updatedAt),
  };
}

function normalizeExperiences(value: unknown): Experience[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const experience = normalizeExperience(item);
    if (!experience || seen.has(experience.id)) return [];
    seen.add(experience.id);
    return [experience];
  });
}

export function loadExperiences(): Experience[] {
  return normalizeExperiences(readJson<unknown>(EXPERIENCES_KEY, []));
}

export function saveExperiences(experiences: Experience[]): boolean {
  return writeJson(EXPERIENCES_KEY, experiences);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * 保存済みsignalsは画面が数値・配列として直接使うため、浅い形だけでなく
 * 実際に読む項目の型まで確かめる。不正ならsignalsだけ落とし、結果自体は残す
 * （バックアップ読み込みでは、signals付きなのに落とされた場合に全体を拒否する）。
 */
function hasUsableSignalsShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const recordArray = (items: unknown): items is Record<string, unknown>[] =>
    Array.isArray(items) && items.every(isRecord);
  if (
    !recordArray(value.emotions) ||
    !recordArray(value.weekly) ||
    !recordArray(value.monthly) ||
    !recordArray(value.timeTopics) ||
    !recordArray(value.novelty) ||
    !recordArray(value.topics)
  ) {
    return false;
  }
  const pairOk = (pair: Record<string, unknown>) =>
    typeof pair.aExperienceId === 'string' &&
    typeof pair.bExperienceId === 'string' &&
    isFiniteNumber(pair.similarity);
  const embedding = value.embedding;
  if (embedding !== undefined) {
    if (!isRecord(embedding)) return false;
    for (const key of ['pairs', 'closePairs', 'distantPairs', 'contrastPairs']) {
      const pairs = embedding[key];
      if (pairs !== undefined && (!recordArray(pairs) || !pairs.every(pairOk))) {
        return false;
      }
    }
    if (embedding.projection !== undefined) {
      if (
        !recordArray(embedding.projection) ||
        !embedding.projection.every(
          (point) =>
            typeof point.experienceId === 'string' &&
            isFiniteNumber(point.x) &&
            isFiniteNumber(point.y),
        )
      ) {
        return false;
      }
    }
    if (embedding.relatedByExperience !== undefined) {
      if (!isRecord(embedding.relatedByExperience)) return false;
      for (const related of Object.values(embedding.relatedByExperience)) {
        if (
          !recordArray(related) ||
          !related.every(
            (item) =>
              typeof item.experienceId === 'string' &&
              isFiniteNumber(item.similarity),
          )
        ) {
          return false;
        }
      }
    }
  }
  return (
    value.emotions.every(
      (item) =>
        typeof item.experienceId === 'string' &&
        isFiniteNumber(item.valence) &&
        isFiniteNumber(item.arousal),
    ) &&
    [...value.weekly, ...value.monthly].every(
      (item) =>
        typeof item.label === 'string' &&
        isFiniteNumber(item.count) &&
        (item.averageValence === null || isFiniteNumber(item.averageValence)),
    ) &&
    value.timeTopics.every(
      (item) =>
        typeof item.label === 'string' &&
        typeof item.trend === 'string' &&
        isFiniteNumber(item.recentCount) &&
        isFiniteNumber(item.previousCount) &&
        isFiniteNumber(item.durationDays),
    ) &&
    value.novelty.every(
      (item) =>
        typeof item.experienceId === 'string' &&
        isFiniteNumber(item.noveltyScore) &&
        isStringArray(item.reasons),
    ) &&
    value.topics.every(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        isStringArray(item.experienceIds),
    )
  );
}

function normalizeAnalysisResult(value: unknown): AnalysisResult | null {
  const result = value;
  if (!isRecord(result) || !Array.isArray(result.discoveries) || !Array.isArray(result.ideas)) {
    return null;
  }
  const discoveryKinds = new Set([
    'interest', 'behavior', 'motivation', 'growth',
    'hidden', 'contradiction', 'strength', 'change',
  ]);
  const confidences = new Set(['高', '中', '低']);
  const discoveries = result.discoveries.flatMap((item) => {
    if (!isRecord(item)) return [];
    const title = cleanStoredString(item.title, 300);
    const description = cleanStoredString(item.description, 3000);
    const evidenceExperienceIds = cleanStoredStringList(item.evidenceExperienceIds, 20, 200);
    if (!title || !description || evidenceExperienceIds.length === 0) return [];
    const signals = isRecord(item.signals)
      ? {
          relatedness: isFiniteNumber(item.signals.relatedness)
            ? item.signals.relatedness
            : undefined,
          relatednessSource:
            item.signals.relatednessSource === 'embedding' ||
            item.signals.relatednessSource === 'category-keyword'
              ? (item.signals.relatednessSource as 'embedding' | 'category-keyword')
              : undefined,
          emotion: cleanStoredString(item.signals.emotion, 300),
          timeTrend: cleanStoredString(item.signals.timeTrend, 500),
          novelty: cleanStoredString(item.signals.novelty, 500),
          topicLabel: cleanStoredString(item.signals.topicLabel, 300),
          evidenceCount: isFiniteNumber(item.signals.evidenceCount)
            ? item.signals.evidenceCount
            : evidenceExperienceIds.length,
        }
      : undefined;
    return [{
      id: cleanStoredString(item.id, 200),
      title,
      description,
      reason: cleanStoredString(item.reason, 3000),
      evidenceExperienceIds,
      counterEvidenceExperienceIds: cleanStoredStringList(item.counterEvidenceExperienceIds, 20, 200)
        .filter((id) => !evidenceExperienceIds.includes(id)),
      confidence: confidences.has(String(item.confidence))
        ? (item.confidence as '高' | '中' | '低')
        : undefined,
      discoveredAt: cleanStoredString(item.discoveredAt, 60),
      kind: discoveryKinds.has(String(item.kind))
        ? (item.kind as AnalysisResult['discoveries'][number]['kind'])
        : undefined,
      signals,
      uncertainty: cleanStoredString(item.uncertainty, 2000),
    }];
  });
  const directions = new Set(['practical', 'exploratory', 'unexpected']);
  const difficulties = new Set(['易しい', '普通', '難しい']);
  const ideas = result.ideas.flatMap((item) => {
    if (!isRecord(item)) return [];
    const title = cleanStoredString(item.title, 300);
    const summary = cleanStoredString(item.summary, 3000);
    const reason = cleanStoredString(item.reason, 3000);
    const firstStep = cleanStoredString(item.firstStep, 1000);
    if (!title || !summary || !reason || !firstStep) return [];
    return [{
      id: cleanStoredString(item.id, 200),
      title,
      summary,
      reason,
      firstStep,
      direction: directions.has(String(item.direction))
        ? (item.direction as AnalysisResult['ideas'][number]['direction'])
        : undefined,
      difficulty: difficulties.has(String(item.difficulty))
        ? (item.difficulty as AnalysisResult['ideas'][number]['difficulty'])
        : undefined,
      evidenceExperienceIds: cleanStoredStringList(item.evidenceExperienceIds, 20, 200),
      featureLabels: cleanStoredStringList(item.featureLabels, 12, 100),
      relatedDiscoveryIds: cleanStoredStringList(item.relatedDiscoveryIds, 12, 200),
      preferenceNote: cleanStoredString(item.preferenceNote, 1000),
    }];
  });
  if (discoveries.length === 0 || ideas.length === 0) return null;

  const signals = hasUsableSignalsShape(result.signals)
    ? (result.signals as AnalysisResult['signals'])
    : undefined;

  const source = result.source === 'api' ? 'api' : 'mock';
  return {
    discoveries,
    ideas,
    analyzedAt: cleanStoredString(result.analyzedAt, 60) ?? new Date().toISOString(),
    source,
    // 旧データには無い項目。不正値やapi結果に付いたものは落とし、結果自体は残す
    fallbackReason:
      source === 'mock' && isAnalysisFallbackReason(result.fallbackReason)
        ? result.fallbackReason
        : undefined,
    inputExperienceIds: cleanStoredStringList(result.inputExperienceIds, 5000, 200),
    signals,
  };
}

export function loadAnalysisResult(): AnalysisResult | null {
  return normalizeAnalysisResult(readJson<unknown>(ANALYSIS_KEY, null));
}

export function saveAnalysisResult(result: AnalysisResult | null): boolean {
  if (!result) {
    try {
      localStorage.removeItem(ANALYSIS_KEY);
      return true;
    } catch {
      return false;
    }
  }
  return writeJson(ANALYSIS_KEY, result);
}

function normalizeDiscoveryFeedback(value: unknown): Record<string, DiscoveryFeedback> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, DiscoveryFeedback] =>
      entry[1] === 'fits' || entry[1] === 'slightly-off' || entry[1] === 'does-not-fit'),
  );
}

export function loadDiscoveryFeedback(): Record<string, DiscoveryFeedback> {
  return normalizeDiscoveryFeedback(readJson<unknown>(FEEDBACK_KEY, {}));
}

export function saveDiscoveryFeedback(
  value: Record<string, DiscoveryFeedback>,
): boolean {
  return writeJson(FEEDBACK_KEY, value);
}

function normalizeIdeaStates(value: unknown): Record<string, IdeaState> {
  if (!isRecord(value)) return {};
  const statuses = new Set(['気になる', '挑戦予定', '実行中', '完了', '保留']);
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, state]) =>
      isRecord(state) && statuses.has(String(state.status))
        ? [[id, { saved: Boolean(state.saved), status: state.status as IdeaStatus }]]
        : []),
  );
}

export function loadIdeaStates(): Record<string, IdeaState> {
  return normalizeIdeaStates(readJson<unknown>(IDEA_STATE_KEY, {}));
}

export function saveIdeaStates(value: Record<string, IdeaState>): boolean {
  return writeJson(IDEA_STATE_KEY, value);
}

function normalizeIdeaFeedback(value: unknown): Record<string, IdeaFeedback> {
  if (!isRecord(value)) return {};
  const verdicts = new Set(['want', 'slightly-off', 'not-interested']);
  const reasons = new Set(['fits-me', 'too-hard', 'time-consuming', 'fresh', 'already-done', 'not-now']);
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, feedback]) => {
      if (!isRecord(feedback) || !verdicts.has(String(feedback.verdict))) return [];
      const directions = new Set(['practical', 'exploratory', 'unexpected']);
      const difficulties = new Set(['易しい', '普通', '難しい']);
      return [[id, {
        ideaId: cleanStoredString(feedback.ideaId, 200) ?? id,
        ideaTitle: cleanStoredString(feedback.ideaTitle, 300) ?? '',
        verdict: feedback.verdict as IdeaFeedback['verdict'],
        reasons: Array.isArray(feedback.reasons)
          ? feedback.reasons.filter((reason): reason is IdeaFeedback['reasons'][number] => reasons.has(String(reason)))
          : [],
        direction: directions.has(String(feedback.direction))
          ? (feedback.direction as IdeaFeedback['direction'])
          : undefined,
        difficulty: difficulties.has(String(feedback.difficulty))
          ? (feedback.difficulty as IdeaFeedback['difficulty'])
          : undefined,
        featureLabels: cleanStoredStringList(feedback.featureLabels, 12, 100),
        updatedAt: cleanStoredString(feedback.updatedAt, 60) ?? new Date().toISOString(),
      } as IdeaFeedback]];
    }),
  );
}

export function loadIdeaFeedback(): Record<string, IdeaFeedback> {
  return normalizeIdeaFeedback(readJson<unknown>(IDEA_FEEDBACK_KEY, {}));
}

export function saveIdeaFeedback(
  value: Record<string, IdeaFeedback>,
): boolean {
  return writeJson(IDEA_FEEDBACK_KEY, value);
}

function normalizeIdeaExpansions(value: unknown): Record<string, IdeaExpansion> {
  if (!isRecord(value)) return {};
  const directions = new Set(['practical', 'exploratory', 'unexpected']);
  const difficulties = new Set(['易しい', '普通', '難しい']);
  return Object.fromEntries(
    Object.entries(value).flatMap(([sourceIdeaId, expansion]) => {
      if (!isRecord(expansion)) return [];
      const id = cleanStoredString(expansion.id, 200);
      const expandedTitle = cleanStoredString(expansion.expandedTitle, 300);
      const expandedSummary = cleanStoredString(expansion.expandedSummary, 3000);
      const expansionReason = cleanStoredString(expansion.expansionReason, 3000);
      const nextStep = cleanStoredString(expansion.nextStep, 1000);
      if (!id || !expandedTitle || !expandedSummary || !expansionReason || !nextStep) return [];
      return [[sourceIdeaId, {
        id,
        sourceIdeaId: cleanStoredString(expansion.sourceIdeaId, 200) ?? sourceIdeaId,
        sourceIdeaTitle: cleanStoredString(expansion.sourceIdeaTitle, 300) ?? '',
        expandedTitle,
        expandedSummary,
        expansionReason,
        nextStep,
        evidenceExperienceIds: cleanStoredStringList(expansion.evidenceExperienceIds, 20, 200),
        direction: directions.has(String(expansion.direction))
          ? expansion.direction as IdeaExpansion['direction']
          : undefined,
        difficulty: difficulties.has(String(expansion.difficulty))
          ? expansion.difficulty as IdeaExpansion['difficulty']
          : undefined,
        featureLabels: cleanStoredStringList(expansion.featureLabels, 12, 100),
        relatedDiscoveryIds: cleanStoredStringList(expansion.relatedDiscoveryIds, 12, 200),
        createdAt: cleanStoredString(expansion.createdAt, 60) ?? new Date().toISOString(),
        source: expansion.source === 'api' ? 'api' : 'demo',
      } as IdeaExpansion]];
    }),
  );
}

export function loadIdeaExpansions(): Record<string, IdeaExpansion> {
  return normalizeIdeaExpansions(readJson<unknown>(IDEA_EXPANSION_KEY, {}));
}

export function saveIdeaExpansions(
  value: Record<string, IdeaExpansion>,
): boolean {
  return writeJson(IDEA_EXPANSION_KEY, value);
}

/** バックアップJSON（設定画面のexport形式）で扱うデータ一式。 */
export interface BackupData {
  experiences: Experience[];
  analysisResult: AnalysisResult | null;
  discoveryFeedback: Record<string, DiscoveryFeedback>;
  ideaStates: Record<string, IdeaState>;
  ideaFeedback: Record<string, IdeaFeedback>;
  /** x²+1拡大版。旧バックアップには無いため任意。 */
  ideaExpansions: Record<string, IdeaExpansion>;
}

/**
 * 読み込み上限。これを超えるファイルは中身を読まずに拒否する。
 * localStorageの容量（概ね5〜10MB）へ収まらない大きさのため。
 */
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;

const MAX_BACKUP_EXPERIENCES = 5000;
const MAX_BACKUP_RECORD_ENTRIES = 5000;
const MAX_BACKUP_ANALYSIS_ITEMS = 1000;

export type ParseBackupResult =
  | { ok: true; data: BackupData; exportedAt?: string }
  | { ok: false; error: string };

function invalidBackup(error: string): ParseBackupResult {
  return { ok: false, error };
}

/**
 * record形式の項目を検証する。既存normalizeは不正項目を落とすため、
 * 件数が減ったら「形式違い」として全体を拒否し、部分復元しない。
 */
function isValidBackupRecord<T>(
  raw: Record<string, unknown>,
  normalized: Record<string, T>,
): boolean {
  const keys = Object.keys(raw);
  return (
    keys.length <= MAX_BACKUP_RECORD_ENTRIES &&
    keys.every((key) => key.trim().length > 0 && key.length <= 500) &&
    Object.keys(normalized).length === keys.length
  );
}

function hasValidSignalsShape(signals: unknown): boolean {
  if (signals === undefined) return true;
  if (!isRecord(signals)) return false;
  for (const key of ['emotions', 'weekly', 'monthly', 'timeTopics', 'novelty', 'topics']) {
    const items = signals[key];
    if (!Array.isArray(items) || items.some((item) => !isRecord(item))) return false;
  }
  const embedding = signals.embedding;
  if (embedding === undefined) return true;
  if (!isRecord(embedding)) return false;
  for (const key of ['pairs', 'closePairs', 'distantPairs', 'contrastPairs', 'projection']) {
    const items = embedding[key];
    if (items !== undefined && (!Array.isArray(items) || items.some((item) => !isRecord(item)))) {
      return false;
    }
  }
  return embedding.relatedByExperience === undefined || isRecord(embedding.relatedByExperience);
}

/**
 * バックアップJSONを検証して正規化する。ここでは保存先へ一切触れないため、
 * 壊れたJSON・形式違い・巨大ファイルでも既存データは変わらない。
 * 写真dataUrlは既存normalizeと同じ方針（data:image/ でなければ写真だけ落とす）。
 */
export function parseBackupJson(text: string): ParseBackupResult {
  if (text.length > MAX_BACKUP_FILE_BYTES) {
    return invalidBackup('ファイルが大きすぎます（上限10MB）。');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return invalidBackup('JSONとして読み取れませんでした。バックアップファイルか確認してください。');
  }
  if (!isRecord(parsed)) {
    return invalidBackup('バックアップの形式ではありません。');
  }
  if ('exportedAt' in parsed && typeof parsed.exportedAt !== 'string') {
    return invalidBackup('バックアップの形式ではありません。');
  }
  if (
    !Array.isArray(parsed.experiences) ||
    !('analysisResult' in parsed) ||
    !isRecord(parsed.discoveryFeedback) ||
    !isRecord(parsed.ideaStates) ||
    !isRecord(parsed.ideaFeedback)
  ) {
    return invalidBackup('バックアップに必要な項目がそろっていません。');
  }
  if (parsed.experiences.length > MAX_BACKUP_EXPERIENCES) {
    return invalidBackup('経験の件数が多すぎます。');
  }
  const experiences = normalizeExperiences(parsed.experiences);
  if (experiences.length !== parsed.experiences.length) {
    return invalidBackup('経験データに不正な項目または重複したIDが含まれています。');
  }

  let analysisResult: AnalysisResult | null = null;
  if (parsed.analysisResult !== null) {
    if (!isRecord(parsed.analysisResult)) {
      return invalidBackup('分析結果の形式が正しくありません。');
    }
    const rawDiscoveries = parsed.analysisResult.discoveries;
    const rawIdeas = parsed.analysisResult.ideas;
    if (
      !Array.isArray(rawDiscoveries) ||
      !Array.isArray(rawIdeas) ||
      rawDiscoveries.length > MAX_BACKUP_ANALYSIS_ITEMS ||
      rawIdeas.length > MAX_BACKUP_ANALYSIS_ITEMS ||
      !hasValidSignalsShape(parsed.analysisResult.signals)
    ) {
      return invalidBackup('分析結果の形式が正しくありません。');
    }
    analysisResult = normalizeAnalysisResult(parsed.analysisResult);
    if (
      !analysisResult ||
      analysisResult.discoveries.length !== rawDiscoveries.length ||
      analysisResult.ideas.length !== rawIdeas.length ||
      (parsed.analysisResult.signals !== undefined && !analysisResult.signals)
    ) {
      return invalidBackup('分析結果の形式が正しくありません。');
    }
  }

  const discoveryFeedback = normalizeDiscoveryFeedback(parsed.discoveryFeedback);
  if (!isValidBackupRecord(parsed.discoveryFeedback, discoveryFeedback)) {
    return invalidBackup('発見への反応の形式が正しくありません。');
  }
  const ideaStates = normalizeIdeaStates(parsed.ideaStates);
  if (
    !isValidBackupRecord(parsed.ideaStates, ideaStates) ||
    Object.values(parsed.ideaStates).some(
      (state) => !isRecord(state) || typeof state.saved !== 'boolean',
    )
  ) {
    return invalidBackup('アイデアの状態の形式が正しくありません。');
  }
  const ideaFeedback = normalizeIdeaFeedback(parsed.ideaFeedback);
  const rawReasons = Object.values(parsed.ideaFeedback).flatMap((feedback) =>
    isRecord(feedback) && Array.isArray(feedback.reasons) ? feedback.reasons : [null],
  );
  const normalizedReasons = Object.values(ideaFeedback).flatMap((feedback) => feedback.reasons);
  if (
    !isValidBackupRecord(parsed.ideaFeedback, ideaFeedback) ||
    rawReasons.length !== normalizedReasons.length
  ) {
    return invalidBackup('アイデアへの反応の形式が正しくありません。');
  }

  const rawExpansions = parsed.ideaExpansions ?? {};
  if (!isRecord(rawExpansions)) {
    return invalidBackup('x²+1拡大版の形式が正しくありません。');
  }
  const ideaExpansions = normalizeIdeaExpansions(rawExpansions);
  if (!isValidBackupRecord(rawExpansions, ideaExpansions)) {
    return invalidBackup('x²+1拡大版の形式が正しくありません。');
  }

  return {
    ok: true,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
    data: { experiences, analysisResult, discoveryFeedback, ideaStates, ideaFeedback, ideaExpansions },
  };
}

/**
 * 検証済みバックアップを保存する。途中で容量不足などにより失敗したら、
 * 書き換えた項目を previous へ戻してから false を返す（部分置換を残さない）。
 */
export function saveBackupData(data: BackupData, previous: BackupData): boolean {
  const writes = [
    () => saveExperiences(data.experiences),
    () => saveAnalysisResult(data.analysisResult),
    () => saveDiscoveryFeedback(data.discoveryFeedback),
    () => saveIdeaStates(data.ideaStates),
    () => saveIdeaFeedback(data.ideaFeedback),
    () => saveIdeaExpansions(data.ideaExpansions),
  ];
  if (writes.every((write) => write())) return true;
  saveExperiences(previous.experiences);
  saveAnalysisResult(previous.analysisResult);
  saveDiscoveryFeedback(previous.discoveryFeedback);
  saveIdeaStates(previous.ideaStates);
  saveIdeaFeedback(previous.ideaFeedback);
  saveIdeaExpansions(previous.ideaExpansions);
  return false;
}

/** Yes/NoでNo・分からないだった回答。経験としては保存せず、好み信号として軽く残す。 */
export function loadYesNoSignals(): YesNoSignal[] {
  const value = readJson<unknown>(YES_NO_SIGNAL_KEY, []);
  if (!Array.isArray(value)) return [];
  return value.flatMap((signal) => {
    if (!isRecord(signal)) return [];
    const promptId = cleanStoredString(signal.promptId, 200);
    if (!promptId || (signal.answer !== 'no' && signal.answer !== 'unknown')) {
      return [];
    }
    return [{
      promptId,
      answer: signal.answer,
      answeredAt: cleanStoredString(signal.answeredAt, 60) ?? '',
    }];
  });
}

export function saveYesNoSignals(value: YesNoSignal[]): boolean {
  return writeJson(YES_NO_SIGNAL_KEY, value.slice(-100));
}

export interface YesNoAnsweredRecord {
  answer: 'yes' | 'no' | 'unknown';
  answeredAt: string;
}

export interface YesNoAnsweredState {
  /** 既存データからの移行を済ませたか（リセット後に再移行しないため） */
  migrated: boolean;
  answers: Record<string, YesNoAnsweredRecord>;
}

/** 回答済みYes/No質問。未保存ならnull（初回に既存データから移行する）。 */
export function loadYesNoAnswered(): YesNoAnsweredState | null {
  const value = readJson<unknown>(YES_NO_ANSWERED_KEY, null);
  if (!isRecord(value) || !isRecord(value.answers)) return null;
  const answers: YesNoAnsweredState['answers'] = {};
  for (const [promptId, record] of Object.entries(value.answers)) {
    if (
      isRecord(record) &&
      (record.answer === 'yes' || record.answer === 'no' || record.answer === 'unknown')
    ) {
      answers[promptId] = {
        answer: record.answer,
        answeredAt: cleanStoredString(record.answeredAt, 60) ?? '',
      };
    }
  }
  return { migrated: Boolean(value.migrated), answers };
}

export function saveYesNoAnswered(value: YesNoAnsweredState): boolean {
  return writeJson(YES_NO_ANSWERED_KEY, value);
}

/** 直近に出した選択式質問ID（同じ質問の連続回避用）。古い順。 */
export function loadChoiceRecentPromptIds(): string[] {
  const value = readJson<string[]>(CHOICE_RECENT_KEY, []);
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

export function saveChoiceRecentPromptIds(value: string[]): boolean {
  return writeJson(CHOICE_RECENT_KEY, value.slice(-12));
}

/**
 * 入力途中の下書き。画面を離れたり再読み込みしたりしても書きかけが
 * 消えないよう、テキストだけをlocalStorageへ残す。
 * 写真dataUrl（と写真に紐づく説明文）は容量とプライバシーのため含めない。
 * 再読み込み後は写真を選び直す必要がある。
 * 経験として保存できたら、その方式の下書きは消す。
 * バックアップJSONには含めない（一時的な書きかけのため）。
 */
export interface FreeTextDraft {
  body: string;
  title: string;
  date: string;
  categories: string[];
}

export interface PhotoDraft {
  note: string;
  categories: string[];
}

export interface ChoiceDraft {
  /** どの質問への回答か。質問が変わっていたら復元しないための照合用 */
  promptId: string;
  selected: string[];
  note: string;
}

export interface QuickDraft {
  body: string;
}

export interface InputDrafts {
  freeText?: FreeTextDraft;
  photo?: PhotoDraft;
  choice?: ChoiceDraft;
  quick?: QuickDraft;
}

export type InputDraftKind = keyof InputDrafts;

/** 下書き文字列。空白だけなら空として扱い、それ以外は改行や前後の空白もそのまま残す */
function draftString(value: unknown, max: number): string {
  return typeof value === 'string' && value.trim() ? value.slice(0, max) : '';
}

function draftCategories(value: unknown): string[] {
  // 画面のカテゴリ候補にない値は、見えないまま保存されてしまうため落とす
  return cleanStoredStringList(value, CATEGORY_OPTIONS.length, 80).filter(
    (category) => (CATEGORY_OPTIONS as readonly string[]).includes(category),
  );
}

function draftDate(value: unknown): string {
  const text = typeof value === 'string' ? value : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const date = new Date(`${text}T00:00:00`);
  // 2026-02-30 のような繰り上がる日付も落とす（タイムゾーンでずれないよう現地日付で比べる）
  const local = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  return !Number.isNaN(date.getTime()) && local === text ? text : '';
}

/**
 * 保存済み下書きを検証して正規化する。未知の項目（dataUrl等）は通さず、
 * 中身のない下書きは落とす。純粋関数なのでsmokeでも検証できる。
 */
export function normalizeInputDrafts(value: unknown): InputDrafts {
  if (!isRecord(value)) return {};
  const drafts: InputDrafts = {};

  if (isRecord(value.freeText)) {
    const freeText: FreeTextDraft = {
      body: draftString(value.freeText.body, 20000),
      title: draftString(value.freeText.title, 300),
      date: draftDate(value.freeText.date),
      categories: draftCategories(value.freeText.categories),
    };
    if (freeText.body || freeText.title || freeText.date || freeText.categories.length) {
      drafts.freeText = freeText;
    }
  }

  if (isRecord(value.photo)) {
    const photo: PhotoDraft = {
      note: draftString(value.photo.note, 5000),
      categories: draftCategories(value.photo.categories),
    };
    if (photo.note || photo.categories.length) drafts.photo = photo;
  }

  if (isRecord(value.choice)) {
    const promptId = cleanStoredString(value.choice.promptId, 200);
    const choice: ChoiceDraft = {
      promptId: promptId ?? '',
      selected: cleanStoredStringList(value.choice.selected, 20, 300),
      note: draftString(value.choice.note, 2000),
    };
    if (promptId && (choice.selected.length || choice.note)) {
      drafts.choice = choice;
    }
  }

  if (isRecord(value.quick)) {
    const body = draftString(value.quick.body, 20000);
    if (body) drafts.quick = { body };
  }

  return drafts;
}

export function loadInputDrafts(): InputDrafts {
  return normalizeInputDrafts(readJson<unknown>(INPUT_DRAFT_KEY, {}));
}

/**
 * 1方式分の下書きだけを置き換える（undefinedや中身のない下書きで消す）。
 * 他方式の下書きは現在の保存内容から引き継ぐため、全方式が同時に
 * マウントされていても互いを上書きしない。
 * 容量不足などで書けなくても入力自体は続けられるよう、失敗は呼び出し側で無視してよい。
 */
export function saveInputDraft<K extends InputDraftKind>(
  kind: K,
  draft: InputDrafts[K] | undefined,
): boolean {
  const next = normalizeInputDrafts({ ...loadInputDrafts(), [kind]: draft });
  if (Object.keys(next).length === 0) {
    try {
      localStorage.removeItem(INPUT_DRAFT_KEY);
      return true;
    } catch {
      return false;
    }
  }
  return writeJson(INPUT_DRAFT_KEY, next);
}

export function clearInputDraft(kind: InputDraftKind): boolean {
  return saveInputDraft(kind, undefined);
}

/**
 * 保存済み文字列の大きさの目安（バイト相当）。
 * localStorageはUTF-16で保持されるため1文字を2バイトとして数える。
 * ブラウザごとの上限（概ね5〜10MB）や数え方が違うため、正確な残量ではなく
 * 「上限に近づいていないか」を事前に見るための概算。
 */
export function estimateStoredBytes(
  entries: Iterable<readonly [string, string]>,
): number {
  let bytes = 0;
  for (const [key, value] of entries) {
    bytes += (key.length + value.length) * 2;
  }
  return bytes;
}

/** このアプリがlocalStorageへ保存している分だけの概算。読めなければnull。 */
export function loadStoredBytes(): number | null {
  try {
    const entries: Array<readonly [string, string]> = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith('eda2026:')) continue;
      const value = localStorage.getItem(key);
      if (value !== null) entries.push([key, value]);
    }
    return estimateStoredBytes(entries);
  } catch {
    return null;
  }
}

export function clearAllData(): void {
  try {
    [EXPERIENCES_KEY, ANALYSIS_KEY, FEEDBACK_KEY, IDEA_STATE_KEY, IDEA_FEEDBACK_KEY, IDEA_EXPANSION_KEY, YES_NO_SIGNAL_KEY, YES_NO_ANSWERED_KEY, CHOICE_RECENT_KEY, INPUT_DRAFT_KEY].forEach(
      (key) => localStorage.removeItem(key),
    );
  } catch {
    // 保存領域へアクセスできない場合も画面は続行する
  }
}

export function clearExperiences(): void {
  clearAllData();
}

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
