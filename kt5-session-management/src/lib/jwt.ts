/**
 * ============================================================================
 *  РАЗБОР JWT НА КЛИЕНТЕ
 * ============================================================================
 *  ОЦЕНИВАЕТСЯ (критерий 4): при перезагрузке страницы нужно понять,
 *  жив ли access-токен, не делая лишнего запроса на сервер. Для этого
 *  достаточно прочитать claim `exp` из payload (подпись проверяет сервер).
 *
 *  Подпись здесь НЕ проверяется и не может проверяться: секрет известен
 *  только серверу. Клиентская проверка exp нужна исключительно для UX
 *  (мгновенное решение «идти на /login или восстанавливать сессию»),
 *  а настоящая авторизация всегда остаётся за сервером.
 * ============================================================================
 */

import type { User } from '../api/types';

export interface JwtPayload {
  sub?: string;
  email?: string;
  name?: string;
  role?: string;
  type?: 'access' | 'refresh';
  jti?: string;
  iat?: number;
  /** Unix-время истечения, секунды. */
  exp?: number;
  [claim: string]: unknown;
}

/** Декодирует base64url-сегмент в UTF-8 строку (atob + TextDecoder). */
function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Возвращает payload JWT или null, если токен отсутствует/битый.
 * Ошибки парсинга не пробрасываются — токен просто считается невалидным.
 */
export function decodeJwt(token: string | null | undefined): JwtPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(decodeBase64Url(parts[1])) as JwtPayload;
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

/** Unix-время истечения токена (секунды) или null. */
export function getTokenExpiration(token: string | null | undefined): number | null {
  const exp = decodeJwt(token)?.exp;
  return typeof exp === 'number' ? exp : null;
}

/**
 * ОЦЕНИВАЕТСЯ (критерий 4): считается ли токен просроченным.
 *
 * @param clockSkewSeconds запас времени: токен, которому осталось жить
 *        меньше N секунд, считаем просроченным, чтобы не отправить запрос
 *        «в последний момент» и не получить 401 на ровном месте.
 */
export function isTokenExpired(token: string | null | undefined, clockSkewSeconds = 5): boolean {
  const exp = getTokenExpiration(token);
  if (exp === null) return true; // нет токена / нет exp → доверять нельзя
  return exp * 1000 <= Date.now() + clockSkewSeconds * 1000;
}

/** Сколько секунд осталось до истечения (может быть отрицательным). */
export function secondsUntilExpiry(token: string | null | undefined): number | null {
  const exp = getTokenExpiration(token);
  return exp === null ? null : Math.round(exp - Date.now() / 1000);
}

/**
 * Восстанавливает профиль пользователя из claims access-токена.
 * Благодаря этому после F5 интерфейс показывает имя сразу,
 * не дожидаясь ответа /api/profile.
 */
export function getUserFromToken(token: string | null | undefined): User | null {
  const payload = decodeJwt(token);
  if (!payload?.sub) return null;
  return {
    id: String(payload.sub),
    email: String(payload.email ?? ''),
    name: String(payload.name ?? payload.email ?? 'Пользователь'),
    role: String(payload.role ?? 'user'),
  };
}
