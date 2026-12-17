/**
 * `npm run smoke` の起動口。
 *
 * テストランナーやesbuild（transitive依存）を直接の前提にせず、
 * 既存の直接依存であるViteのSSRロードで scripts/smoke.ts を読み込む。
 * ViteがTypeScript変換と `@/` エイリアス解決を行うため、
 * アプリ本体と同じimport経路で純粋ロジックを検証できる。
 * ネットワーク・APIキー・保存データには触れない。
 */
import { fileURLToPath, URL } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

const server = await createServer({
  // アプリ用vite.config.ts（Reactプラグイン等）は読み込まず、最小構成で起動する
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
});

try {
  const smoke = await server.ssrLoadModule('/scripts/smoke.ts');
  const passed = smoke.runSmokeTests();
  console.log(`\nsmoke: ${passed} checks passed`);
} catch (error) {
  console.error('\nsmoke: FAILED');
  console.error(error);
  process.exitCode = 1;
} finally {
  await server.close();
}
