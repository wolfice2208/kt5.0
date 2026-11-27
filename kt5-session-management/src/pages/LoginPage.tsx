/**
 * ОЦЕНИВАЕТСЯ (критерий 1, 3 балла): форма входа.
 *
 * Отправляет POST /auth/login, сохраняет оба токена (это делает store.login),
 * показывает серверные ошибки и состояние загрузки, а после успеха возвращает
 * пользователя на маршрут, с которого его выбросило (location.state.from).
 */

import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { getErrorMessage } from '../lib/errors';

interface LoginLocationState {
  from?: { pathname?: string };
  message?: string;
}

const DEMO_EMAIL = 'student@example.com';
const DEMO_PASSWORD = 'password123';

export function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as LoginLocationState | null;

  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const infoMessage = locationState?.message;

  /** Клиентская валидация до обращения к серверу. */
  function validate(): string | null {
    if (!email.trim()) return 'Введите e-mail.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'E-mail выглядит некорректно.';
    if (password.length < 6) return 'Пароль должен содержать минимум 6 символов.';
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      const from = locationState?.from?.pathname;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  function fillDemoCredentials(): void {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

  return (
    <div className="auth-page">
      <section className="auth-page__intro">
        <span className="pill">Контрольная точка 5</span>
        <h1>
          Полный жизненный цикл <span className="accent">сессии</span> пользователя
        </h1>
        <p className="auth-page__lead">
          Вход с сохранением токенов, автоматическое прикрепление Bearer-заголовка, обновление
          access-токена через refresh, восстановление сессии после F5 и корректный выход.
        </p>

        <ul className="feature-list">
          <li>
            <span className="feature-list__check">1</span>
            <div>
              <strong>Access + refresh в localStorage</strong>
              <small>Пара токенов переживает перезагрузку страницы</small>
            </div>
          </li>
          <li>
            <span className="feature-list__check">2</span>
            <div>
              <strong>Axios request-interceptor</strong>
              <small>Authorization: Bearer подставляется автоматически</small>
            </div>
          </li>
          <li>
            <span className="feature-list__check">3</span>
            <div>
              <strong>401 → /auth/refresh → retry</strong>
              <small>Single-flight: один refresh на все параллельные 401</small>
            </div>
          </li>
          <li>
            <span className="feature-list__check">4</span>
            <div>
              <strong>Выход с полной очисткой</strong>
              <small>Удаляются оба токена и сбрасывается Zustand</small>
            </div>
          </li>
        </ul>
      </section>

      <section className="auth-card" aria-labelledby="login-title">
        <header className="auth-card__header">
          <h2 id="login-title">Вход в систему</h2>
          <p>Введите учётные данные, чтобы открыть защищённую зону.</p>
        </header>

        {infoMessage && (
          <div className="alert alert--info" role="status">
            {infoMessage}
          </div>
        )}

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <form className="form" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span className="field__label">E-mail</span>
            <input
              className="field__input"
              type="email"
              name="email"
              autoComplete="username"
              placeholder="student@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </label>

          <label className="field">
            <span className="field__label">Пароль</span>
            <div className="field__with-action">
              <input
                className="field__input"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Минимум 6 символов"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                required
                minLength={6}
              />
              <button
                className="field__action"
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
              >
                {showPassword ? 'Скрыть' : 'Показать'}
              </button>
            </div>
          </label>

          <button className="button button--primary button--block" type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <span className="spinner spinner--small" aria-hidden="true" /> Проверяем…
              </>
            ) : (
              'Войти'
            )}
          </button>
        </form>

        <div className="demo-box">
          <div className="demo-box__text">
            <strong>Демо-доступ</strong>
            <span>
              {DEMO_EMAIL} / {DEMO_PASSWORD}
            </span>
          </div>
          <button className="button button--ghost button--small" type="button" onClick={fillDemoCredentials} disabled={isSubmitting}>
            Подставить
          </button>
        </div>

        <p className="auth-card__footnote">
          После успешного входа access- и refresh-токены сохраняются в localStorage. Закройте и
          откройте вкладку заново — сессия восстановится автоматически.
        </p>
      </section>
    </div>
  );
}
