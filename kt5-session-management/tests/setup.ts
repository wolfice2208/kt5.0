/**
 * Общая подготовка тестов: чистое localStorage перед каждым сценарием.
 * tsconfig включает tests/, поэтому здесь доступны и DOM, и Node-типы.
 */

import { afterEach } from 'vitest';

// Значение читается src/api/config.ts в момент импорта модуля.
// Дублирует test.env из vite.config.ts — так тесты не зависят от порядка загрузки.
import.meta.env.VITE_API_URL = 'http://127.0.0.1:4100';

afterEach(() => {
  window.localStorage.clear();
});
