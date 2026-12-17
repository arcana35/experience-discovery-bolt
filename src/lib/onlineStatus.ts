/**
 * ブラウザの online / offline 状態を読むための小さな純粋ロジック。
 *
 * `navigator.onLine` が false のときはオフラインと断定できるが、true でも
 * 実際の到達性（キャプティブポータルやサーバー側の障害など）までは
 * 保証されない。そのためここでは「ブラウザがオフラインと知らせたとき
 * だけ」案内を出す材料として使い、接続できている証明には使わない。
 */

export const OFFLINE_BANNER_MESSAGE =
  'オフラインです。記録と保存済み結果の閲覧は可能。モデル取得やAdaption分析は接続復帰後。';

export type OnlineStatusEventTarget = Pick<
  EventTarget,
  'addEventListener' | 'removeEventListener'
>;

/** 状態が読めない環境では、誤ってオフライン案内を出さないよう online 扱いにする。 */
export function readOnlineStatus(
  source: { onLine: boolean } | undefined,
): boolean {
  return source?.onLine ?? true;
}

/** online / offline の両方を購読し、解除関数を返す。 */
export function subscribeToOnlineStatus(
  target: OnlineStatusEventTarget,
  onChange: () => void,
): () => void {
  target.addEventListener('online', onChange);
  target.addEventListener('offline', onChange);
  return () => {
    target.removeEventListener('online', onChange);
    target.removeEventListener('offline', onChange);
  };
}
