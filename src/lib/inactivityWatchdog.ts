/**
 * 進捗が途絶えた処理を打ち切るためのwatchdog。
 *
 * 全体の上限時間ではなく「最後の進捗からの無音時間」で判定する。
 * 大きなモデル取得のように進捗が出続ける処理は止めず、応答が
 * 返らなくなった処理だけを失敗として扱い、呼び出し側の
 * フォールバックへ進めるために使う。
 */

export interface WatchdogScheduler {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

const defaultScheduler: WatchdogScheduler = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) =>
    globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface InactivityWatchdog {
  /** 進捗があったことを伝え、無音時間の計測をやり直す。 */
  poke: () => void;
  /** 監視を終える。以後onTimeoutは呼ばれない。 */
  stop: () => void;
}

export function createInactivityWatchdog(options: {
  timeoutMs: number;
  onTimeout: () => void;
  scheduler?: WatchdogScheduler;
}): InactivityWatchdog {
  const scheduler = options.scheduler ?? defaultScheduler;
  let handle: unknown = null;
  let stopped = false;

  const clear = () => {
    if (handle !== null) {
      scheduler.clearTimeout(handle);
      handle = null;
    }
  };

  const arm = () => {
    clear();
    handle = scheduler.setTimeout(() => {
      handle = null;
      if (stopped) return;
      stopped = true;
      options.onTimeout();
    }, options.timeoutMs);
  };

  arm();

  return {
    poke: () => {
      if (!stopped) arm();
    },
    stop: () => {
      stopped = true;
      clear();
    },
  };
}
