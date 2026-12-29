import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(import.meta.dirname, '../..'), '');
  const serverPort = process.env.PORT ?? env.PORT ?? '3001';
  if (!/^\d+$/.test(serverPort) || Number(serverPort) < 1 || Number(serverPort) > 65535) {
    throw new Error('PORT doit être compris entre 1 et 65535.');
  }
  const serverUrl = `http://127.0.0.1:${serverPort}`;
  return {
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/socket.io': { target: serverUrl, ws: true }, '/health': serverUrl },
  },
  build: { rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } } },
  };
});
