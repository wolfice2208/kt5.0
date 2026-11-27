import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Единый конфиг для Vite (dev/build) и Vitest (тесты).
// В dev-режиме клиент ходит на относительные пути /auth и /api,
// которые проксируются на локальный mock-сервер (server/mock-server.mjs, порт 4000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/auth': { target: 'http://127.0.0.1:4000', changeOrigin: true },
      '/api': { target: 'http://127.0.0.1:4000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // threads-пул не создаёт дочерних процессов — тесты запускаются
    // одинаково в обычном окружении и в ограниченных песочницах.
    pool: 'threads',
    // Файлы тестов используют общий mock-сервер на одном порту,
    // поэтому запускаем их последовательно.
    fileParallelism: false,
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    // Тестовый API-сервер поднимается на этом же порту в tests/session.test.ts.
    env: { VITE_API_URL: 'http://127.0.0.1:4100' },
    environmentOptions: { jsdom: { url: 'http://127.0.0.1:4100/' } },
    restoreMocks: true,
    testTimeout: 15000,
  },
});
