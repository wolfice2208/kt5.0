/**
 * События уровня сессии.
 *
 * HTTP-слой не знает про React Router и Zustand: когда обновить токен
 * не удалось, он лишь сообщает об этом через CustomEvent. Подписчики —
 * Zustand-хранилище (сбрасывает состояние) и App (уводит на /login).
 * Такое разделение убирает циклические импорты http ↔ store ↔ router.
 */

import type { SessionExpiredDetail } from './types.session';

export const SESSION_EXPIRED_EVENT = 'kt5:session-expired';

/** Сообщает приложению, что сессия умерла и требуется повторный вход. */
export function emitSessionExpired(reason: string): void {
  if (typeof window === 'undefined') return;
  const detail: SessionExpiredDetail = { reason, at: Date.now() };
  window.dispatchEvent(new CustomEvent<SessionExpiredDetail>(SESSION_EXPIRED_EVENT, { detail }));
}

/** Подписка на событие. Возвращает функцию отписки (для useEffect). */
export function onSessionExpired(listener: (detail: SessionExpiredDetail) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<SessionExpiredDetail>).detail;
    listener(detail ?? { reason: 'Сессия истекла', at: Date.now() });
  };
  window.addEventListener(SESSION_EXPIRED_EVENT, handler);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
}
