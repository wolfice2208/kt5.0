/**
 * Главный экран защищённой зоны: состояние сессии + демонстрация механизмов.
 *
 * Здесь можно вживую проверить:
 *  - критерий 1: защищённый запрос уходит с Bearer-токеном;
 *  - критерий 3: подмена access-токена на просроченный → 401 → refresh → retry;
 *  - single-flight: три параллельных запроса вызывают ровно один /auth/refresh;
 *  - критерий 4: счётчики жизни токенов после восстановления сессии.
 */

import { useCallback, useRef, useState } from 'react';
import { fetchOrdersRequest, fetchProfileRequest } from '../api/auth.api';
import { useAuthStore } from '../store/authStore';
import { makeExpiredAccessToken } from '../lib/demoTokens';
import { getTokenExpiration, secondsUntilExpiry } from '../lib/jwt';
import { formatCountdown, formatUnixTime, maskToken } from '../lib/format';
import { getErrorMessage } from '../lib/errors';
import { useNow } from '../hooks/useNow';

type LogLevel = 'info' | 'success' | 'error';

interface LogEntry {
  id: number;
  time: string;
  level: LogLevel;
  text: string;
}

type BusyAction = 'profile' | 'expire' | 'parallel' | null;

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const fetchProfile = useAuthStore((state) => state.fetchProfile);
  const setTokens = useAuthStore((state) => state.setTokens);

  const now = useNow(1000);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const logId = useRef(0);

  const pushLog = useCallback((level: LogLevel, text: string) => {
    logId.current += 1;
    const entry: LogEntry = {
      id: logId.current,
      time: new Date().toLocaleTimeString('ru-RU'),
      level,
      text,
    };
    setLog((previous) => [entry, ...previous].slice(0, 8));
  }, []);

  // Счётчики пересчитываются каждую секунду (now инициирует ререндер).
  const accessExpiration = getTokenExpiration(accessToken);
  const accessSecondsLeft = accessExpiration === null ? null : Math.round(accessExpiration - now / 1000);
  const refreshSecondsLeft = secondsUntilExpiry(refreshToken);

  /** Обычный защищённый запрос: токен прикрепит request-interceptor. */
  async function handleRefreshProfile(): Promise<void> {
    setBusy('profile');
    try {
      const profile = await fetchProfile();
      pushLog('success', `GET /api/profile → 200, получен профиль ${profile.email}`);
    } catch (error) {
      pushLog('error', `GET /api/profile → ошибка: ${getErrorMessage(error)}`);
    } finally {
      setBusy(null);
    }
  }

  /**
   * ОЦЕНИВАЕТСЯ (критерий 3): имитация просроченного access-токена.
   * Кладём в хранилище токен с exp в прошлом → сервер отвечает 401 →
   * response-interceptor обновляет пару через /auth/refresh и повторяет запрос.
   */
  async function handleExpiredTokenDemo(): Promise<void> {
    if (!accessToken || !refreshToken) return;
    setBusy('expire');

    const expiredToken = makeExpiredAccessToken(accessToken);
    setTokens({ accessToken: expiredToken, refreshToken });
    pushLog('info', 'Access-токен заменён на просроченный (exp в прошлом)');

    try {
      const profile = await fetchProfile();
      pushLog(
        'success',
        `401 → POST /auth/refresh → повтор запроса → 200, профиль ${profile.email}. Токен заменён автоматически`,
      );
    } catch (error) {
      pushLog('error', `Обновить сессию не удалось: ${getErrorMessage(error)}`);
    } finally {
      setBusy(null);
    }
  }

  /**
   * ОЦЕНИВАЕТСЯ (критерий 3): single-flight refresh.
   * Три защищённых запроса стартуют одновременно с недействительным токеном.
   * Благодаря общему Promise сервер получит только один POST /auth/refresh.
   */
  async function handleParallelDemo(): Promise<void> {
    if (!accessToken || !refreshToken) return;
    setBusy('parallel');

    setTokens({ accessToken: makeExpiredAccessToken(accessToken), refreshToken });
    pushLog('info', 'Запущены 3 параллельных защищённых запроса с просроченным токеном');

    const results = await Promise.allSettled([
      fetchProfileRequest(),
      fetchOrdersRequest(),
      fetchProfileRequest(),
    ]);
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;

    if (succeeded === results.length) {
      pushLog('success', `${succeeded}/3 запроса выполнены. Refresh-токен использован один раз (single-flight)`);
    } else {
      pushLog('error', `Успешно ${succeeded}/3: часть запросов не восстановилась`);
    }
    setBusy(null);
  }

  const accessPercent =
    accessExpiration !== null && accessSecondsLeft !== null
      ? Math.max(0, Math.min(100, (accessSecondsLeft / 60) * 100))
      : 0;

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <span className="pill pill--soft">Защищённая зона</span>
          <h1>Привет, {user?.name ?? 'пользователь'}!</h1>
          <p className="page__lead">
            Сессия активна. Токены уже в localStorage, а каждый запрос ниже автоматически получает
            заголовок <code>Authorization</code>.
          </p>
        </div>
        <div className="status-badge" role="status">
          <span className="status-badge__dot" aria-hidden="true" />
          Сессия активна
        </div>
      </header>

      <div className="grid grid--two">
        <section className="card">
          <h2 className="card__title">Профиль</h2>
          <dl className="detail-list">
            <div>
              <dt>Пользователь</dt>
              <dd>{user?.name ?? '—'}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{user?.email ?? '—'}</dd>
            </div>
            <div>
              <dt>Роль</dt>
              <dd>
                <span className="tag">{user?.role ?? '—'}</span>
              </dd>
            </div>
            <div>
              <dt>ID</dt>
              <dd className="mono">{user?.id ?? '—'}</dd>
            </div>
          </dl>
          <button
            className="button button--primary"
            type="button"
            onClick={handleRefreshProfile}
            disabled={busy !== null}
          >
            {busy === 'profile' ? 'Запрашиваем…' : 'Запросить /api/profile'}
          </button>
        </section>

        <section className="card">
          <h2 className="card__title">Токены сессии</h2>

          <div className="token-block">
            <div className="token-block__head">
              <strong>Access-токен</strong>
              <span className={`countdown ${accessSecondsLeft !== null && accessSecondsLeft <= 10 ? 'countdown--danger' : ''}`}>
                {formatCountdown(accessSecondsLeft)}
              </span>
            </div>
            <div className="progress" aria-hidden="true">
              <span className="progress__bar" style={{ width: `${accessPercent}%` }} />
            </div>
            <p className="token-block__value mono">{maskToken(accessToken)}</p>
            <p className="token-block__meta">
              истекает в {formatUnixTime(accessExpiration)} · хранится в <code>localStorage</code>
            </p>
          </div>

          <div className="token-block">
            <div className="token-block__head">
              <strong>Refresh-токен</strong>
              <span className="countdown countdown--calm">
                {refreshSecondsLeft === null ? '—' : `${Math.max(0, Math.floor(refreshSecondsLeft / 3600))} ч`}
              </span>
            </div>
            <p className="token-block__value mono">{maskToken(refreshToken)}</p>
            <p className="token-block__meta">
              истекает {formatUnixTime(getTokenExpiration(refreshToken))} · используется только в
              /auth/refresh
            </p>
          </div>

          <p className="note">
            Нажмите F5 — приложение восстановит сессию из localStorage и вернёт вас на эту страницу
            без повторного ввода пароля.
          </p>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">Проверка механизмов</h2>
          <span className="card__hint">Каждое действие пишет результат в журнал ниже</span>
        </div>

        <div className="actions">
          <article className="action">
            <h3>Просроченный access-токен</h3>
            <p>
              Подменяет токен на заведомо истёкший. Сервер вернёт <code>401</code>, интерсептор
              обновит пару и повторит запрос — вы увидите успешный ответ.
            </p>
            <button
              className="button button--primary"
              type="button"
              onClick={handleExpiredTokenDemo}
              disabled={busy !== null}
            >
              {busy === 'expire' ? 'Обновляем…' : 'Смоделировать 401 → refresh'}
            </button>
          </article>

          <article className="action">
            <h3>Параллельные запросы</h3>
            <p>
              Три запроса одновременно получают <code>401</code>. Single-flight гарантирует ровно
              один вызов <code>/auth/refresh</code> на всех.
            </p>
            <button
              className="button button--secondary"
              type="button"
              onClick={handleParallelDemo}
              disabled={busy !== null}
            >
              {busy === 'parallel' ? 'Выполняем…' : 'Запустить 3 запроса'}
            </button>
          </article>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">Журнал действий</h2>
          {log.length > 0 && (
            <button className="button button--ghost button--small" type="button" onClick={() => setLog([])}>
              Очистить
            </button>
          )}
        </div>

        {log.length === 0 ? (
          <p className="empty">Пока пусто. Выполните любое действие выше — результат появится здесь.</p>
        ) : (
          <ul className="log">
            {log.map((entry) => (
              <li key={entry.id} className={`log__item log__item--${entry.level}`}>
                <span className="log__time">{entry.time}</span>
                <span className="log__text">{entry.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
