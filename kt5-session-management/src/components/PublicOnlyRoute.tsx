/** Маршрут только для гостей: авторизованного пользователя уводим на главную. */

import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

interface PublicOnlyRouteProps {
  children: ReactNode;
}

interface LocationState {
  from?: { pathname?: string };
}

export function PublicOnlyRoute({ children }: PublicOnlyRouteProps) {
  const status = useAuthStore((state) => state.status);
  const location = useLocation();

  if (status === 'authenticated') {
    const from = (location.state as LocationState | null)?.from?.pathname;
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />;
  }

  return <>{children}</>;
}
