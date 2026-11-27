/**
 * Запуск dev-окружения одной командой: `npm run dev`.
 * Поднимает mock-API (порт 4000) и Vite (порт 5173) с общим выводом в консоль.
 * Остановка по Ctrl+C корректно гасит оба процесса.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(viteBin)) {
  console.error('[dev] Не найдены зависимости. Выполните: npm install');
  process.exit(1);
}

const children = [];

function run(command, args, name) {
  const child = spawn(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env },
  });

  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[dev] ${name} завершился с кодом ${code}`);
      shutdown();
    }
  });

  children.push(child);
  return child;
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(0);
}

run(process.execPath, [path.join(rootDir, 'server', 'mock-server.mjs')], 'mock-api');
run(process.execPath, [viteBin], 'vite');

console.log('[dev] Клиент: http://localhost:5173  ·  API: http://127.0.0.1:4000');
console.log('[dev] Для остановки нажмите Ctrl+C');

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, shutdown);
}
