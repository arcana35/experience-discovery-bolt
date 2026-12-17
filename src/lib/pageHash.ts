/**
 * 現在ページとURLハッシュの対応（純粋ロジック）。
 *
 * サーバー側のルーティング設定が不要なハッシュ方式でページを保持し、
 * 再読み込み・戻る／進む・URL共有で同じ画面へ戻れるようにする。
 * ハッシュはページIDそのもの（例: `#space`、`#discoveries`）で、
 * 空・不正なハッシュはホームとして扱う。
 */

export type PageId =
  | 'home'
  | 'record'
  | 'library'
  | 'discoveries'
  | 'map'
  | 'space'
  | 'ideas'
  | 'idea-link'
  | 'comparison'
  | 'settings';

export const PAGE_IDS: readonly PageId[] = [
  'home',
  'record',
  'library',
  'discoveries',
  'map',
  'space',
  'ideas',
  'idea-link',
  'comparison',
  'settings',
];

/**
 * ページ遷移ではなく、ページ内の位置を指す既存アンカー。
 * これらへのハッシュ変更ではページを切り替えない
 * （「本文へ移動」はApp側でハッシュを変えずにfocusだけ移すが、
 * URLへ直接入力された場合や履歴の戻る／進むでも壊れないよう守る）。
 */
const IN_PAGE_ANCHOR_HASHES: ReadonlySet<string> = new Set([
  '#main-content',
  '#settings-backup',
]);

export function hashForPage(page: PageId): string {
  return `#${page}`;
}

export function isInPageAnchorHash(hash: string): boolean {
  return IN_PAGE_ANCHOR_HASHES.has(hash);
}

/**
 * ハッシュから表示ページを決める。
 * - ページIDのハッシュはそのページ
 * - 設定画面内のアンカー（`#settings-backup`）は設定ページ
 *   （再読み込みしても設定画面へ戻れる）
 * - 空・`#`・不正なハッシュ（大文字、余分なパス等を含む）はホーム
 */
export function pageFromHash(hash: string): PageId {
  if (hash === '#settings-backup') return 'settings';
  const candidate = hash.startsWith('#') ? hash.slice(1) : hash;
  return (PAGE_IDS as readonly string[]).includes(candidate)
    ? (candidate as PageId)
    : 'home';
}

/**
 * ハッシュがそのページの正規形（`#<pageId>`）かどうか。
 * 空・不正・アンカー形式は正規形ではないため、呼び出し側で
 * `history.replaceState` により正規形へそろえられる
 * （ただしページ内アンカーはそのまま残してよい）。
 */
export function isCanonicalPageHash(hash: string): boolean {
  return hash === hashForPage(pageFromHash(hash));
}
