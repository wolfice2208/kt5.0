/**
 * ============================================================================
 *  АВТОТЕСТЫ КТ5
 * ============================================================================
 *  Проверяют именно те сценарии, по которым выставляются баллы:
 *
 *   1. Вход сохраняет access- и refresh-токены; request-interceptor
 *      прикрепляет Bearer-заголовок.
 *   2. Выход полностью очищает оба токена и сбрасывает Zustand-состояние.
 *   3. 401 → POST /auth/refresh → автоматический повтор запроса;
 *      при неудаче refresh сессия очищается и приходит событие session-expired.
 *      Отдельно проверяется single-flight: N параллельных 401 = 1 refresh.
 *   4. Сессия восстанавливается после «перезагрузки» (сброс store + чтение
 *      localStorage): и с живым access-токеном, и через refresh.
 *
 *  Тесты работают с настоящим HTTP-сервером (server/app.mjs) и настоящими
 *  подписанными JWT — axios-интерсепторы проходят полный сетевой цикл.
 * ============================================================================
 */

import axios from 'axios';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, DEMO_USER, createAuthServer } from '../server/app.mjs';
import { http, refreshAccessToken } from '../src/api/http';
import { onSessionExpired } from '../src/api/authEvents';
import { resetAuthStoreForTests, useAuthStore } from '../src/store/authStore';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  clearTokens,
  readTokens,
  saveTokens,
} from '../src/lib/tokenStorage';
import { getUserFromToken, isTokenExpired } from '../src/lib/jwt';
import { makeExpiredAccessToken } from '../src/lib/demoTokens';
import type { AuthTokens } from '../src/api/types';

const API_BASE = 'http://127.0.0.1:4100';
const TEST_PORT = 4100;

interface Stats {
  login: number;
  refresh: number;
  refreshFailed: number;
  logout: number;
  unauthorized: number;
}

let server: Server;

async function getStats(): Promise<Stats> {
  const { data } = await axios.get<Stats>(`${API_BASE}/__stats`);
  return data;
}

async function resetStats(): Promise<void> {
  await axios.post(`${API_BASE}/__stats/reset`);
}

/** Вход через store — как это делает форма. */
async function loginDemo(): Promise<void> {
  await useAuthStore.getState().login({ email: DEMO_USER.email, password: DEMO_PASSWORD });
}

/** Достаёт сохранённые токены и падает, если их нет (помощник для assert'ов). */
function requireTokens(): AuthTokens {
  const { accessToken, refreshToken } = readTokens();
  if (!accessToken || !refreshToken) {
    throw new Error('Ожидались сохранённые access- и refresh-токены');
  }
  return { accessToken, refreshToken };
}

/** Подменяет access-токен на просроченный, сохраняя рабочий refresh. */
function useExpiredAccessToken(): string {
  const tokens = requireTokens();
  const expired = makeExpiredAccessToken(tokens.accessToken);
  useAuthStore.getState().setTokens({ accessToken: expired, refreshToken: tokens.refreshToken });
  return expired;
}

beforeAll(async () => {
  server = createAuthServer({ accessTokenTtlSeconds: 60 });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(TEST_PORT, '127.0.0.1', resolve);
  });
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  resetAuthStoreForTests();
  window.localStorage.clear();
  await resetStats();
});

/* ==========================================================================
 *  Критерий 1 — вход, сохранение токенов, Bearer-заголовок
 * ======================================================================= */

describe('Критерий 1: вход и прикрепление токена', () => {
  it('сохраняет access и refresh в localStorage и переводит store в authenticated', async () => {
    await loginDemo();

    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.email).toBe(DEMO_USER.email);

    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeTruthy();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeTruthy();
    expect(state.accessToken).toBe(window.localStorage.getItem(ACCESS_TOKEN_KEY));
  });

  it('request-interceptor прикрепляет Authorization: Bearer к защищённому запросу', async () => {
    await loginDemo();
    const { accessToken } = requireTokens();

    const response = await http.get<{ user: { email: string } }>('/api/profile');

    expect(response.status).toBe(200);
    expect(response.data.user.email).toBe(DEMO_USER.email);
    expect(response.config.headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
  });

  it('неверный пароль не создаёт сессию и возвращает 401', async () => {
    await expect(
      useAuthStore.getState().login({ email: DEMO_USER.email, password: 'wrong-password' }),
    ).rejects.toBeTruthy();

    expect(useAuthStore.getState().status).not.toBe('authenticated');
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });
});

/* ==========================================================================
 *  Критерий 2 — выход
 * ======================================================================= */

describe('Критерий 2: выход очищает сессию', () => {
  it('удаляет оба токена и сбрасывает состояние авторизации', async () => {
    await loginDemo();
    requireTokens();

    await useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.refreshToken).toBeNull();
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('после выхода защищённый запрос уходит без токена и получает 401', async () => {
    await loginDemo();
    await useAuthStore.getState().logout();

    const response = await http.get('/api/profile', { validateStatus: () => true });

    expect(response.status).toBe(401);
    expect(response.config.headers.get('Authorization')).toBeUndefined();
  });

  it('clearTokens удаляет ровно два ключа сессии', () => {
    saveTokens({ accessToken: 'access-demo', refreshToken: 'refresh-demo' });
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-demo');
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-demo');

    clearTokens();

    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });
});

/* ==========================================================================
 *  Критерий 3 — refresh через 401 и single-flight
 * ======================================================================= */

describe('Критерий 3: обновление access-токена', () => {
  it('401 → POST /auth/refresh → повтор исходного запроса', async () => {
    await loginDemo();
    const expiredToken = useExpiredAccessToken();
    const statsBefore = await getStats();

    const response = await http.get<{ user: { email: string } }>('/api/profile');

    const statsAfter = await getStats();
    expect(response.status).toBe(200);
    expect(response.data.user.email).toBe(DEMO_USER.email);

    // Ровно один 401 и ровно один refresh.
    expect(statsAfter.unauthorized - statsBefore.unauthorized).toBe(1);
    expect(statsAfter.refresh - statsBefore.refresh).toBe(1);

    // Новый access-токен действительно сохранён и уже не просрочен.
    const stored = requireTokens();
    expect(stored.accessToken).not.toBe(expiredToken);
    expect(isTokenExpired(stored.accessToken)).toBe(false);
    expect(useAuthStore.getState().accessToken).toBe(stored.accessToken);
  });

  it('single-flight: три параллельных 401 вызывают только один refresh', async () => {
    await loginDemo();
    useExpiredAccessToken();
    const statsBefore = await getStats();

    const responses = await Promise.all([
      http.get('/api/profile'),
      http.get('/api/orders'),
      http.get('/api/profile'),
    ]);

    const statsAfter = await getStats();
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(statsAfter.refresh - statsBefore.refresh).toBe(1);
  });

  it('ротация: после refresh старый refresh-токен отклоняется', async () => {
    await loginDemo();
    const previous = requireTokens();

    const refreshed = await refreshAccessToken();
    expect(refreshed.refreshToken).not.toBe(previous.refreshToken);

    const replay = await axios.post(
      `${API_BASE}/auth/refresh`,
      { refreshToken: previous.refreshToken },
      { validateStatus: () => true },
    );
    expect(replay.status).toBe(401);
  });

  it('если refresh не удался, токены очищаются и приходит событие session-expired', async () => {
    await loginDemo();
    const tokens = requireTokens();
    const reasons: string[] = [];
    const unsubscribe = onSessionExpired((detail) => reasons.push(detail.reason));

    try {
      useAuthStore
        .getState()
        .setTokens({ accessToken: makeExpiredAccessToken(tokens.accessToken), refreshToken: 'broken.refresh.token' });

      await expect(http.get('/api/profile')).rejects.toBeTruthy();

      const state = useAuthStore.getState();
      expect(state.status).toBe('unauthenticated');
      expect(state.accessToken).toBeNull();
      expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
      expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
      expect(reasons.length).toBeGreaterThan(0);
    } finally {
      unsubscribe();
    }
  });

  it('при отсутствии refresh-токена обновление невозможно — сессия сбрасывается', async () => {
    await loginDemo();
    useExpiredAccessToken();
    // Имитируем ситуацию «refresh-токен потерян/удалён вручную».
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);

    await expect(http.get('/api/profile')).rejects.toBeTruthy();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });
});

/* ==========================================================================
 *  Критерий 4 — восстановление сессии после F5
 * ======================================================================= */

describe('Критерий 4: восстановление сессии после перезагрузки', () => {
  it('с живым access-токеном сессия восстанавливается без обращения к /auth/refresh', async () => {
    await loginDemo();
    const statsBefore = await getStats();

    // «Перезагрузка»: память store сброшена, localStorage остался.
    resetAuthStoreForTests();
    await useAuthStore.getState().initialize();

    const statsAfter = await getStats();
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().user?.email).toBe(DEMO_USER.email);
    expect(statsAfter.refresh - statsBefore.refresh).toBe(0);
  });

  it('с просроченным access-токеном сессия восстанавливается через refresh', async () => {
    await loginDemo();
    const tokens = requireTokens();
    useAuthStore
      .getState()
      .setTokens({ accessToken: makeExpiredAccessToken(tokens.accessToken), refreshToken: tokens.refreshToken });

    resetAuthStoreForTests();
    const statsBefore = await getStats();
    await useAuthStore.getState().initialize();
    const statsAfter = await getStats();

    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(statsAfter.refresh - statsBefore.refresh).toBe(1);
    expect(isTokenExpired(useAuthStore.getState().accessToken)).toBe(false);
  });

  it('без токенов остаётся гостем', async () => {
    resetAuthStoreForTests();
    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('если refresh-токен недействителен, сессия не восстанавливается и токены удаляются', async () => {
    await loginDemo();
    const tokens = requireTokens();
    saveTokens({
      accessToken: makeExpiredAccessToken(tokens.accessToken),
      refreshToken: 'expired-or-broken-refresh',
    });

    resetAuthStoreForTests();
    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('initialize идемпотентен: повторный вызов не дублирует refresh', async () => {
    await loginDemo();
    const tokens = requireTokens();
    useAuthStore
      .getState()
      .setTokens({ accessToken: makeExpiredAccessToken(tokens.accessToken), refreshToken: tokens.refreshToken });

    resetAuthStoreForTests();
    const statsBefore = await getStats();
    await Promise.all([
      useAuthStore.getState().initialize(),
      useAuthStore.getState().initialize(),
      useAuthStore.getState().initialize(),
    ]);
    const statsAfter = await getStats();

    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(statsAfter.refresh - statsBefore.refresh).toBe(1);
  });
});

/* ==========================================================================
 *  Вспомогательные проверки JWT-хелперов
 * ======================================================================= */

describe('Разбор JWT на клиенте', () => {
  it('извлекает пользователя и корректно определяет просроченность', async () => {
    await loginDemo();
    const { accessToken } = requireTokens();

    expect(isTokenExpired(accessToken)).toBe(false);
    expect(getUserFromToken(accessToken)?.email).toBe(DEMO_USER.email);
    expect(getUserFromToken('not-a-jwt')).toBeNull();
    expect(isTokenExpired(makeExpiredAccessToken(accessToken))).toBe(true);
  });
});
