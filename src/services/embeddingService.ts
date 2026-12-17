import type { Experience, ExperienceEmbedding } from '@/types/analysis';
import {
  FOLLOW_UP_QUESTIONS,
  YES_NO_QUESTIONS,
  experienceCategories,
} from '@/lib/experienceUtils';
import { createInactivityWatchdog } from '@/lib/inactivityWatchdog';

/**
 * Embedding取得サービス。
 *
 * - 分析実行時だけWeb Workerを起動する
 * - 経験文はWorker内で処理し、外部APIへ送らない
 * - 初回だけHugging Faceからモデルファイルを取得する
 * - ベクトルはlocalStorageではなくIndexedDBへキャッシュする
 */

export const EMBEDDING_MODEL =
  'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
export const EMBEDDING_MODEL_APPROXIMATE_SIZE = '約135MB';

/**
 * Workerから進捗がこの時間途絶えたら、モデル取得が止まったものとして
 * 失敗扱いにし、軽量判定へのフォールバックへ進める。進捗が出続ける
 * 大きな取得は止めない。
 */
export const EMBEDDING_INACTIVITY_TIMEOUT_MS = 60_000;

export interface EmbeddingProgress {
  stage: 'cache' | 'model' | 'embedding';
  message: string;
  percent?: number;
  loadedBytes?: number;
  totalBytes?: number;
  file?: string;
}

interface WorkerProgressMessage {
  type: 'progress';
  requestId: string;
  progress: {
    status: string;
    file?: string;
    loaded?: number;
    total?: number;
    percent?: number;
  };
}

interface WorkerResultMessage {
  type: 'result';
  requestId: string;
  vectors: number[][];
  dimensions: number;
}

interface WorkerErrorMessage {
  type: 'error';
  requestId: string;
  message: string;
}

type WorkerMessage =
  | WorkerProgressMessage
  | WorkerResultMessage
  | WorkerErrorMessage;

const DB_NAME = 'eda2026-embeddings';
const DB_VERSION = 1;
const STORE_NAME = 'experience-embeddings';

function yesNoLabel(value?: string): string {
  if (value === 'yes') return 'はい';
  if (value === 'no') return 'いいえ';
  if (value === 'unknown') return '分からない・どちらともいえない';
  return '';
}

export function buildEmbeddingText(experience: Experience): string {
  const answers = experience.answers;
  const yesNo = YES_NO_QUESTIONS.flatMap((question) => {
    const answer = yesNoLabel(answers?.yesNo?.[question.id]);
    return answer ? [`${question.label} ${answer}`] : [];
  });
  const followUps = FOLLOW_UP_QUESTIONS.flatMap((question) => {
    const answer = answers?.followUps?.[question.id];
    return answer ? [`${question.label} ${answer}`] : [];
  });
  const ratings = experience.ratings;
  const ratingText = [
    typeof ratings?.fun === 'number' ? `楽しさ${ratings.fun}/5` : '',
    typeof ratings?.difficulty === 'number'
      ? `難しさ${ratings.difficulty}/5`
      : '',
    typeof ratings?.retry === 'number'
      ? `また挑戦したい度${ratings.retry}/5`
      : '',
    typeof ratings?.initiative === 'number'
      ? `自分から取り組んだ度${ratings.initiative}/5`
      : '',
  ].filter(Boolean);

  return [
    experience.title ? `タイトル: ${experience.title}` : '',
    experience.body ? `本文: ${experience.body}` : '',
    experienceCategories(experience).length
      ? `カテゴリ: ${experienceCategories(experience).join('、')}`
      : '',
    // 写真データ自体は使わず、説明文だけを使う。
    experience.photo?.description
      ? `写真説明: ${experience.photo.description}`
      : '',
    experience.photo?.aiDescription
      ? `写真の説明候補: ${experience.photo.aiDescription}`
      : '',
    yesNo.length ? `はい・いいえ回答: ${yesNo.join('。')}` : '',
    answers?.prompt ? `入力時の質問: ${answers.prompt}` : '',
    answers?.selectedOptions?.length ? `選んだ回答: ${answers.selectedOptions.join('、')}` : '',
    answers?.choices?.length ? `選択肢: ${answers.choices.join('、')}` : '',
    answers?.otherChoice ? `その他の選択肢: ${answers.otherChoice}` : '',
    ratingText.length ? `評価: ${ratingText.join('、')}` : '',
    followUps.length ? `追加質問への回答: ${followUps.join('。')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function hashText(text: string): Promise<string> {
  const input = `${EMBEDDING_MODEL}\n${text}`;
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(input),
    );
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16)}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('IndexedDBを利用できません。'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'experienceId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDBを開けませんでした。'));
  });
}

async function readCachedEmbeddings(
  experienceIds: string[],
): Promise<Map<string, ExperienceEmbedding>> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const result = new Map<string, ExperienceEmbedding>();
      let pending = experienceIds.length;
      if (pending === 0) {
        resolve(result);
        return;
      }
      experienceIds.forEach((id) => {
        const request = store.get(id);
        request.onsuccess = () => {
          const value = request.result as ExperienceEmbedding | undefined;
          if (value) result.set(id, value);
          pending -= 1;
          if (pending === 0) resolve(result);
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Embeddingキャッシュを読めませんでした。'));
      });
      transaction.onerror = () =>
        reject(
          transaction.error ??
            new Error('Embeddingキャッシュの読み込みに失敗しました。'),
        );
    });
  } finally {
    database.close();
  }
}

async function saveEmbeddings(embeddings: ExperienceEmbedding[]): Promise<void> {
  if (embeddings.length === 0) return;
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      embeddings.forEach((embedding) => store.put(embedding));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(
          transaction.error ??
            new Error('Embeddingキャッシュを保存できませんでした。'),
        );
      transaction.onabort = () =>
        reject(
          transaction.error ??
            new Error('Embeddingキャッシュの保存が中断されました。'),
        );
    });
  } finally {
    database.close();
  }
}

export async function clearEmbeddingCache(): Promise<void> {
  if (!globalThis.indexedDB) return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error ?? new Error('Embeddingキャッシュを削除できませんでした。'));
    request.onblocked = () => resolve();
  });
}

function abortError(): Error {
  const error = new Error('分析をキャンセルしました。');
  error.name = 'AbortError';
  return error;
}

async function embedTextsInWorker(
  texts: string[],
  options: {
    signal?: AbortSignal;
    onProgress?: (progress: EmbeddingProgress) => void;
  },
): Promise<{ vectors: number[][]; dimensions: number }> {
  if (options.signal?.aborted) throw abortError();
  if (typeof Worker === 'undefined') {
    throw new Error('このブラウザではWeb Workerを利用できません。');
  }

  const worker = new Worker(
    new URL('../workers/embeddingWorker.ts', import.meta.url),
    { type: 'module' },
  );
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    const watchdog = createInactivityWatchdog({
      timeoutMs: EMBEDDING_INACTIVITY_TIMEOUT_MS,
      onTimeout: () =>
        finish(() =>
          reject(
            new Error(
              `Embeddingモデルの準備が${EMBEDDING_INACTIVITY_TIMEOUT_MS / 1000}秒以上進まなかったため、軽量判定へ切り替えました。`,
            ),
          ),
        ),
    });
    const cleanup = () => {
      watchdog.stop();
      worker.terminate();
      options.signal?.removeEventListener('abort', handleAbort);
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const handleAbort = () => finish(() => reject(abortError()));

    options.signal?.addEventListener('abort', handleAbort, { once: true });
    worker.onerror = (event) => {
      finish(() =>
        reject(
          new Error(
            event.message || 'Embedding用Web Workerを実行できませんでした。',
          ),
        ),
      );
    };
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.requestId !== requestId) return;
      watchdog.poke();
      if (message.type === 'progress') {
        const progress = message.progress;
        options.onProgress?.({
          stage: 'model',
          message:
            progress.status === 'ready'
              ? 'Embeddingモデルを読み込みました。意味の近さを計算しています。'
              : `Embeddingモデルを準備しています（初回は${EMBEDDING_MODEL_APPROXIMATE_SIZE}程度の取得があります）。経験文は外部へ送りません。`,
          percent: progress.percent,
          loadedBytes: progress.loaded,
          totalBytes: progress.total,
          file: progress.file,
        });
        return;
      }
      if (message.type === 'error') {
        finish(() => reject(new Error(message.message)));
        return;
      }
      finish(() =>
        resolve({
          vectors: message.vectors,
          dimensions: message.dimensions,
        }),
      );
    };

    options.onProgress?.({
      stage: 'model',
      message: `Embeddingモデルを準備しています（初回は${EMBEDDING_MODEL_APPROXIMATE_SIZE}程度の取得があります）。経験文は外部へ送りません。`,
    });
    worker.postMessage({ type: 'embed', requestId, texts });
  });
}

export async function getExperienceEmbeddings(
  experiences: Experience[],
  options: {
    signal?: AbortSignal;
    onProgress?: (progress: EmbeddingProgress) => void;
  } = {},
): Promise<ExperienceEmbedding[]> {
  if (experiences.length === 0) return [];
  if (options.signal?.aborted) throw abortError();

  options.onProgress?.({
    stage: 'cache',
    message: '保存済みのEmbeddingを確認しています。',
  });

  const prepared = await Promise.all(
    experiences.map(async (experience) => {
      const text = buildEmbeddingText(experience);
      return {
        experience,
        text,
        sourceHash: await hashText(text),
      };
    }),
  );

  let cached = new Map<string, ExperienceEmbedding>();
  try {
    cached = await readCachedEmbeddings(experiences.map((item) => item.id));
  } catch {
    // キャッシュが読めなくても、再計算できれば分析は続けられる。
    cached = new Map();
  }

  const result = new Map<string, ExperienceEmbedding>();
  const missing = prepared.filter((item) => {
    const value = cached.get(item.experience.id);
    if (
      value &&
      value.model === EMBEDDING_MODEL &&
      value.sourceHash === item.sourceHash &&
      Array.isArray(value.vector) &&
      value.dimensions === value.vector.length &&
      value.vector.length > 0 &&
      value.vector.every((item) => Number.isFinite(item))
    ) {
      result.set(item.experience.id, value);
      return false;
    }
    return true;
  });

  if (missing.length > 0) {
    const embedded = await embedTextsInWorker(
      missing.map((item) => item.text),
      options,
    );
    options.onProgress?.({
      stage: 'embedding',
      message: '経験同士の意味の近さを計算しています。',
      percent: 100,
    });
    const now = new Date().toISOString();
    if (embedded.vectors.length !== missing.length) {
      throw new Error('Embeddingの件数が経験の件数と一致しませんでした。');
    }
    const created = missing.map((item, index) => {
      const vector = embedded.vectors[index];
      if (!Array.isArray(vector) || vector.length === 0 || !vector.every((item) => Number.isFinite(item))) {
        throw new Error('Embeddingベクトルが不正でした。');
      }
      const embedding: ExperienceEmbedding = {
        experienceId: item.experience.id,
        model: EMBEDDING_MODEL,
        dimensions: embedded.dimensions || vector.length,
        vector,
        sourceHash: item.sourceHash,
        updatedAt: now,
      };
      result.set(item.experience.id, embedding);
      return embedding;
    });
    try {
      await saveEmbeddings(created);
    } catch {
      // 保存できなくても今回の分析結果は使える。次回は再計算になる。
    }
  } else {
    options.onProgress?.({
      stage: 'embedding',
      message: '保存済みEmbeddingから意味の近さを計算しています。',
      percent: 100,
    });
  }

  return experiences.map((experience) => {
    const embedding = result.get(experience.id);
    if (!embedding) {
      throw new Error('一部の経験のEmbeddingを作成できませんでした。');
    }
    return embedding;
  });
}
