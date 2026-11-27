/**
 * ============================================================================
 *  MOCK-СЕРВЕР АУТЕНТИФИКАЦИИ (учебный backend для КТ5)
 * ============================================================================
 *  Полноценно, без внешних зависимостей, реализует контракт, который ожидает
 *  клиент:
 *
 *    POST /auth/login    → { accessToken, refreshToken, user }   (401 при ошибке)
 *    POST /auth/refresh  → { accessToken, refreshToken }         (401, если refresh мёртв)
 *    POST /auth/logout   → 204, refresh-токен отзывается
 *    GET  /api/profile   → защищённый ресурс (Bearer access)
 *    GET  /api/orders    → защищённый ресурс (Bearer access)
 *
 *  Токены — настоящие JWT (HS256) с подписью. Access-токен живёт 60 секунд
 *  (настраивается ACCESS_TOKEN_TTL_SECONDS), refresh — 7 суток и ротируется
 *  при каждом обновлении: старый jti попадает в чёрный список.
 *
 *  Сервер используется и приложением (npm run dev), и автотестами
 *  (tests/session.test.ts), поэтому вынесен в отдельный модуль.
 * ============================================================================
 */

import { createServer } from 'node:http';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/** Демонстрационная учётная запись. */
export const DEMO_USER = Object.freeze({
  id: 'u-1001',
  email: 'student@example.com',
  name: 'Иван Студентов',
  role: 'student',
});

export const DEMO_PASSWORD = 'password123';

const DEFAULT_SECRET = 'kt5-session-demo-secret';

const DEMO_ORDERS = [
  { id: 'ORD-1041', title: 'React-разработка: модуль авторизации', amount: 84000, status: 'в работе' },
  { id: 'ORD-1042', title: 'Интеграция refresh-токенов', amount: 36500, status: 'в работе' },
  { id: 'ORD-1043', title: 'Аудит безопасности сессии', amount: 21000, status: 'ожидает' },
  { id: 'ORD-1044', title: 'Вёрстка страницы входа', amount: 12800, status: 'завершён' },
];

/* ---------------------------------------------------------------------------
 *  JWT (HS256) без внешних библиотек
 * ------------------------------------------------------------------------- */

function base64UrlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

/** Создаёт подписанный JWT с iat/exp. */
function createToken(claims, { secret, ttlSeconds }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({ ...claims, iat: issuedAt, exp: issuedAt + ttlSeconds }),
  );
  const signature = sign(`${header}.${payload}`, secret);
  return `${header}.${payload}.${signature}`;
}

/**
 * Проверяет подпись, срок действия и тип токена.
 * Возвращает payload либо null — вызывающий код сам формирует 401.
 */
function verifyToken(token, { secret, expectedType }) {
  if (typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, payload, signature] = parts;
  const expectedSignature = sign(`${header}.${payload}`, secret);

  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (actualBuffer.length !== expectedBuffer.length) return null;
  if (!timingSafeEqual(actualBuffer, expectedBuffer)) return null;

  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!claims || typeof claims !== 'object') return null;
  if (expectedType && claims.type !== expectedType) return null;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) return null;

  return claims;
}

/* ---------------------------------------------------------------------------
 *  HTTP-утилиты
 * ------------------------------------------------------------------------- */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '600',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendEmpty(res, status) {
  res.writeHead(status, { ...CORS_HEADERS, 'Cache-Control': 'no-store' });
  res.end();
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Слишком большое тело запроса'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Некорректный JSON в теле запроса'));
      }
    });
    req.on('error', reject);
  });
}

/* ---------------------------------------------------------------------------
 *  Фабрика сервера
 * ------------------------------------------------------------------------- */

/**
 * @param {object} [options]
 * @param {number} [options.accessTokenTtlSeconds] время жизни access-токена
 * @param {number} [options.refreshTokenTtlSeconds] время жизни refresh-токена
 * @param {string} [options.jwtSecret] секрет подписи
 * @returns {import('node:http').Server}
 */
export function createAuthServer(options = {}) {
  const secret = options.jwtSecret ?? process.env.JWT_SECRET ?? DEFAULT_SECRET;
  const accessTtl = Number(
    options.accessTokenTtlSeconds ?? process.env.ACCESS_TOKEN_TTL_SECONDS ?? 60,
  );
  const refreshTtl = Number(
    options.refreshTokenTtlSeconds ?? process.env.REFRESH_TOKEN_TTL_SECONDS ?? 7 * 24 * 3600,
  );

  /** Отозванные refresh-токены (ротация + выход). В памяти: учебный сервер. */
  const revokedRefreshTokens = new Set();

  /** Счётчики для автотестов: проверяют single-flight и число 401. */
  const stats = { login: 0, refresh: 0, refreshFailed: 0, logout: 0, unauthorized: 0 };

  function issueTokenPair(user) {
    const accessToken = createToken(
      { sub: user.id, email: user.email, name: user.name, role: user.role, type: 'access' },
      { secret, ttlSeconds: accessTtl },
    );

    const refreshToken = createToken(
      { sub: user.id, type: 'refresh', jti: randomUUID() },
      { secret, ttlSeconds: refreshTtl },
    );

    return { accessToken, refreshToken };
  }

  /** Проверка Bearer-заголовка для защищённых эндпоинтов. */
  function authenticate(req, res) {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      stats.unauthorized += 1;
      sendJson(res, 401, { message: 'Требуется access-токен', code: 'ACCESS_TOKEN_MISSING' });
      return null;
    }

    const claims = verifyToken(token, { secret, expectedType: 'access' });
    if (!claims) {
      stats.unauthorized += 1;
      sendJson(res, 401, { message: 'Access-токен недействителен или истёк', code: 'ACCESS_TOKEN_INVALID' });
      return null;
    }

    return claims;
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = req.method ?? 'GET';

    if (method === 'OPTIONS') {
      sendEmpty(res, 204);
      return;
    }

    if (path === '/health' && method === 'GET') {
      sendJson(res, 200, { status: 'ok', accessTokenTtlSeconds: accessTtl });
      return;
    }

    /* --- Служебные эндпоинты для автотестов ------------------------------ */
    if (path === '/__stats' && method === 'GET') {
      sendJson(res, 200, stats);
      return;
    }
    if (path === '/__stats/reset' && method === 'POST') {
      for (const key of Object.keys(stats)) stats[key] = 0;
      sendJson(res, 200, stats);
      return;
    }

    /* --- Вход ------------------------------------------------------------ */
    if (path === '/auth/login' && method === 'POST') {
      stats.login += 1;
      const body = await readJsonBody(req);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !password) {
        sendJson(res, 400, { message: 'Укажите e-mail и пароль', code: 'VALIDATION_ERROR' });
        return;
      }

      const isValid = email === DEMO_USER.email.toLowerCase() && password === DEMO_PASSWORD;
      if (!isValid) {
        // Намеренно не уточняем, что именно неверно.
        sendJson(res, 401, { message: 'Неверный e-mail или пароль', code: 'INVALID_CREDENTIALS' });
        return;
      }

      sendJson(res, 200, {
        ...issueTokenPair(DEMO_USER),
        user: { ...DEMO_USER },
      });
      return;
    }

    /* --- Обновление access-токена ---------------------------------------- */
    if (path === '/auth/refresh' && method === 'POST') {
      stats.refresh += 1;
      const body = await readJsonBody(req);
      const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken : '';

      const claims = verifyToken(refreshToken, { secret, expectedType: 'refresh' });

      if (!claims || revokedRefreshTokens.has(claims.jti)) {
        stats.refreshFailed += 1;
        sendJson(res, 401, {
          message: claims ? 'Refresh-токен отозван' : 'Refresh-токен недействителен или истёк',
          code: 'REFRESH_TOKEN_INVALID',
        });
        return;
      }

      // Ротация: старый refresh-токен больше нельзя использовать повторно.
      revokedRefreshTokens.add(claims.jti);

      sendJson(res, 200, {
        ...issueTokenPair(DEMO_USER),
        user: { ...DEMO_USER },
      });
      return;
    }

    /* --- Выход ------------------------------------------------------------ */
    if (path === '/auth/logout' && method === 'POST') {
      stats.logout += 1;
      const body = await readJsonBody(req);
      const claims = verifyToken(body.refreshToken, { secret, expectedType: 'refresh' });
      if (claims?.jti) revokedRefreshTokens.add(claims.jti);
      sendEmpty(res, 204);
      return;
    }

    /* --- Защищённые ресурсы ---------------------------------------------- */
    if (path === '/api/profile' && method === 'GET') {
      const claims = authenticate(req, res);
      if (!claims) return;

      sendJson(res, 200, {
        user: {
          id: claims.sub,
          email: claims.email,
          name: claims.name,
          role: claims.role,
        },
        tokenExpiresAt: new Date(claims.exp * 1000).toISOString(),
        serverTime: new Date().toISOString(),
      });
      return;
    }

    if (path === '/api/orders' && method === 'GET') {
      const claims = authenticate(req, res);
      if (!claims) return;

      sendJson(res, 200, { items: DEMO_ORDERS, requestedBy: claims.email });
      return;
    }

    sendJson(res, 404, { message: `Маршрут ${method} ${path} не найден`, code: 'NOT_FOUND' });
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (res.headersSent) return;
      sendJson(res, 400, {
        message: error instanceof Error ? error.message : 'Ошибка запроса',
        code: 'BAD_REQUEST',
      });
    });
  });
}
