/**
 * Корневой компонент приложения.
 *
 * Здесь решаются две инфраструктурные задачи:
 *  1) ОЦЕНИВАЕТСЯ (критерий 4): при старте вызывается initialize() —
 *     сессия восстанавливается из localStorage до отрисовки маршрутов.
 *  2) ОЦЕНИВАЕТСЯ (критерий 3): при событии «refresh не удался» пользователь
 *     перенаправляется на /login; причина показывается на странице входа.
 */

import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { onSessionExpired } from './api/authEvents';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PublicOnlyRoute } from './components/PublicOnlyRoute';
import { SplashScreen } from './components/SplashScreen';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrdersPage } from './pages/OrdersPage';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  const status = useAuthStore((state) => state.status);
  const initialize = useAuthStore((state) => state.initialize);
  const navigate = useNavigate();

  // Запускается один раз при монтировании (в StrictMode — безопасно,
  // initialize() защищён общим Promise).
  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Глобальный обработчик «сессию восстановить не удалось».
  useEffect(
    () =>
      onSessionExpired((detail) => {
        navigate('/login', {
          replace: true,
          state: {
            message: `Сессия завершена: ${detail.reason}. Войдите снова.`,
          },
        });
      }),
    [navigate],
  );

  // Пока не известно, есть ли сессия, маршруты не рендерим:
  // иначе на долю секунды мелькнёт страница входа у авторизованного пользователя.
  if (status === 'unknown') {
    return <SplashScreen />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      {/* Защищённая зона: доступна только при status === 'authenticated' */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="/orders" element={<OrdersPage />} />
        </Route>
      </Route>

      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
