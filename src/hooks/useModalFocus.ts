import { useCallback, useEffect, useId, useRef } from 'react';

/**
 * 詳細モーダルのキーボード操作を共通化する hook。
 *
 * - Escape で閉じる
 * - Tab / Shift+Tab がモーダル外へ抜けないよう、フォーカスを中で循環させる
 * - 閉じたら、開くときに押したボタン（trigger）へフォーカスを戻す
 * - 見出しと `aria-labelledby` で結び付けるための id を返す
 *
 * 使い方:
 *   const { dialogRef, titleId, captureTrigger } = useModalFocus(open, close);
 *   <button onClick={(event) => { captureTrigger(event.currentTarget); openDetail(); }}>
 *   <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
 *     <h2 id={titleId}>…</h2>
 *
 * 開いた直後のフォーカス（閉じるボタンの autoFocus）は呼び出し側の既存の
 * 仕組みに任せる。autoFocus は effect より先に効くため、開いた時点の
 * document.activeElement から trigger を推測すると閉じるボタンを掴んでしまう。
 * そのため trigger はクリック時に明示的に記録する。
 */

// summary は details の開閉用にフォーカス可能。tabindex="-1" は Tab 順から外れるので除く。
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      // 閉じた details の中など、表示されていない要素は Tab 順に入らない
      element.getClientRects().length > 0,
  );
}

export default function useModalFocus(open: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();

  const captureTrigger = useCallback((element: HTMLElement | null) => {
    triggerRef.current = element;
  }, []);

  useEffect(() => {
    if (!open) {
      // 開いていたモーダルが閉じたときだけ戻す。画面遷移でコンポーネントごと
      // 消えた場合はこの effect 自体が走らないので、遷移先のフォーカスを奪わない。
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const trigger = triggerRef.current;
        triggerRef.current = null;
        // 削除などで trigger 自体が消えていたら戻し先がないので何もしない。
        // preventScroll: モーダルは固定表示で元の位置は変わっていないため、
        // 閉じた瞬間にページが跳ねないようにする。
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      }
      return;
    }

    wasOpenRef.current = true;

    // captureTrigger を通らずに開かれた場合の保険。モーダル外にフォーカスが
    // 残っていれば、それを開いた要素とみなす。
    if (!triggerRef.current?.isConnected) {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        !dialogRef.current?.contains(active)
      ) {
        triggerRef.current = active;
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const container = dialogRef.current;
      if (!container) return;

      const focusable = focusableElements(container);
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && container.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return { dialogRef, titleId, captureTrigger };
}
