import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * 初期描画で例外が起きても真っ白にせず、再読み込みできる画面を出す。
 * Boltプレビューと通常ブラウザの両方で、原因切り分けの入口になる。
 */
export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[NOVA] 画面の描画に失敗しました。', error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="flex min-h-screen items-center justify-center bg-[#081225] px-5 py-10 text-slate-200">
        <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-center shadow-2xl">
          <p className="text-xs tracking-[0.22em] text-sky-300">2026 — EXPERIENCE DISCOVERY AI</p>
          <h1 className="mt-3 text-xl font-semibold text-white">画面を表示できませんでした</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            一時的な読み込み失敗の可能性があります。再読み込みしても直らない場合は、開発者ツールのコンソールに出たエラーを確認してください。
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-sky-400"
          >
            再読み込みする
          </button>
        </section>
      </main>
    );
  }
}
