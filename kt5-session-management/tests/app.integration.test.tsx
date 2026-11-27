/**
 * ============================================================================
 *  ИНТЕГРАЦИОННЫЕ ТЕСТЫ ИНТЕРФЕЙСА КТ5
 * ============================================================================
 *  Рендерят настоящее приложение (App + роутер + Zustand + axios) в jsdom и
 *  работают с настоящим mock-сервером. Проверяют пользовательские сценарии,
 *  по которым выставляются баллы:
 *
 *   - гость с защищённого маршрута попадает на форму входа;
 *   - форма входа реально отправляет /auth/login и открывает защищённую зону;
 *   - «F5» (размонтирование + сброс store) не разлогинивает пользователя;
 *   - кнопка «Выйти» очищает токены и возвращает на /login;
 *   - демо-кнопка «401 → refresh» обновляет токен и оставляет пользователя
 *     в защищённой зоне.
 * ============================================================================
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import App from '../src/App';
import { createAuthServer, DEMO_PASSWORD, DEMO_USER } from '../server/app.mjs';
import { resetAuthStoreForTests, useAuthStore } from '../src/store/authStore';
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from '../src/lib/tokenStorage';
import { isTokenExpired } from '../src/lib/jwt';

const TEST_PORT = 4100;
const API_BASE = `http://127.0.0.1:${TEST_PORT}`;

let server: Server;

function renderApp(initialPath = '/'): void {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

/**
 * Даёт завершиться фоновым промисам (запрос профиля после восстановления сессии,
 * обновление токена) внутри act(), чтобы React не ругался на обновления вне act.
 */
async function settleUi(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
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

beforeEach(() => {
  resetAuthStoreForTests();
});

afterEach(() => {
  cleanup();
});

describe('Интерфейс: жизненный цикл сессии', () => {
  it('гостя с защищённого маршрута перенаправляет на форму входа', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { name: /Вход в систему/i })).toBeTruthy();
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('форма входа сохраняет токены и открывает защищённую зону', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    const emailInput = await screen.findByLabelText('E-mail');
    const passwordInput = screen.getByLabelText('Пароль');

    await user.clear(emailInput);
    await user.type(emailInput, DEMO_USER.email);
    await user.clear(passwordInput);
    await user.type(passwordInput, DEMO_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    await settleUi();

    expect(await screen.findByRole('heading', { name: /Привет, Иван Студентов/i })).toBeTruthy();
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeTruthy();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeTruthy();
  });

  it('после «F5» пользователь остаётся авторизованным', async () => {
    await useAuthStore.getState().login({ email: DEMO_USER.email, password: DEMO_PASSWORD });

    renderApp('/');
    expect(await screen.findByRole('heading', { name: /Привет, Иван Студентов/i })).toBeTruthy();
    await settleUi();

    // Имитация перезагрузки: DOM уничтожен, память store сброшена,
    // localStorage остался — как после настоящего F5.
    cleanup();
    resetAuthStoreForTests();
    renderApp('/');

    expect(await screen.findByRole('heading', { name: /Привет, Иван Студентов/i })).toBeTruthy();
    await settleUi();
    expect(screen.queryByRole('heading', { name: /Вход в систему/i })).toBeNull();
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeTruthy();
  });

  it('кнопка «Выйти» очищает оба токена и возвращает на /login', async () => {
    const user = userEvent.setup();
    await useAuthStore.getState().login({ email: DEMO_USER.email, password: DEMO_PASSWORD });

    renderApp('/');
    await screen.findByRole('heading', { name: /Привет, Иван Студентов/i });
    await settleUi();
    await user.click(screen.getByRole('button', { name: 'Выйти' }));
    await settleUi();

    expect(await screen.findByRole('heading', { name: /Вход в систему/i })).toBeTruthy();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(window.localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('демо-кнопка «401 → refresh» обновляет токен, не разлогинивая пользователя', async () => {
    await useAuthStore.getState().login({ email: DEMO_USER.email, password: DEMO_PASSWORD });

    renderApp('/');
    await settleUi();
    const button = await screen.findByRole('button', { name: /Смоделировать 401/i });

    const statsBefore = (await axios.get<{ refresh: number }>(`${API_BASE}/__stats`)).data;

    // Клик и весь асинхронный цикл «401 → refresh → retry» держим внутри act(),
    // чтобы React-обновления не выходили за пределы тестового контекста.
    await act(async () => {
      fireEvent.click(button);
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    expect(await screen.findByText(/401 → POST \/auth\/refresh → повтор запроса → 200/i)).toBeTruthy();

    const statsAfter = (await axios.get<{ refresh: number }>(`${API_BASE}/__stats`)).data;
    const storedAccessToken = window.localStorage.getItem(ACCESS_TOKEN_KEY);

    expect(statsAfter.refresh - statsBefore.refresh).toBe(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(storedAccessToken).toBeTruthy();
    expect(isTokenExpired(storedAccessToken)).toBe(false);
    expect(screen.getByRole('heading', { name: /Привет, Иван Студентов/i })).toBeTruthy();
  });
});
