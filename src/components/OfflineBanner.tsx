import { WifiOff } from 'lucide-react';
import useOnlineStatus from '@/hooks/useOnlineStatus';
import { OFFLINE_BANNER_MESSAGE } from '@/lib/onlineStatus';

/**
 * オフライン時だけ出す短い案内。通常時は描画しない。
 *
 * 既存レイアウトを押し下げないよう固定表示にし、クリックも妨げない
 * （pointer-events-none）。モバイルでは下部ナビの上、デスクトップでは
 * 画面下部に置く。モーダル（z-50）より下の z-40 に留める。
 */
export default function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[min(92vw,42rem)] -translate-x-1/2 items-start gap-2 rounded-xl border border-amber-300/30 bg-[#241d10] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100 shadow-lg shadow-black/40 lg:bottom-4 sm:text-sm"
    >
      <WifiOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-300" />
      <p>{OFFLINE_BANNER_MESSAGE}</p>
    </div>
  );
}
