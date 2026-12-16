import {
  env,
  pipeline,
  type FeatureExtractionPipeline,
  type ProgressInfo,
} from '@huggingface/transformers';

/**
 * Embedding専用Web Worker。
 *
 * 分析ボタンを押した時だけ生成され、モデル取得と推論を画面のメインスレッドから分ける。
 * 経験文はこのWorker内で処理され、外部APIへ送信されない。
 * 通信が発生するのは、初回にHugging Faceからモデルファイルを取得する時だけ。
 */

export const EMBEDDING_MODEL =
  'Xenova/paraphrase-multilingual-MiniLM-L12-v2';

interface EmbedRequest {
  type: 'embed';
  requestId: string;
  texts: string[];
}

type WorkerRequest = EmbedRequest;

export interface EmbeddingModelProgress {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
  percent?: number;
}

type WorkerResponse =
  | {
      type: 'progress';
      requestId: string;
      progress: EmbeddingModelProgress;
    }
  | {
      type: 'result';
      requestId: string;
      vectors: number[][];
      dimensions: number;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

env.allowLocalModels = false;
env.useBrowserCache = true;

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
let activeRequestId = '';

function serializeProgress(info: ProgressInfo): EmbeddingModelProgress {
  const value = info as ProgressInfo & {
    file?: string;
    loaded?: number;
    total?: number;
    progress?: number;
  };
  return {
    status: value.status,
    file: value.file,
    loaded: value.loaded,
    total: value.total,
    percent:
      typeof value.progress === 'number'
        ? Math.max(0, Math.min(100, value.progress))
        : value.loaded && value.total
          ? Math.max(0, Math.min(100, (value.loaded / value.total) * 100))
          : undefined,
  };
}

function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', EMBEDDING_MODEL, {
      // q8量子化版を使い、初回ダウンロードとメモリ使用量を抑える。
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (info) => {
        if (!activeRequestId) return;
        workerScope.postMessage({
          type: 'progress',
          requestId: activeRequestId,
          progress: serializeProgress(info),
        });
      },
    }).catch((error) => {
      extractorPromise = null;
      throw error;
    });
  }
  return extractorPromise;
}

workerScope.onmessage = async (event) => {
  const request = event.data;
  if (request.type !== 'embed') return;
  activeRequestId = request.requestId;

  try {
    const extractor = await getExtractor();
    const output = await extractor(request.texts, {
      pooling: 'mean',
      normalize: true,
    });
    const vectors = output.tolist() as number[][];
    if (
      !Array.isArray(vectors) ||
      vectors.length !== request.texts.length ||
      vectors.some((vector) => !Array.isArray(vector) || vector.length === 0)
    ) {
      throw new Error('Embeddingの出力形式が想定と異なります。');
    }
    workerScope.postMessage({
      type: 'result',
      requestId: request.requestId,
      vectors,
      dimensions: vectors[0]?.length ?? 0,
    });
  } catch (error) {
    workerScope.postMessage({
      type: 'error',
      requestId: request.requestId,
      message:
        error instanceof Error
          ? error.message
          : 'Embeddingモデルを実行できませんでした。',
    });
  } finally {
    if (activeRequestId === request.requestId) activeRequestId = '';
  }
};
