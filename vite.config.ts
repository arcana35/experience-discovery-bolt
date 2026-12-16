import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Bolt(WebContainer)でもプレビュー先を検出しやすいよう、
// dev/previewとも全インターフェース・固定ポートで待ち受ける。
// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // BoltのプレビューはWebContainer系ホスト名経由でアクセスするため、
    // ViteのHostチェックで403にならないよう許可する（開発用設定）。
    allowedHosts: ['.webcontainer-api.io', '.local-credentialless.webcontainer-api.io'],
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['.webcontainer-api.io', '.local-credentialless.webcontainer-api.io'],
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  worker: {
    format: 'es',
  },
});
