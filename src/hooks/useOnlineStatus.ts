import { useSyncExternalStore } from 'react';
import {
  readOnlineStatus,
  subscribeToOnlineStatus,
} from '@/lib/onlineStatus';

function subscribe(onStoreChange: () => void): () => void {
  return subscribeToOnlineStatus(window, onStoreChange);
}

function getSnapshot(): boolean {
  return readOnlineStatus(window.navigator);
}

/** サーバー描画・初期表示では通常時として扱い、バナーを出さない。 */
function getServerSnapshot(): boolean {
  return true;
}

/** ブラウザが知らせる online 状態。offline イベントで即座に切り替わる。 */
export default function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
