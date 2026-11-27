/**
 * Общий каркас защищённой зоны: шапка с навигацией, пользователем и кнопкой выхода.
 * Кнопка выхода вызывает logout() из Zustand-хранилища (критерий 2).
 */

import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function Layout() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const [isLeaving, setIsLeaving] = useState(false);

  async function handleLogout(): Promise<void> {
    setIsLeaving(true);
    try {
      // logout() сначала очищает localStorage и Zustand, затем — сервер.
      await logout();
      navigate('/login', {
        replace: true,
        state: { message: 'Вы вышли из системы. Access- и refresh-токены удалены.' },
      });
    } finally {
      setIsLeaving(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__inner">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">
              КТ5
            </span>
            <span className="brand__text">
              <strong>Управление сессией</strong>
              <small>React · Zustand · Axios</small>
            </span>
          </div>

          <nav className="nav" aria-label="Основная навигация">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav__link nav__link--active' : 'nav__link')}>
              Обзор сессии
            </NavLink>
            <NavLink
              to="/orders"
              className={({ isActive }) => (isActive ? 'nav__link nav__link--active' : 'nav__link')}
            >
              Заказы
            </NavLink>
          </nav>

          <div className="user-chip">
            <span className="user-chip__avatar" aria-hidden="true">
              {user ? initials(user.name) : '?'}
            </span>
            <span className="user-chip__info">
              <strong>{user?.name ?? 'Пользователь'}</strong>
              <small>{user?.email}</small>
            </span>
            <button className="button button--ghost button--small" type="button" onClick={handleLogout} disabled={isLeaving}>
              {isLeaving ? 'Выходим…' : 'Выйти'}
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        <span>КТ5 · Раздел 5 «Формы, авторизация и работа с токенами»</span>
        <span className="app-footer__dot" aria-hidden="true">
          •
        </span>
        <span>access + refresh · 401 → refresh → retry</span>
      </footer>
    </div>
  );
}
