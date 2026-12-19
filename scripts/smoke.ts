import assert from 'node:assert/strict';
import {
  buildAdaptionRequest,
  normalizeAdaptionResult,
  resolveAdaptionProfiles,
  sanitizeDiscoveryFeedback,
  sanitizeExperiences,
  sanitizeIdeaPreferences,
  summarizeSignals,
} from '../api/analyze';
import { buildMockAnalysis } from '@/data/mockAnalysis';
import {
  cleanupAdaptionText,
  normalizeAdaptionHeading,
  parseAdaptionHeadingSections,
} from '@/lib/adaptionOutputCleanup';
import {
  buildIdeaExpansion,
  buildIdeaExpansionPrompt,
  expansionAsIdea,
} from '@/lib/ideaExpansion';
import {
  applyPreferencesToIdeas,
  buildIdeaPreferenceProfile,
  ideaPreferenceScore,
  preferenceSummaryForApi,
} from '@/lib/ideaPreferences';
import {
  estimateStoredBytes,
  MAX_BACKUP_FILE_BYTES,
  normalizeInputDrafts,
  parseBackupJson,
} from '@/services/experienceStorage';
import {
  ANALYSIS_FALLBACK_LABEL,
  fallbackReasonFromServerError,
  isAnalysisFallbackReason,
} from '@/lib/analysisFallback';
import {
  buildDemoReadiness,
  countSemanticSpacePoints,
  STORAGE_GUIDELINE_BYTES,
} from '@/lib/demoReadiness';
import {
  analysisRunActionPlacement,
  analyzedExperienceIds,
  countStaleExperiences,
  displayAnalysisResult,
  isShowingPreviousAnalysisResult,
} from '@/lib/analysisDisplay';
import {
  removeExperience,
  restoreDeletedExperience,
} from '@/lib/experienceUndo';
import {
  hashForPage,
  isCanonicalPageHash,
  isInPageAnchorHash,
  PAGE_IDS,
  pageFromHash,
} from '@/lib/pageHash';
import {
  OFFLINE_BANNER_MESSAGE,
  readOnlineStatus,
  subscribeToOnlineStatus,
} from '@/lib/onlineStatus';
import {
  buildChoiceQuestions,
  buildYesNoPrompts,
} from '@/lib/inputQuestions';
import { createInactivityWatchdog } from '@/lib/inactivityWatchdog';
import type {
  AnalysisResult,
  Experience,
  Idea,
  IdeaFeedback,
} from '@/types/analysis';

/**
 * 軽量smoke test（`npm run smoke`）。
 *
 * テストランナーを新規依存として足さず、既存の直接依存であるViteの
 * SSRロード（scripts/smoke.mjs）でTypeScriptと `@/` エイリアスを解決して
 * 純粋ロジックだけを検証する。ネットワーク・APIキー・保存データには触れない。
 * ここで守りたいのは主に次の4点:
 * - api/analyze の sanitize / normalize が未知・不正な値を外へ通さないこと
 * - mock分析の根拠・反対根拠・feedback反映が入力経験の範囲に収まること
 * - ideaPreferences が反応（verdict × reason）を意図どおり解釈すること
 * - バックアップJSONの検証が壊れた・形式違い・巨大な入力を拒否すること
 */

let passed = 0;

function check(name: string, run: () => void): void {
  try {
    run();
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
  passed += 1;
  console.log(`ok - ${name}`);
}

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue {
  assert.ok(
    typeof value === 'object' && value !== null && !Array.isArray(value),
    'オブジェクトであること',
  );
  return value as RecordValue;
}

function asRecordArray(value: unknown): RecordValue[] {
  assert.ok(Array.isArray(value), '配列であること');
  return value.map(asRecord);
}

function makeExperience(partial: Partial<Experience> & { id: string }): Experience {
  return {
    title: '',
    body: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

function makeIdea(partial: Partial<Idea> & { id: string }): Idea {
  return {
    title: `アイデア${partial.id}`,
    summary: '概要',
    reason: '理由',
    firstStep: '最初の一歩',
    direction: 'practical',
    difficulty: '普通',
    evidenceExperienceIds: ['exp-1'],
    featureLabels: [],
    relatedDiscoveryIds: [],
    ...partial,
  };
}

function makeFeedback(
  partial: Partial<IdeaFeedback> & { ideaId: string },
): IdeaFeedback {
  return {
    ideaTitle: `アイデア${partial.ideaId}`,
    verdict: 'want',
    reasons: [],
    featureLabels: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

/* ------------------------------------------------------------------ */
/* api/analyze: sanitizeExperiences                                    */
/* ------------------------------------------------------------------ */

function testSanitizeExperiences(): void {
  check('sanitizeExperiences: 配列でなければ空配列', () => {
    assert.deepEqual(sanitizeExperiences(undefined), []);
    assert.deepEqual(sanitizeExperiences('experiences'), []);
    assert.deepEqual(sanitizeExperiences({ id: 'exp-1' }), []);
  });

  check('sanitizeExperiences: 不正・重複・空の経験を落とし、写真データを通さない', () => {
    const secret = 'data:image/png;base64,SECRET_PHOTO_DATA';
    const result = sanitizeExperiences([
      null,
      'not-a-record',
      { title: 'idなし' },
      { id: 'empty', title: '  ', body: '' },
      {
        id: ' exp-1 ',
        title: '  アプリを作った  ',
        body: ' 本文 ',
        date: '2026-01-02',
        categories: ['学び', '学び', ' 挑戦 ', ''],
        category: '趣味',
        photo: {
          dataUrl: secret,
          name: 'secret.png',
          description: ' 画面の写真 ',
          aiDescription: 'ボタンが並んでいる',
        },
        answers: {
          yesNo: { cooperation: 'yes', broken: 'maybe' },
          choices: ['何かを作った', '何かを作った'],
          unknownField: '通してはいけない',
        },
        ratings: { fun: 9, difficulty: -2, retry: Number.NaN, unknown: 5 },
        unknownField: secret,
      },
      { id: 'exp-1', title: '重複idは後勝ちにしない' },
      { id: 'exp-2', answers: { choices: ['新しい知識を得た'] } },
    ]);

    assert.equal(result.length, 2);
    const [first, second] = result;
    assert.equal(first.id, 'exp-1');
    assert.equal(first.title, 'アプリを作った');
    assert.equal(first.body, '本文');
    assert.deepEqual(first.categories, ['学び', '挑戦', '趣味']);
    assert.equal(first.photoDescription, '画面の写真\nボタンが並んでいる');
    assert.deepEqual(first.answers, {
      yesNo: { cooperation: 'yes' },
      choices: ['何かを作った'],
    });
    // 評価は0〜5へ丸め、未知キーとNaNは落とす
    assert.deepEqual(first.ratings, { fun: 5, difficulty: 0 });
    // 回答だけの経験も材料として残る
    assert.equal(second.id, 'exp-2');
    assert.deepEqual(second.answers, { choices: ['新しい知識を得た'] });

    const serialized = JSON.stringify(result);
    assert.ok(!serialized.includes(secret), '写真dataUrl・未知フィールドが残らない');
    assert.ok(!serialized.includes('secret.png'), '写真ファイル名が残らない');
    assert.ok(!serialized.includes('通してはいけない'), '未知の回答フィールドが残らない');
  });

  check('sanitizeExperiences: 件数と本文長の上限で丸める', () => {
    const many = Array.from({ length: 70 }, (_, index) => ({
      id: `exp-${index}`,
      title: '経験',
    }));
    assert.equal(sanitizeExperiences(many).length, 60);

    const [long] = sanitizeExperiences([
      { id: 'long', body: 'あ'.repeat(7000) },
    ]);
    assert.equal(long.body.length, 6000);
  });
}

/* ------------------------------------------------------------------ */
/* api/analyze: summarizeSignals / sanitizeIdeaPreferences ほか        */
/* ------------------------------------------------------------------ */

function testSummarizeSignals(): void {
  check('summarizeSignals: 未知フィールドを通さず、数値とenumを丸める', () => {
    assert.equal(summarizeSignals(undefined), undefined);
    assert.equal(summarizeSignals([]), undefined);

    const secret = 'data:image/png;base64,SECRET_IN_SIGNALS';
    const summary = asRecord(
      summarizeSignals({
        method: 'unknown-method',
        unknownField: secret,
        emotions: [
          {
            experienceId: 'exp-1',
            valence: 5,
            arousal: -1,
            labels: ['楽しい', '楽しい'],
            confidence: 'とても高い',
            source: 'unknown-source',
            evidence: ['楽しかった'],
            photo: { dataUrl: secret },
          },
          { experienceId: '', valence: 0 },
        ],
        novelty: [
          {
            experienceId: 'exp-2',
            noveltyScore: 2,
            reasons: ['初めてのカテゴリ'],
            nearestExperienceIds: ['exp-1'],
            confidence: '中',
            method: 'embedding-distance',
          },
        ],
        embedding: {
          model: 'test-model',
          source: 'embedding',
          closePairs: [
            {
              aExperienceId: 'exp-1',
              bExperienceId: 'exp-2',
              similarity: 3,
              relation: 'unknown-relation',
            },
          ],
        },
        limitations: ['記録が少ない', '記録が少ない'],
      }),
    );

    assert.equal(summary.method, undefined);
    const emotions = asRecordArray(summary.emotions);
    assert.equal(emotions.length, 1, 'experienceIdのない感情は落とす');
    assert.equal(emotions[0].valence, 1);
    assert.equal(emotions[0].arousal, 0);
    assert.deepEqual(emotions[0].labels, ['楽しい']);
    assert.equal(emotions[0].confidence, '低');
    assert.equal(emotions[0].source, 'text-rule');

    const novelty = asRecordArray(summary.novelty);
    assert.equal(novelty[0].noveltyScore, 1);
    assert.equal(novelty[0].method, 'embedding-distance');

    const embedding = asRecord(summary.embedding);
    const closePairs = asRecordArray(embedding.closePairs);
    assert.equal(closePairs[0].similarity, 1);
    assert.equal(closePairs[0].relation, 'close');
    assert.deepEqual(summary.limitations, ['記録が少ない']);
    assert.ok(!JSON.stringify(summary).includes(secret));
  });

  check('sanitizeIdeaPreferences: 反応がなければundefined、あれば許可した形だけ通す', () => {
    assert.equal(sanitizeIdeaPreferences(undefined), undefined);
    assert.equal(sanitizeIdeaPreferences({ feedbackCount: 0 }), undefined);

    const preferences = asRecord(
      sanitizeIdeaPreferences({
        feedbackCount: 3.9,
        summary: '要約',
        likedDirections: [
          { direction: 'unexpected', score: 500 },
          { direction: 'unknown', score: 1 },
        ],
        avoidedLabels: [{ label: ' 対話 ', score: -2 }],
        preferredDifficulty: 'とても難しい',
        reasonCounts: { fresh: 2.7, 'too-hard': 1, unknown: 99 },
        unknownField: '通してはいけない',
      }),
    );

    assert.equal(preferences.feedbackCount, 3);
    assert.deepEqual(preferences.likedDirections, [
      { direction: 'unexpected', score: 100 },
    ]);
    assert.deepEqual(preferences.avoidedLabels, [{ label: '対話', score: -2 }]);
    assert.equal(preferences.preferredDifficulty, undefined);
    assert.deepEqual(preferences.reasonCounts, { fresh: 2, 'too-hard': 1 });
    assert.match(String(preferences.note), /性格・能力の判定ではありません/);
    assert.ok(!JSON.stringify(preferences).includes('通してはいけない'));
  });

  check('sanitizeDiscoveryFeedback: 空ならundefined、重複と件数を丸める', () => {
    assert.equal(sanitizeDiscoveryFeedback(undefined), undefined);
    assert.equal(
      sanitizeDiscoveryFeedback({ fits: [], slightlyOff: [], doesNotFit: [] }),
      undefined,
    );
    const feedback = asRecord(
      sanitizeDiscoveryFeedback({
        fits: ['仮説A', '仮説A', ' 仮説B '],
        doesNotFit: Array.from({ length: 10 }, (_, i) => `仮説${i}`),
      }),
    );
    assert.deepEqual(feedback.fits, ['仮説A', '仮説B']);
    assert.deepEqual(feedback.slightlyOff, []);
    assert.equal((feedback.doesNotFit as unknown[]).length, 6);
  });
}

/* ------------------------------------------------------------------ */
/* api/analyze: buildAdaptionRequest / normalizeAdaptionResult         */
/* ------------------------------------------------------------------ */

interface NormalizedDiscovery {
  id: string;
  title: string;
  description: string;
  reason?: string;
  evidenceExperienceIds: string[];
  counterEvidenceExperienceIds: string[];
  confidence: string;
  kind: string;
  uncertainty: string;
}

interface NormalizedIdea {
  id: string;
  title: string;
  summary: string;
  reason: string;
  firstStep: string;
  direction: string;
  difficulty: string;
  evidenceExperienceIds: string[];
  featureLabels: string[];
  relatedDiscoveryIds: string[];
}

interface NormalizedResult {
  discoveries: NormalizedDiscovery[];
  ideas: NormalizedIdea[];
  analyzedAt: string;
  source: string;
  inputExperienceIds: string[];
}

function normalize(payload: unknown, experiences = sanitizeExperiences([
  { id: 'exp-1', title: '一人で作った' },
  { id: 'exp-2', title: '友達と相談した' },
  { id: 'exp-3', title: '旅をした' },
])): NormalizedResult {
  return normalizeAdaptionResult(
    payload,
    experiences,
    '2026-01-03T00:00:00.000Z',
  ) as unknown as NormalizedResult;
}

function modelPayload(discoveries: unknown[], ideas: unknown[]): unknown {
  return { output_text: JSON.stringify({ discoveries, ideas }) };
}

function testBuildAdaptionRequest(): void {
  check('buildAdaptionRequest: 説明文だけを送り、根拠IDの指示を含む', () => {
    const secret = 'data:image/png;base64,SECRET_PHOTO_DATA';
    const experiences = sanitizeExperiences([
      {
        id: 'exp-1',
        title: '写真の経験',
        photo: { dataUrl: secret, description: '海の写真' },
      },
    ]);
    const request = buildAdaptionRequest(
      experiences,
      undefined,
      'test-model',
      sanitizeIdeaPreferences({ feedbackCount: 1, summary: '要約' }),
      sanitizeDiscoveryFeedback({ doesNotFit: ['前回の仮説'] }),
    );

    assert.equal(request.model, 'test-model');
    assert.match(String(request.instructions), /evidenceExperienceIds/);
    assert.match(String(request.instructions), /counterEvidenceExperienceIds/);
    assert.match(String(request.instructions), /性格・能力・健康状態を断定しない/);

    const input = asRecord(JSON.parse(String(request.input)));
    assert.ok(JSON.stringify(input).includes('海の写真'));
    assert.ok(!JSON.stringify(request).includes(secret));
    assert.deepEqual(asRecord(input.discoveryFeedback).doesNotFit, ['前回の仮説']);
  });
}

function testResolveAdaptionProfiles(): void {
  check('resolveAdaptionProfiles: 共通キーでA側が使え、未設定ならキーなし', () => {
    const [withShared] = resolveAdaptionProfiles({ ADAPTION_API_KEY: ' test-key ' });
    assert.equal(withShared.id, 'a');
    assert.equal(withShared.perspective, 'discovery');
    assert.equal(withShared.apiKey, 'test-key');
    const [withoutKey] = resolveAdaptionProfiles({});
    assert.equal(withoutKey.apiKey, undefined);
    const [withDedicated] = resolveAdaptionProfiles({
      ADAPTION_API_KEY: 'shared-key',
      ADAPTION_API_KEY_A: 'a-key',
      ADAPTION_MODEL_A: 'a-model',
    });
    assert.equal(withDedicated.apiKey, 'a-key');
    assert.equal(withDedicated.model, 'a-model');
  });
}

function testNormalizeAdaptionResult(): void {
  const validDiscovery = {
    title: '一人で深める傾向',
    description: '説明',
    reason: '理由',
    evidenceExperienceIds: ['exp-1', 'ghost', 'exp-1'],
    counterEvidenceExperienceIds: ['exp-2', 'exp-1', 'ghost'],
    confidence: 'とても高い',
    kind: 'unknown-kind',
  };
  const validIdea = {
    title: '小さく試す',
    summary: '概要',
    reason: '理由',
    firstStep: '最初の一歩',
    direction: 'unknown-direction',
    difficulty: 'とても難しい',
    evidenceExperienceIds: ['exp-1', 'ghost'],
    featureLabels: ['小さく始める', '小さく始める'],
    relatedDiscoveryIndexes: [0, 1, 99, -1, 0],
  };

  check('normalizeAdaptionResult: 実在しない根拠・重複・不正enumを正規化する', () => {
    const result = normalize(
      modelPayload(
        [
          validDiscovery,
          // 根拠が実在しない発見は落とす（index 1）
          { ...validDiscovery, title: '根拠なし', evidenceExperienceIds: ['ghost'] },
          // 同じタイトル＋根拠の重複は落とす
          validDiscovery,
        ],
        [
          validIdea,
          { ...validIdea, title: '根拠なしアイデア', evidenceExperienceIds: ['ghost'] },
          { ...validIdea, title: '一歩なし', firstStep: '' },
        ],
      ),
    );

    assert.equal(result.source, 'api');
    assert.equal(result.analyzedAt, '2026-01-03T00:00:00.000Z');
    assert.deepEqual(result.inputExperienceIds, ['exp-1', 'exp-2', 'exp-3']);

    assert.equal(result.discoveries.length, 1);
    const [discovery] = result.discoveries;
    assert.deepEqual(discovery.evidenceExperienceIds, ['exp-1']);
    // 反対根拠から、根拠と重なるIDと実在しないIDを除く
    assert.deepEqual(discovery.counterEvidenceExperienceIds, ['exp-2']);
    assert.equal(discovery.confidence, '低');
    assert.equal(discovery.kind, 'hidden');
    assert.match(discovery.uncertainty, /当てはまらない可能性/);

    assert.equal(result.ideas.length, 1);
    const [idea] = result.ideas;
    assert.deepEqual(idea.evidenceExperienceIds, ['exp-1']);
    assert.equal(idea.direction, 'practical');
    assert.equal(idea.difficulty, '普通');
    assert.deepEqual(idea.featureLabels, ['小さく始める']);
    // 落とした発見（index 1）や範囲外indexへの関連は付けない
    assert.deepEqual(idea.relatedDiscoveryIds, [discovery.id]);
  });

  check('normalizeAdaptionResult: IDは内容から安定して決まる', () => {
    const payload = modelPayload([validDiscovery], [validIdea]);
    const first = normalize(payload);
    const second = normalize(payload);
    assert.equal(first.discoveries[0].id, second.discoveries[0].id);
    assert.equal(first.ideas[0].id, second.ideas[0].id);

    const renamed = normalize(
      modelPayload([{ ...validDiscovery, title: '別の仮説' }], [validIdea]),
    );
    assert.notEqual(first.discoveries[0].id, renamed.discoveries[0].id);
  });

  check('normalizeAdaptionResult: コードフェンス付きJSONも読める', () => {
    const fenced = {
      output_text: `\`\`\`json\n${JSON.stringify({
        discoveries: [validDiscovery],
        ideas: [validIdea],
      })}\n\`\`\``,
    };
    assert.equal(normalize(fenced).discoveries.length, 1);
  });

  check('adaptionOutputCleanup: 簡体字を日本語へ寄せ、日本語の字を壊さない', () => {
    assert.equal(
      cleanupAdaptionText('归属、怀疑、体验、经验、关系、发现、变化'),
      '帰属、懐疑、体験、経験、関係、発見、変化',
    );
    assert.equal(
      cleanupAdaptionText('帰属、懐疑、体験、経験、関係、発見、変化'),
      '帰属、懐疑、体験、経験、関係、発見、変化',
    );
    assert.equal(cleanupAdaptionText('属・疑・体はそのまま'), '属・疑・体はそのまま');
  });

  check('adaptionOutputCleanup: 見出し誤記と番号ゆれを吸収する', () => {
    assert.equal(normalizeAdaptionHeading('5. 変化度と不変化性'), 'uncertainty');
    assert.equal(normalizeAdaptionHeading('【確信度と不確実性】'), 'uncertainty');
    const sections = parseAdaptionHeadingSections([
      '1. つながりの全体像',
      '全体像の本文',
      '5. 変化度と不変化性',
      'まだ分からない点',
      '知らない見出し',
      '落とさない本文',
    ].join('\n'));
    assert.equal(sections.find((section) => section.key === 'overview')?.body, '全体像の本文');
    assert.match(sections.find((section) => section.key === 'uncertainty')?.body ?? '', /まだ分からない点/);
    assert.match(sections.map((section) => section.body).join('\n'), /落とさない本文/);
  });

  check('normalizeAdaptionResult: JSON内文字列を整形し、根拠IDは変えない', () => {
    const experiences = sanitizeExperiences([
      { id: 'exp-体验-1', title: '一人で作った' },
      { id: 'exp-2', title: '友達と相談した' },
    ]);
    const result = normalize(
      modelPayload(
        [{
          ...validDiscovery,
          title: '体验と经验の关系',
          description: '归属と怀疑を含む发现',
          reason: '实际の变化',
          evidenceExperienceIds: ['exp-体验-1'],
          counterEvidenceExperienceIds: ['exp-2'],
          uncertainty: '不确定性が高い',
        }],
        [{
          ...validIdea,
          title: '体验を広げる',
          summary: '经验同士の关系を使う',
          reason: '发现を试す',
          firstStep: '小さく开始する',
          evidenceExperienceIds: ['exp-体验-1'],
          featureLabels: ['体验', '关系'],
          difficulty: '难しい',
        }],
      ),
      experiences,
    );

    assert.deepEqual(result.inputExperienceIds, ['exp-体验-1', 'exp-2']);
    assert.equal(result.discoveries[0].title, '体験と経験の関係');
    assert.equal(result.discoveries[0].description, '帰属と懐疑を含む発見');
    assert.deepEqual(result.discoveries[0].evidenceExperienceIds, ['exp-体验-1']);
    assert.equal(result.discoveries[0].uncertainty, '不確実性が高い');
    assert.equal(result.ideas[0].title, '体験を広げる');
    assert.equal(result.ideas[0].difficulty, '難しい');
    assert.deepEqual(result.ideas[0].featureLabels, ['体験', '関係']);
    assert.deepEqual(result.ideas[0].evidenceExperienceIds, ['exp-体验-1']);
  });

  check('normalizeAdaptionResult: 見出し文章形式も発見・アイデアとして拾う', () => {
    const result = normalize({
      output_text: [
        '1. つながりの全体像',
        'E1とE2は、体验を一人で深める時間と人へ広げる時間がつながっている。',
        '2. リンク一覧',
        'E1-E2: 作ることと相談することの关系。強さは中。',
        '3. 結ばなかった記録と理由',
        'E3は根拠として弱い。',
        '4. 背景にある傾向（仮説）',
        '一人で深めてから人と広げる傾向',
        '5. 変化度と不変化性',
        '確信度: 中。经验の数が少ないため不确定性が残る。',
        '6. 発展した新しいアイデア',
        '小さな共有会',
        '最初の一歩: 15分だけ作ったものを見せる。',
      ].join('\n'),
    });

    assert.equal(result.discoveries.length, 1);
    assert.match(result.discoveries[0].title, /一人で深めてから人と広げる傾向/);
    assert.match(result.discoveries[0].description, /体験を一人で深める/);
    assert.deepEqual(result.discoveries[0].evidenceExperienceIds, ['exp-1', 'exp-2']);
    assert.deepEqual(result.discoveries[0].counterEvidenceExperienceIds, ['exp-3']);
    assert.equal(result.discoveries[0].confidence, '中');
    assert.match(result.discoveries[0].uncertainty, /経験の数が少ないため不確実性/);
    assert.equal(result.ideas.length, 1);
    assert.equal(result.ideas[0].title, '小さな共有会');
    assert.match(result.ideas[0].firstStep, /15分だけ/);
    assert.deepEqual(result.ideas[0].relatedDiscoveryIds, [result.discoveries[0].id]);
  });

  check('normalizeAdaptionResult: 有効な発見・アイデアがなければ例外（モックへ戻す）', () => {
    assert.throws(
      () => normalize(modelPayload([], [validIdea])),
      /有効な発見またはアイデアがありません/,
    );
    assert.throws(
      () => normalize(modelPayload([validDiscovery], [])),
      /有効な発見またはアイデアがありません/,
    );
    assert.throws(
      () => normalize({ output_text: 'JSONではない応答' }),
      /JSONを取り出せませんでした/,
    );
  });
}

/* ------------------------------------------------------------------ */
/* mock分析: 根拠・反対根拠・feedback                                  */
/* ------------------------------------------------------------------ */

const mockExperiences: Experience[] = [
  makeExperience({
    id: 'solo-1',
    title: '一人でアプリを作った',
    body: '独学で自分から始めて、反応を見て改善した。作るのが楽しかった。',
    date: '2026-01-01',
    createdAt: '2026-01-01T00:00:00.000Z',
  }),
  makeExperience({
    id: 'group-1',
    title: '友達と読書会を開いた',
    body: '友達と一緒に相談しながら意見を聞いた。協力するのが嬉しかった。',
    date: '2026-02-01',
    createdAt: '2026-02-01T00:00:00.000Z',
  }),
  makeExperience({
    id: 'make-2',
    title: 'デザインを作り直した',
    body: '写真と旅について学び、気づいてやり方を変えた。その後できるようになった。',
    date: '2026-03-01',
    createdAt: '2026-03-01T00:00:00.000Z',
  }),
];

function testMockAnalysis(): void {
  check('mock分析: 根拠・反対根拠は入力経験だけを指し、重ならない', () => {
    const result = buildMockAnalysis(mockExperiences);
    const inputIds = new Set(mockExperiences.map((e) => e.id));

    assert.equal(result.source, 'mock');
    assert.deepEqual(result.inputExperienceIds, [...inputIds]);
    assert.ok(result.discoveries.length > 0);

    for (const discovery of result.discoveries) {
      assert.ok(discovery.evidenceExperienceIds.length > 0, discovery.title);
      for (const id of discovery.evidenceExperienceIds) {
        assert.ok(inputIds.has(id), `${discovery.title} の根拠 ${id}`);
      }
      for (const id of discovery.counterEvidenceExperienceIds ?? []) {
        assert.ok(inputIds.has(id), `${discovery.title} の反対根拠 ${id}`);
        assert.ok(
          !discovery.evidenceExperienceIds.includes(id),
          '根拠と反対根拠が重ならない',
        );
      }
      // 言葉一致だけのデモ分析で「高」は付けない
      assert.notEqual(discovery.confidence, '高');
    }

    const contradiction = result.discoveries.find(
      (d) => d.kind === 'contradiction',
    );
    assert.ok(contradiction, '一人／共同の両方があると矛盾・両面の発見が出る');
    assert.ok(contradiction.evidenceExperienceIds.includes('solo-1'));
    assert.ok(
      (contradiction.counterEvidenceExperienceIds ?? []).includes('group-1'),
    );
  });

  check('mock分析: アイデアは3方向そろい、根拠と関連発見が実在する', () => {
    const result = buildMockAnalysis(mockExperiences);
    const inputIds = new Set(mockExperiences.map((e) => e.id));
    const discoveryIds = new Set(result.discoveries.map((d) => d.id));

    assert.deepEqual(
      new Set(result.ideas.map((idea) => idea.direction)),
      new Set(['practical', 'exploratory', 'unexpected']),
    );
    for (const idea of result.ideas) {
      assert.ok((idea.evidenceExperienceIds ?? []).length > 0, idea.title);
      for (const id of idea.evidenceExperienceIds ?? []) {
        assert.ok(inputIds.has(id), `${idea.title} の根拠 ${id}`);
      }
      for (const id of idea.relatedDiscoveryIds ?? []) {
        assert.ok(discoveryIds.has(id), `${idea.title} の関連発見 ${id}`);
      }
      assert.ok(idea.firstStep.length > 0);
    }
  });

  check('mock分析: 空入力と、共通点が見つからない入力を無理に断定しない', () => {
    const empty = buildMockAnalysis([]);
    assert.deepEqual(empty.discoveries, []);
    assert.deepEqual(empty.ideas, []);
    assert.deepEqual(empty.inputExperienceIds, []);

    const noMatch = buildMockAnalysis([
      makeExperience({ id: 'rain-1', title: '雨の日', body: '今日は雨だった。' }),
    ]);
    assert.equal(noMatch.discoveries.length, 1);
    assert.equal(noMatch.discoveries[0].confidence, '低');
    assert.deepEqual(noMatch.discoveries[0].evidenceExperienceIds, ['rain-1']);
  });

  check('mock分析: 前回feedbackで並び順と確信度・uncertaintyが変わる', () => {
    const base = buildMockAnalysis(mockExperiences);
    const firstTitle = base.discoveries[0].title;
    const lastTitle = base.discoveries[base.discoveries.length - 1].title;
    assert.notEqual(firstTitle, lastTitle);

    const rerun = buildMockAnalysis(mockExperiences, undefined, undefined, {
      fits: [lastTitle],
      slightlyOff: [],
      doesNotFit: [firstTitle],
    });
    assert.equal(rerun.discoveries[0].title, lastTitle, '「当てはまる」が前へ');
    const demoted = rerun.discoveries[rerun.discoveries.length - 1];
    assert.equal(demoted.title, firstTitle, '「当てはまらない」が後ろへ');
    assert.equal(demoted.confidence, '低');
    assert.match(demoted.uncertainty ?? '', /当てはまらない/);

    const slightlyOff = buildMockAnalysis(
      mockExperiences,
      undefined,
      undefined,
      { fits: [], slightlyOff: [firstTitle], doesNotFit: [] },
    );
    const adjusted = slightlyOff.discoveries.find((d) => d.title === firstTitle);
    assert.match(adjusted?.uncertainty ?? '', /少し違う/);
  });

  check('mock分析: ideaPreferencesがアイデアの並びと説明へ反映される', () => {
    const profile = buildIdeaPreferenceProfile({
      'idea-old': makeFeedback({
        ideaId: 'idea-old',
        verdict: 'want',
        reasons: ['fresh'],
        direction: 'unexpected',
        difficulty: '普通',
        featureLabels: ['視点の切り替え'],
      }),
    });
    const result = buildMockAnalysis(mockExperiences, undefined, profile);
    assert.equal(result.ideas[0].direction, 'unexpected');
    assert.match(result.ideas[0].preferenceNote ?? '', /新鮮/);
  });
}

/* ------------------------------------------------------------------ */
/* ideaPreferences: 反応の解釈                                         */
/* ------------------------------------------------------------------ */

function testIdeaPreferences(): void {
  check('ideaPreferences: 反応がなければ好みを作らず、アイデアも変えない', () => {
    const profile = buildIdeaPreferenceProfile({});
    assert.equal(profile.feedbackCount, 0);
    assert.match(profile.summary, /材料が少ない/);
    assert.equal(preferenceSummaryForApi(profile), undefined);

    const ideas = [makeIdea({ id: 'a' })];
    assert.equal(applyPreferencesToIdeas(ideas, profile), ideas);
    assert.equal(ideaPreferenceScore(ideas[0], profile), 0);
  });

  check('ideaPreferences: reasonはverdictとセットで解釈する', () => {
    const profile = buildIdeaPreferenceProfile({
      // 「新鮮」でも興味なしなら歓迎とは数えない。「難しすぎる」は数える
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'not-interested',
        reasons: ['fresh', 'too-hard'],
        direction: 'unexpected',
        difficulty: '難しい',
        featureLabels: ['意外な組み合わせ'],
        updatedAt: '2026-01-03T00:00:00.000Z',
      }),
      // 「やってみたい」＋「難しすぎる」は避けたい理由として数えない
      b: makeFeedback({
        ideaId: 'b',
        verdict: 'want',
        reasons: ['fits-me', 'too-hard'],
        direction: 'practical',
        difficulty: '易しい',
        featureLabels: ['小さく始める'],
        updatedAt: '2026-01-02T00:00:00.000Z',
      }),
      c: makeFeedback({
        ideaId: 'c',
        verdict: 'slightly-off',
        reasons: ['already-done'],
        direction: 'exploratory',
        difficulty: '普通',
        featureLabels: ['対話'],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    });

    assert.equal(profile.feedbackCount, 3);
    assert.equal(profile.reasonCounts.fresh, undefined);
    assert.equal(profile.reasonCounts['too-hard'], 1);
    assert.equal(profile.reasonCounts['fits-me'], 1);
    assert.equal(profile.reasonCounts['already-done'], 1);

    assert.deepEqual(
      profile.likedDirections.map((d) => d.direction),
      ['practical'],
    );
    assert.deepEqual(
      new Set((profile.avoidedDirections ?? []).map((d) => d.direction)),
      new Set(['unexpected', 'exploratory']),
    );
    assert.deepEqual(
      profile.likedLabels.map((l) => l.label),
      ['小さく始める'],
    );
    assert.equal(profile.preferredDifficulty, '易しい');
    assert.match(profile.summary, /難しさ・時間のかかりすぎを避けたい/);

    const forApi = asRecord(preferenceSummaryForApi(profile));
    assert.equal(forApi.feedbackCount, 3);
    assert.match(String(forApi.note), /性格・能力の判定ではありません/);
  });

  check('ideaPreferences: 新しい反応ほど重く見る', () => {
    const wantNewer = buildIdeaPreferenceProfile({
      old: makeFeedback({
        ideaId: 'old',
        verdict: 'not-interested',
        direction: 'practical',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      new: makeFeedback({
        ideaId: 'new',
        verdict: 'want',
        direction: 'practical',
        updatedAt: '2026-01-02T00:00:00.000Z',
      }),
    });
    assert.deepEqual(
      wantNewer.likedDirections.map((d) => d.direction),
      ['practical'],
    );

    const rejectedNewer = buildIdeaPreferenceProfile({
      old: makeFeedback({
        ideaId: 'old',
        verdict: 'want',
        direction: 'practical',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      new: makeFeedback({
        ideaId: 'new',
        verdict: 'not-interested',
        direction: 'practical',
        updatedAt: '2026-01-02T00:00:00.000Z',
      }),
    });
    assert.deepEqual(rejectedNewer.likedDirections, []);
    assert.deepEqual(
      (rejectedNewer.avoidedDirections ?? []).map((d) => d.direction),
      ['practical'],
    );
  });

  check('ideaPreferences: 難しすぎる反応で最初の一歩を小さくする', () => {
    const profile = buildIdeaPreferenceProfile({
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'not-interested',
        reasons: ['too-hard', 'time-consuming'],
        direction: 'practical',
      }),
    });
    const [normal, hard] = applyPreferencesToIdeas(
      [
        makeIdea({ id: 'normal', difficulty: '普通' }),
        makeIdea({ id: 'hard', difficulty: '難しい' }),
      ],
      profile,
    );
    // どちらも一段易しくなり、15分の小さな一歩になる（並びは元の順のまま）
    assert.equal(normal.difficulty, '易しい');
    assert.equal(hard.difficulty, '普通');
    assert.match(normal.firstStep, /^まずは15分だけ小さく試す：/);
    assert.match(normal.preferenceNote ?? '', /最初の一歩を小さくしました/);

    // rewrite:false では文面を変えず並び替えだけ行う
    const [unchanged] = applyPreferencesToIdeas(
      [makeIdea({ id: 'normal', difficulty: '普通' })],
      profile,
      { rewrite: false },
    );
    assert.equal(unchanged.difficulty, '普通');
    assert.equal(unchanged.firstStep, '最初の一歩');
  });

  check('ideaPreferences: 新鮮・既にやった・避けたい方向を並びと文面へ反映する', () => {
    const freshProfile = buildIdeaPreferenceProfile({
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'want',
        reasons: ['fresh'],
        direction: 'unexpected',
        featureLabels: ['視点の切り替え'],
      }),
    });
    const freshIdeas = applyPreferencesToIdeas(
      [
        makeIdea({ id: 'practical', direction: 'practical' }),
        makeIdea({
          id: 'unexpected',
          direction: 'unexpected',
          featureLabels: ['視点の切り替え'],
        }),
      ],
      freshProfile,
    );
    assert.equal(freshIdeas[0].id, 'unexpected');
    assert.match(freshIdeas[0].preferenceNote ?? '', /新鮮/);
    assert.ok(
      ideaPreferenceScore(freshIdeas[0], freshProfile) >
        ideaPreferenceScore(freshIdeas[1], freshProfile),
    );

    const repeatProfile = buildIdeaPreferenceProfile({
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'slightly-off',
        reasons: ['already-done'],
        direction: 'exploratory',
      }),
    });
    const [repeated] = applyPreferencesToIdeas(
      [makeIdea({ id: 'x', direction: 'exploratory' })],
      repeatProfile,
    );
    assert.match(repeated.summary, /繰り返しではなく/);
    assert.match(repeated.preferenceNote ?? '', /既にやった/);

    const avoidedProfile = buildIdeaPreferenceProfile({
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'not-interested',
        reasons: ['not-now'],
        direction: 'exploratory',
        featureLabels: ['対話'],
      }),
    });
    const ordered = applyPreferencesToIdeas(
      [
        makeIdea({ id: 'avoided', direction: 'exploratory', featureLabels: ['対話'] }),
        makeIdea({ id: 'neutral', direction: 'practical' }),
      ],
      avoidedProfile,
    );
    assert.equal(ordered[0].id, 'neutral');
    assert.match(ordered[1].preferenceNote ?? '', /後ろに置いています/);
    // 特徴ラベルが無くても、避けたい方向そのものが減点になる
    assert.ok(
      ideaPreferenceScore(
        makeIdea({ id: 'avoided-direction', direction: 'exploratory' }),
        avoidedProfile,
      ) < 0,
    );
  });

  check('ideaPreferences: scoreは難しさ回避と新鮮さ歓迎を反映する', () => {
    const profile = buildIdeaPreferenceProfile({
      a: makeFeedback({
        ideaId: 'a',
        verdict: 'want',
        reasons: ['fresh'],
        direction: 'unexpected',
      }),
      b: makeFeedback({
        ideaId: 'b',
        verdict: 'not-interested',
        reasons: ['too-hard'],
        direction: 'practical',
        updatedAt: '2025-12-31T00:00:00.000Z',
      }),
    });
    const hard = makeIdea({ id: 'hard', direction: 'practical', difficulty: '難しい' });
    const easy = makeIdea({ id: 'easy', direction: 'practical', difficulty: '易しい' });
    assert.ok(
      ideaPreferenceScore(hard, profile) < ideaPreferenceScore(easy, profile),
      '「難しすぎる」反応があると難しい案のscoreが下がる',
    );

    const unexpected = makeIdea({ id: 'u', direction: 'unexpected' });
    const exploratory = makeIdea({ id: 'e', direction: 'exploratory' });
    assert.ok(
      ideaPreferenceScore(unexpected, profile) >
        ideaPreferenceScore(exploratory, profile),
      '「新鮮」反応があると意外な組み合わせのscoreが上がる',
    );
  });
}

/* ------------------------------------------------------------------ */
/* experienceStorage: parseBackupJson（バックアップ読み込みの検証）     */
/* ------------------------------------------------------------------ */

function makeBackup(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    exportedAt: '2026-12-17T00:00:00.000Z',
    experiences: [
      {
        id: 'exp-1',
        title: 'アプリを作った',
        body: '小さく作って試した',
        categories: ['挑戦'],
        photo: { dataUrl: 'data:image/jpeg;base64,AAAA', name: 'photo.jpg' },
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'exp-2',
        title: '写真だけの記録',
        body: '',
        // 既存normalize方針: data:image/ でない写真は写真だけ落とし、経験は残す
        photo: { dataUrl: 'https://example.invalid/photo.jpg' },
        createdAt: '2026-12-02T00:00:00.000Z',
      },
    ],
    analysisResult: {
      discoveries: [
        {
          id: 'd-1',
          title: '小さく試す',
          description: 'まず試してから広げている',
          evidenceExperienceIds: ['exp-1'],
        },
      ],
      ideas: [
        {
          id: 'idea-1',
          title: '1日試作',
          summary: '1日で試作品を作る',
          reason: '小さく試す傾向に合う',
          firstStep: 'テーマを1つ決める',
        },
      ],
      analyzedAt: '2026-12-03T00:00:00.000Z',
      source: 'mock',
      inputExperienceIds: ['exp-1', 'exp-2'],
    },
    discoveryFeedback: { 'd-1': 'fits' },
    ideaStates: { 'idea-1': { saved: true, status: '気になる' } },
    ideaFeedback: {
      'idea-1': {
        ideaId: 'idea-1',
        ideaTitle: '1日試作',
        verdict: 'want',
        reasons: ['fits-me'],
        featureLabels: [],
        updatedAt: '2026-12-03T00:00:00.000Z',
      },
    },
    ...overrides,
  });
}

function testParseBackupJson(): void {
  check('parseBackupJson: export形式を経験・分析・反応・状態ごと復元できる', () => {
    const result = parseBackupJson(makeBackup());
    assert.ok(result.ok);
    assert.equal(result.exportedAt, '2026-12-17T00:00:00.000Z');
    assert.equal(result.data.experiences.length, 2);
    assert.equal(
      result.data.experiences[0].photo?.dataUrl,
      'data:image/jpeg;base64,AAAA',
    );
    assert.equal(result.data.experiences[1].photo, undefined);
    assert.equal(result.data.analysisResult?.discoveries[0].title, '小さく試す');
    // 旧データ（fallbackReasonなし）は通常のデモ分析としてそのまま読める
    assert.equal(result.data.analysisResult?.fallbackReason, undefined);
    assert.equal(result.data.analysisResult?.ideas[0].title, '1日試作');
    assert.deepEqual(result.data.discoveryFeedback, { 'd-1': 'fits' });
    assert.deepEqual(result.data.ideaStates, {
      'idea-1': { saved: true, status: '気になる' },
    });
    assert.equal(result.data.ideaFeedback['idea-1'].verdict, 'want');
  });

  check('parseBackupJson: 空のバックアップ（分析なし）も復元できる', () => {
    const result = parseBackupJson(
      makeBackup({
        experiences: [],
        analysisResult: null,
        discoveryFeedback: {},
        ideaStates: {},
        ideaFeedback: {},
      }),
    );
    assert.ok(result.ok);
    assert.deepEqual(result.data.experiences, []);
    assert.equal(result.data.analysisResult, null);
  });

  check('parseBackupJson: 壊れたJSONと巨大な入力を拒否する', () => {
    assert.equal(parseBackupJson('{not json').ok, false);
    assert.equal(parseBackupJson('').ok, false);
    assert.equal(parseBackupJson(' '.repeat(MAX_BACKUP_FILE_BYTES + 1)).ok, false);
  });

  check('parseBackupJson: 形式違いを部分復元せず拒否する', () => {
    const invalidBackups = [
      '[]',
      '"backup"',
      JSON.stringify({ experiences: [] }),
      makeBackup({ experiences: 'exp-1' }),
      makeBackup({ experiences: [{ title: 'idなし' }] }),
      makeBackup({
        experiences: [
          { id: 'exp-1', title: 'a', body: '', createdAt: '2026-12-01T00:00:00.000Z' },
          { id: 'exp-1', title: 'b', body: '', createdAt: '2026-12-01T00:00:00.000Z' },
        ],
      }),
      makeBackup({ analysisResult: { discoveries: [], ideas: [] } }),
      makeBackup({ analysisResult: 'result' }),
      makeBackup({ discoveryFeedback: { 'd-1': 'maybe' } }),
      makeBackup({ ideaStates: { 'idea-1': { saved: true, status: '不明' } } }),
      makeBackup({
        ideaFeedback: {
          'idea-1': {
            ideaId: 'idea-1',
            ideaTitle: '1日試作',
            verdict: 'want',
            reasons: ['unknown-reason'],
            featureLabels: [],
            updatedAt: '2026-12-03T00:00:00.000Z',
          },
        },
      }),
    ];
    for (const text of invalidBackups) {
      assert.equal(parseBackupJson(text).ok, false, text.slice(0, 80));
    }
  });
}

function testAnalysisFallback(): void {
  check('fallbackReason: サーバーのエラーコードを種別へ分類できる', () => {
    assert.equal(fallbackReasonFromServerError('ADAPTION_NOT_CONFIGURED', 503), 'not-configured');
    assert.equal(fallbackReasonFromServerError('ADAPTION_UPSTREAM_ERROR', 502), 'connection-failed');
    assert.equal(fallbackReasonFromServerError('ADAPTION_INVALID_RESPONSE', 502), 'invalid-response');
    assert.equal(fallbackReasonFromServerError('ADAPTION_TIMEOUT', 504), 'timeout');
    assert.equal(fallbackReasonFromServerError('INVALID_REQUEST', 400), 'unknown');
    // コードなし: ローカルでAPIに届かない404は接続失敗、504は時間切れ
    assert.equal(fallbackReasonFromServerError(undefined, 404), 'connection-failed');
    assert.equal(fallbackReasonFromServerError(undefined, 504), 'timeout');
    assert.equal(fallbackReasonFromServerError('SOMETHING_ELSE', 403), 'unknown');
    for (const reason of Object.keys(ANALYSIS_FALLBACK_LABEL)) {
      assert.ok(isAnalysisFallbackReason(reason), reason);
      assert.ok(ANALYSIS_FALLBACK_LABEL[reason as keyof typeof ANALYSIS_FALLBACK_LABEL]);
    }
    assert.equal(isAnalysisFallbackReason('bogus'), false);
    assert.equal(isAnalysisFallbackReason(undefined), false);
  });

  check('parseBackupJson: fallbackReasonを保持し、不正値・api結果では落とす', () => {
    const base = JSON.parse(makeBackup()) as Record<string, unknown>;
    const withReason = (patch: Record<string, unknown>) =>
      makeBackup({
        analysisResult: {
          ...(base.analysisResult as Record<string, unknown>),
          ...patch,
        },
      });

    const kept = parseBackupJson(withReason({ fallbackReason: 'timeout' }));
    assert.ok(kept.ok);
    assert.equal(kept.data.analysisResult?.fallbackReason, 'timeout');

    const invalid = parseBackupJson(withReason({ fallbackReason: 'bogus' }));
    assert.ok(invalid.ok);
    assert.equal(invalid.data.analysisResult?.fallbackReason, undefined);

    const api = parseBackupJson(
      withReason({ source: 'api', fallbackReason: 'connection-failed' }),
    );
    assert.ok(api.ok);
    assert.equal(api.data.analysisResult?.source, 'api');
    assert.equal(api.data.analysisResult?.fallbackReason, undefined);
  });
}

function testNormalizeInputDrafts(): void {
  check('normalizeInputDrafts: テキスト下書きを方式ごとに保持し、写真dataUrlを通さない', () => {
    const drafts = normalizeInputDrafts({
      freeText: {
        body: '  書きかけ\n本文  ',
        title: '題',
        date: '2026-12-17',
        categories: ['学び', '存在しないカテゴリ', '学び'],
        dataUrl: 'data:image/jpeg;base64,AAAA',
      },
      photo: {
        note: '写真のメモ',
        categories: ['旅'],
        photo: { dataUrl: 'data:image/jpeg;base64,AAAA', description: '説明' },
      },
      choice: { promptId: 'energy-source', selected: ['作っている時'], note: '補足' },
      quick: { body: 'ホームの書きかけ' },
      unknown: { body: '通さない' },
    });
    // 前後の空白と改行は書きかけのまま残す
    assert.equal(drafts.freeText?.body, '  書きかけ\n本文  ');
    assert.equal(drafts.freeText?.date, '2026-12-17');
    assert.deepEqual(drafts.freeText?.categories, ['学び']);
    assert.equal(drafts.photo?.note, '写真のメモ');
    assert.deepEqual(drafts.photo?.categories, ['旅']);
    assert.deepEqual(drafts.choice, {
      promptId: 'energy-source',
      selected: ['作っている時'],
      note: '補足',
    });
    assert.equal(drafts.quick?.body, 'ホームの書きかけ');
    assert.ok(!JSON.stringify(drafts).includes('data:image'));
    assert.ok(!('unknown' in drafts));
  });

  check('normalizeInputDrafts: 空・不正な下書きを落とす', () => {
    assert.deepEqual(normalizeInputDrafts(null), {});
    assert.deepEqual(normalizeInputDrafts('draft'), {});
    assert.deepEqual(
      normalizeInputDrafts({
        freeText: { body: '   ', title: '', date: '2026-02-30', categories: [] },
        photo: { note: '', categories: ['存在しないカテゴリ'] },
        // 質問IDのない選択式下書きは、どの質問か分からないため落とす
        choice: { selected: ['何か'], note: '補足' },
        quick: { body: 42 },
      }),
      {},
    );
    // 日付だけ不正なら日付を落として本文は残す
    const drafts = normalizeInputDrafts({
      freeText: { body: '本文', date: '2026-13-01', categories: [] },
    });
    assert.equal(drafts.freeText?.body, '本文');
    assert.equal(drafts.freeText?.date, '');
  });
}

function testDemoReadiness(): void {
  const resultWithEmbedding = (
    source: 'embedding' | 'fallback',
    patch: Partial<AnalysisResult> = {},
  ): AnalysisResult => ({
    discoveries: [],
    ideas: [],
    analyzedAt: '2026-12-17T00:00:00.000Z',
    source: 'mock',
    signals: {
      emotions: [],
      weekly: [],
      monthly: [],
      timeTopics: [],
      novelty: [],
      topics: [],
      generatedAt: '2026-12-17T00:00:00.000Z',
      method: source === 'embedding' ? 'embedding+lightweight-rules' : 'lightweight-rules',
      embedding: {
        model: 'test',
        dimensions: 2,
        source,
        pairs: [],
        closePairs: [],
        distantPairs: [],
        contrastPairs: [],
        relatedByExperience: {},
        projection: [
          { experienceId: 'exp-1', x: 0, y: 0 },
          { experienceId: 'deleted', x: 1, y: 1 },
        ],
      },
      limitations: [],
    },
    ...patch,
  });

  check('demoReadiness: Adaption分析済みで、削除済み経験の点は数えない', () => {
    const result = resultWithEmbedding('embedding', { source: 'api' });
    const semanticPointCount = countSemanticSpacePoints([{ id: 'exp-1' }], result);
    assert.equal(semanticPointCount, 1);
    const readiness = buildDemoReadiness({
      experienceCount: 1,
      analysisStatus: 'done',
      analysisResult: result,
      staleExperienceCount: 0,
      semanticPointCount,
      adaptionConfigured: true,
      storageBytes: 0,
    });
    assert.equal(readiness.experience.value, '1件');
    assert.equal(readiness.analysis.value, '分析済み');
    assert.equal(readiness.unreflected.value, 'なし');
    assert.equal(readiness.mode.value, 'Adaption');
    assert.equal(readiness.semanticSpace.value, '表示可（1点）');
    // 完了している項目には次アクション導線を付けない
    assert.equal(readiness.analysis.nextAction, undefined);
    assert.equal(readiness.unreflected.nextAction, undefined);
    assert.equal(readiness.semanticSpace.nextAction, undefined);
  });

  check('demoReadiness: fallback理由・未反映・Embedding不可を短く出す', () => {
    const result = resultWithEmbedding('fallback', { fallbackReason: 'timeout' });
    const readiness = buildDemoReadiness({
      experienceCount: 6,
      analysisStatus: 'done',
      analysisResult: result,
      staleExperienceCount: 2,
      semanticPointCount: countSemanticSpacePoints([{ id: 'exp-1' }], result),
      adaptionConfigured: true,
      storageBytes: 0,
    });
    assert.equal(readiness.unreflected.value, '2件');
    assert.equal(readiness.unreflected.tone, 'attention');
    assert.equal(readiness.mode.value, 'デモ（時間切れで戻り）');
    assert.equal(readiness.semanticSpace.value, '表示不可（Embedding不可）');
    // 未反映・意味空間不可の次はどちらも再分析
    assert.equal(readiness.unreflected.nextAction, 'analysis');
    assert.equal(readiness.semanticSpace.nextAction, 'analysis');
  });

  check('demoReadiness: 未分析と分析中を、分析済みと誤表示しない', () => {
    const idle = buildDemoReadiness({
      experienceCount: 0,
      analysisStatus: 'idle',
      analysisResult: null,
      staleExperienceCount: 0,
      semanticPointCount: 0,
      adaptionConfigured: true,
      storageBytes: 0,
    });
    assert.equal(idle.analysis.value, '未分析');
    assert.equal(idle.unreflected.value, '—');
    assert.equal(idle.mode.value, 'Adaption設定済み');
    assert.equal(idle.semanticSpace.value, '分析後に確認');
    // 未分析の導線は分析項目だけに付け、意味空間側と重ねない
    assert.equal(idle.analysis.nextAction, 'analysis');
    assert.equal(idle.semanticSpace.nextAction, undefined);

    const loading = buildDemoReadiness({
      experienceCount: 6,
      analysisStatus: 'loading',
      analysisResult: null,
      staleExperienceCount: 0,
      semanticPointCount: 0,
      adaptionConfigured: false,
      storageBytes: null,
    });
    assert.equal(loading.analysis.value, '分析中');
    assert.equal(loading.unreflected.value, '分析中');
    assert.equal(loading.mode.value, 'デモ');
    assert.equal(loading.semanticSpace.value, '分析後に確認');
    assert.equal(loading.analysis.nextAction, undefined);
  });
}

function testStorageReadiness(): void {
  const readinessWith = (storageBytes: number | null) =>
    buildDemoReadiness({
      experienceCount: 1,
      analysisStatus: 'idle',
      analysisResult: null,
      staleExperienceCount: 0,
      semanticPointCount: 0,
      adaptionConfigured: false,
      storageBytes,
    }).storage;

  check('保存容量: キーと値をUTF-16相当（1文字2バイト）で概算する', () => {
    assert.equal(estimateStoredBytes([]), 0);
    assert.equal(estimateStoredBytes([['eda2026:x', 'abc']]), (9 + 3) * 2);
    assert.equal(
      estimateStoredBytes([
        ['a', ''],
        ['b', '写真'],
      ]),
      (1 + 1 + 2) * 2,
    );
  });

  check('保存容量: 目安5MBに対してKB/MB表示し、8割から注意にする', () => {
    assert.deepEqual(readinessWith(0), {
      label: '保存容量',
      value: '約0KB / 目安5MB',
      tone: 'ok',
    });
    assert.equal(readinessWith(512 * 1024).value, '約512KB / 目安5MB');
    assert.equal(readinessWith(1.5 * 1024 * 1024).value, '約1.5MB / 目安5MB');
    // 境界の直前はok、ちょうど8割からattention（保存失敗前に気づくため）
    assert.equal(
      readinessWith(STORAGE_GUIDELINE_BYTES * 0.8 - 1).tone,
      'ok',
    );
    const nearLimit = readinessWith(STORAGE_GUIDELINE_BYTES * 0.8);
    assert.equal(nearLimit.value, '約4.0MB / 目安5MB');
    assert.equal(nearLimit.tone, 'attention');
    // 目安を超えても保存できているブラウザでは、超えた量をそのまま出す
    assert.equal(
      readinessWith(6 * 1024 * 1024).value,
      '約6.0MB / 目安5MB',
    );
  });

  check('保存容量: 測れない場合は0と誤表示せず中立にする', () => {
    assert.deepEqual(readinessWith(null), {
      label: '保存容量',
      value: '測れません',
      tone: 'neutral',
    });
  });
}

function testAnalysisDisplay(): void {
  const previous: AnalysisResult = {
    discoveries: [],
    ideas: [],
    analyzedAt: '2026-12-17T00:00:00.000Z',
    source: 'mock',
    inputExperienceIds: ['exp-1', 'exp-2', 'deleted'],
  };

  check('analysisDisplay: 再分析中は前回結果を出し、前回表示と分かる', () => {
    const loading = { status: 'loading', previousResult: previous } as const;
    assert.equal(displayAnalysisResult(loading), previous);
    assert.equal(isShowingPreviousAnalysisResult(loading), true);
    // 経験一覧の「分析済み」も再分析中に一斉に未分析へ戻らない
    assert.deepEqual(
      [...analyzedExperienceIds(displayAnalysisResult(loading))].sort(),
      ['deleted', 'exp-1', 'exp-2'],
    );
  });

  check('analysisDisplay: 前回がない分析中・未分析・失敗では結果を出さない', () => {
    assert.equal(
      displayAnalysisResult({ status: 'loading', previousResult: null }),
      null,
    );
    assert.equal(
      isShowingPreviousAnalysisResult({
        status: 'loading',
        previousResult: null,
      }),
      false,
    );
    assert.equal(displayAnalysisResult({ status: 'idle' }), null);
    assert.equal(displayAnalysisResult({ status: 'error' }), null);
    assert.equal(
      displayAnalysisResult({ status: 'done', result: previous }),
      previous,
    );
  });

  check('analysisDisplay: 未分析で経験がある時だけ実行ボタンを案内カードへ置く', () => {
    assert.equal(analysisRunActionPlacement('idle', 1), 'idle-card');
    assert.equal(analysisRunActionPlacement('idle', 6), 'idle-card');
    // 経験0件・分析中・完了・失敗では従来どおり見出し横（主要ボタンは1つ）
    assert.equal(analysisRunActionPlacement('idle', 0), 'header');
    assert.equal(analysisRunActionPlacement('loading', 6), 'header');
    assert.equal(analysisRunActionPlacement('done', 6), 'header');
    assert.equal(analysisRunActionPlacement('error', 6), 'header');
  });

  check('analysisDisplay: 未反映は追加・編集・削除を前回結果基準で数える', () => {
    const experiences = [
      makeExperience({ id: 'exp-1', updatedAt: '2026-12-16T00:00:00.000Z' }),
      // 分析後に編集
      makeExperience({ id: 'exp-2', updatedAt: '2026-12-18T00:00:00.000Z' }),
      // 分析後に追加（'deleted' は分析後に削除）
      makeExperience({ id: 'exp-3' }),
    ];
    assert.equal(countStaleExperiences(experiences, previous), 3);
    assert.equal(countStaleExperiences(experiences, null), 0);
  });
}

function testExperienceUndo(): void {
  const first = makeExperience({ id: 'exp-1', updatedAt: '2026-12-16T00:00:00.000Z' });
  const second = makeExperience({ id: 'exp-2', updatedAt: '2026-12-16T00:00:00.000Z' });
  const third = makeExperience({ id: 'exp-3', updatedAt: '2026-12-16T00:00:00.000Z' });
  const experiences = [first, second, third];

  check('experienceUndo: 削除は元の位置と経験そのものを保持し、入力を壊さない', () => {
    const removed = removeExperience(experiences, 'exp-2');
    assert.ok(removed);
    assert.deepEqual(removed.next.map((e) => e.id), ['exp-1', 'exp-3']);
    assert.equal(removed.deleted.index, 1);
    assert.equal(removed.deleted.experience, second);
    assert.deepEqual(experiences.map((e) => e.id), ['exp-1', 'exp-2', 'exp-3']);
    assert.equal(removeExperience(experiences, 'missing'), null);
  });

  check('experienceUndo: 復元は元の位置へ同じ経験を戻し、重複と位置ずれを防ぐ', () => {
    const removed = removeExperience(experiences, 'exp-2');
    assert.ok(removed);
    const restored = restoreDeletedExperience(removed.next, removed.deleted);
    assert.ok(restored);
    assert.deepEqual(restored.map((e) => e.id), ['exp-1', 'exp-2', 'exp-3']);
    // updatedAt を進めない（分析後に編集した扱いにしない）
    assert.equal(restored[1], second);
    // 同じIDが既に戻っていたら二重登録しない
    assert.equal(restoreDeletedExperience(experiences, removed.deleted), null);
    // 間に他の経験が減っていても末尾へ戻せる
    const shrunk = restoreDeletedExperience([first], removed.deleted);
    assert.deepEqual(shrunk?.map((e) => e.id), ['exp-1', 'exp-2']);
  });

  check('experienceUndo: 未反映件数は削除で増え、復元で削除前へ戻る', () => {
    const result: AnalysisResult = {
      discoveries: [],
      ideas: [],
      analyzedAt: '2026-12-17T00:00:00.000Z',
      source: 'mock',
      inputExperienceIds: ['exp-1', 'exp-2', 'exp-3'],
    };
    assert.equal(countStaleExperiences(experiences, result), 0);
    const removed = removeExperience(experiences, 'exp-2');
    assert.ok(removed);
    assert.equal(countStaleExperiences(removed.next, result), 1);
    const restored = restoreDeletedExperience(removed.next, removed.deleted);
    assert.ok(restored);
    assert.equal(countStaleExperiences(restored, result), 0);

    // 分析後に編集済み: 削除中も復元後も未反映は1件のまま（二重に数えない）
    const edited = makeExperience({ id: 'exp-2', updatedAt: '2026-12-18T00:00:00.000Z' });
    const withEdited = [first, edited, third];
    assert.equal(countStaleExperiences(withEdited, result), 1);
    const removedEdited = removeExperience(withEdited, 'exp-2');
    assert.ok(removedEdited);
    assert.equal(countStaleExperiences(removedEdited.next, result), 1);
    const restoredEdited = restoreDeletedExperience(removedEdited.next, removedEdited.deleted);
    assert.ok(restoredEdited);
    assert.equal(countStaleExperiences(restoredEdited, result), 1);

    // 未分析の経験: 削除で未反映が減り、復元で戻る
    const unanalyzed = makeExperience({ id: 'exp-4' });
    const withNew = [...experiences, unanalyzed];
    assert.equal(countStaleExperiences(withNew, result), 1);
    const removedNew = removeExperience(withNew, 'exp-4');
    assert.ok(removedNew);
    assert.equal(countStaleExperiences(removedNew.next, result), 0);
    const restoredNew = restoreDeletedExperience(removedNew.next, removedNew.deleted);
    assert.ok(restoredNew);
    assert.equal(countStaleExperiences(restoredNew, result), 1);
  });
}

function testPageHash(): void {
  check('pageHash: 全ページがハッシュと往復できる', () => {
    for (const page of PAGE_IDS) {
      assert.equal(hashForPage(page), `#${page}`);
      assert.equal(pageFromHash(hashForPage(page)), page);
      assert.equal(isCanonicalPageHash(hashForPage(page)), true);
    }
    // 発表で使う主導線の例
    assert.equal(pageFromHash('#space'), 'space');
    assert.equal(pageFromHash('#discoveries'), 'discoveries');
  });

  check('pageHash: 空・不正なハッシュはホームで、正規形ではない', () => {
    for (const hash of ['', '#', '#bogus', '#SPACE', '#space/extra', '# space']) {
      assert.equal(pageFromHash(hash), 'home', hash);
      assert.equal(isCanonicalPageHash(hash), false, hash);
      assert.equal(isInPageAnchorHash(hash), false, hash);
    }
  });

  check('pageHash: ページ内アンカーはページ遷移として扱わない', () => {
    assert.equal(isInPageAnchorHash('#main-content'), true);
    assert.equal(isInPageAnchorHash('#settings-backup'), true);
    assert.equal(isInPageAnchorHash('#settings'), false);
    // 設定画面内のアンカーで再読み込みしても設定画面へ戻る
    assert.equal(pageFromHash('#settings-backup'), 'settings');
    assert.equal(isCanonicalPageHash('#settings-backup'), false);
  });
}

function testOnlineStatus(): void {
  check('onlineStatus: offlineだけを検知し、読めない環境では通常扱いにする', () => {
    assert.equal(readOnlineStatus({ onLine: false }), false);
    assert.equal(readOnlineStatus({ onLine: true }), true);
    assert.equal(readOnlineStatus(undefined), true);
  });

  check('onlineStatus: online/offline両方を購読し、解除後は通知しない', () => {
    const target = new EventTarget();
    let changes = 0;
    const unsubscribe = subscribeToOnlineStatus(target, () => {
      changes += 1;
    });
    target.dispatchEvent(new Event('offline'));
    target.dispatchEvent(new Event('online'));
    assert.equal(changes, 2);
    unsubscribe();
    target.dispatchEvent(new Event('offline'));
    assert.equal(changes, 2);
  });

  check('onlineStatus: バナー文面が可能なことと復帰後を伝える', () => {
    assert.match(OFFLINE_BANNER_MESSAGE, /記録と保存済み結果の閲覧は可能/);
    assert.match(OFFLINE_BANNER_MESSAGE, /モデル取得やAdaption分析は接続復帰後/);
  });
}

function testIdeaExpansion(): void {
  const experiences: Experience[] = [
    { id: 'exp-1', title: '俳句を詠んだ', body: '景色を短い言葉にした', categories: ['創作'], createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'exp-2', title: 'ロゴを描いた', body: '星と軸を組み合わせた', categories: ['創作'], createdAt: '2026-01-02T00:00:00.000Z' },
  ];
  const idea: Idea = {
    id: 'idea-x',
    title: '言葉と図の記録',
    summary: '出来事を俳句と図で残す',
    reason: '形にする経験が共通している',
    firstStep: '今日の出来事を1つ書く',
    direction: 'unexpected',
    difficulty: '難しい',
    evidenceExperienceIds: ['exp-1', 'missing'],
    featureLabels: ['視覚化'],
    relatedDiscoveryIds: ['discovery-x'],
  };
  const discoveries = [{
    id: 'discovery-x',
    title: '形にする',
    description: '言葉や図にする',
    evidenceExperienceIds: ['exp-2'],
  }];
  const profile = buildIdeaPreferenceProfile({
    old: {
      ideaId: 'old', ideaTitle: '旧案', verdict: 'slightly-off', reasons: ['too-hard'],
      featureLabels: [], updatedAt: '2026-01-03T00:00:00.000Z',
    },
  });

  check('x²+1: 決定的に拡大し、根拠を実在経験だけに絞る', () => {
    const first = buildIdeaExpansion(idea, 'idea-x', experiences, discoveries, profile, '2026-01-04T00:00:00.000Z');
    const second = buildIdeaExpansion(idea, 'idea-x', experiences, discoveries, profile, '2026-01-04T00:00:00.000Z');
    assert.deepEqual(first, second);
    assert.deepEqual(first.evidenceExperienceIds, ['exp-1', 'exp-2']);
    assert.match(first.expandedTitle, /言葉と図の記録/);
    assert.match(first.expandedSummary, /俳句を詠んだ/);
    assert.match(first.nextStep, /明日、10分だけ/);
    assert.equal(first.difficulty, '普通');
    assert.equal(expansionAsIdea(first).id, first.id);
  });

  check('x²+1: Adaption用promptは二段階でJSONだけを求める', () => {
    const prompt = buildIdeaExpansionPrompt(idea, experiences, profile);
    assert.match(prompt, /第1段階 x²/);
    assert.match(prompt, /第2段階 \+1/);
    assert.match(prompt, /JSONだけ/);
    assert.match(prompt, /exp-1/);
  });
}

export function runSmokeTests(): number {
  passed = 0;
  testSanitizeExperiences();
  testSummarizeSignals();
  testBuildAdaptionRequest();
  testResolveAdaptionProfiles();
  testNormalizeAdaptionResult();
  testMockAnalysis();
  testIdeaPreferences();
  testParseBackupJson();
  testAnalysisFallback();
  testNormalizeInputDrafts();
  testDemoReadiness();
  testStorageReadiness();
  testAnalysisDisplay();
  testExperienceUndo();
  testPageHash();
  testOnlineStatus();
  testIdeaExpansion();
  testInputQuestions();
  testInactivityWatchdog();
  return passed;
}


function testInputQuestions(): void {
  const experiences: Experience[] = [
    makeExperience({ id: 'exp-1', title: 'アプリを作った', body: '画面を直した', categories: ['学び'], createdAt: '2026-01-03T00:00:00.000Z' }),
    makeExperience({ id: 'exp-2', title: '問題を解いた', body: '一人で考えた', categories: ['学び'], createdAt: '2026-01-02T00:00:00.000Z' }),
    makeExperience({ id: 'exp-3', title: '本を読んだ', body: '新しい考え方を知った', categories: ['趣味'], createdAt: '2026-01-01T00:00:00.000Z' }),
  ];
  const discoveries = [{
    id: 'disc-1',
    title: '作って確かめる',
    description: '仮説',
    evidenceExperienceIds: ['exp-1'],
    counterEvidenceExperienceIds: ['exp-2'],
    confidence: '低' as const,
    uncertainty: '材料が少ない',
  }];

  check('選択式: 低確信の発見を確かめる質問を先に出し、理由を添える', () => {
    const questions = buildChoiceQuestions(
      experiences,
      new Date('2026-01-04T12:00:00'),
      { discoveries },
    );
    assert.equal(questions[0].id, 'discovery-check-disc-1');
    assert.match(questions[0].label, /作って確かめる/);
    assert.match(questions[0].context, /材料が少ない/);
    assert.ok(questions[0].options.includes('まだ分からない'));
  });

  check('選択式: アイデア反応と不足カテゴリを補い、回答済み個別質問は繰り返さない', () => {
    const context = {
      ideaFeedback: {
        idea1: makeFeedback({
          ideaId: 'idea1',
          verdict: 'slightly-off',
          reasons: ['too-hard'],
        }),
      },
    };
    const questions = buildChoiceQuestions(experiences, new Date('2026-01-04T12:00:00'), context);
    assert.equal(questions[0].id, 'idea-step-size');
    assert.ok(questions.some((q) => q.id.startsWith('missing-category-')));

    const answered = [
      ...experiences,
      makeExperience({
        id: 'exp-4',
        title: '5分だけ',
        answers: { inputMode: 'choice', promptId: 'idea-step-size', selectedOptions: ['5分だけ'] },
        createdAt: '2026-01-04T00:00:00.000Z',
      }),
    ];
    const next = buildChoiceQuestions(answered, new Date('2026-01-04T12:00:00'), context);
    assert.ok(!next.some((q) => q.id === 'idea-step-size'));
  });

  check('Yes/No: 発見・不足カテゴリを優先し、回答済みを出さない', () => {
    const prompts = buildYesNoPrompts(experiences, {
      discoveries,
      yesNoAnswers: { 'made-something': 'yes' },
    });
    assert.equal(prompts[0].id, 'yesno-discovery-disc-1');
    assert.match(prompts[0].reason ?? '', /材料が少ない/);
    assert.ok(prompts.some((prompt) => prompt.id.startsWith('yesno-missing-')));
    assert.ok(!prompts.some((prompt) => prompt.id === 'made-something'));
  });

  check('Yes/No: Yesの続きを出し、Noの話題は後ろへ回す', () => {
    const followUp = buildYesNoPrompts(experiences, {
      yesNoAnswers: { 'likes-making': 'yes' },
    });
    assert.equal(followUp[0].id, 'followup-making-share');

    const cooled = buildYesNoPrompts(experiences, {
      yesNoAnswers: { 'likes-making': 'no' },
    });
    const makingIndex = cooled.findIndex((prompt) => prompt.id === 'made-something');
    const learningIndex = cooled.findIndex((prompt) => prompt.id === 'learned-new');
    assert.ok(makingIndex > learningIndex);
    assert.ok(!cooled.some((prompt) => prompt.id === 'likes-making'));
  });
}

function testInactivityWatchdog(): void {
  // 手動で進める偽タイマー。実時間を使わずに無音判定だけを検証する。
  function fakeScheduler() {
    let nextId = 1;
    const timers = new Map<number, { callback: () => void; fireAt: number }>();
    let now = 0;
    return {
      scheduler: {
        setTimeout: (callback: () => void, ms: number) => {
          const id = nextId++;
          timers.set(id, { callback, fireAt: now + ms });
          return id;
        },
        clearTimeout: (handle: unknown) => {
          timers.delete(handle as number);
        },
      },
      advance: (ms: number) => {
        now += ms;
        for (const [id, timer] of [...timers]) {
          if (timer.fireAt <= now) {
            timers.delete(id);
            timer.callback();
          }
        }
      },
    };
  }

  check('watchdog: 進捗が途絶えたら一度だけ打ち切る', () => {
    const fake = fakeScheduler();
    let fired = 0;
    createInactivityWatchdog({
      timeoutMs: 60_000,
      onTimeout: () => { fired += 1; },
      scheduler: fake.scheduler,
    });
    fake.advance(59_999);
    assert.equal(fired, 0);
    fake.advance(1);
    assert.equal(fired, 1);
    fake.advance(120_000);
    assert.equal(fired, 1);
  });

  check('watchdog: 進捗がある間は打ち切らず、stop後は発火しない', () => {
    const fake = fakeScheduler();
    let fired = 0;
    const watchdog = createInactivityWatchdog({
      timeoutMs: 60_000,
      onTimeout: () => { fired += 1; },
      scheduler: fake.scheduler,
    });
    // 合計では上限を超えても、進捗が続く限り止めない（大きな取得を守る）
    for (let i = 0; i < 5; i += 1) {
      fake.advance(50_000);
      watchdog.poke();
    }
    assert.equal(fired, 0);
    watchdog.stop();
    fake.advance(120_000);
    assert.equal(fired, 0);
  });
}
