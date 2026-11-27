/**
 * Точка запуска mock-сервера: npm run server (или автоматически в npm run dev).
 * Порт и TTL токенов настраиваются через .env / переменные окружения.
 */

import { createAuthServer, DEMO_PASSWORD, DEMO_USER } from './app.mjs';

const port = Number(process.env.PORT ?? 4000);
const host = '127.0.0.1';

const server = createAuthServer();

server.listen(port, host, () => {
  console.log(`[mock-api] http://${host}:${port}`);
  console.log(`[mock-api] демо-доступ: ${DEMO_USER.email} / ${DEMO_PASSWORD}`);
  console.log(`[mock-api] access TTL: ${process.env.ACCESS_TOKEN_TTL_SECONDS ?? 60} c`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[mock-api] Порт ${port} уже занят. Остановите другой процесс или задайте PORT.`);
    process.exit(1);
  }
  console.error('[mock-api] ошибка сервера:', error);
  process.exit(1);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
