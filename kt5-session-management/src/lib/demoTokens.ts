/**
 * Демонстрационные утилиты для проверки refresh-механизма без ожидания TTL.
 *
 * ВАЖНО: здесь не подделывается подпись JWT (секрет есть только у сервера).
 * Мы собираем структурно корректный, но заведомо просроченный и неподписанный
 * токен. Сервер ответит на него 401 — именно этот сценарий и должен обработать
 * response-interceptor: обновить пару через refresh и повторить запрос.
 */

/** base64url-кодирование JSON (UTF-8) без внешних зависимостей. */
function encodeBase64Url(value: unknown): string {
  const json = JSON.stringify(value);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Возвращает копию переданного access-токена с `exp` в прошлом.
 * Остальные claims сохраняются, чтобы интерфейс продолжал показывать пользователя.
 */
export function makeExpiredAccessToken(sourceToken: string): string {
  const parts = sourceToken.split('.');
  const payload = parts.length === 3 ? safeDecode(parts[1]) : {};

  const expiredPayload = {
    ...payload,
    type: 'access',
    iat: Math.floor(Date.now() / 1000) - 3600,
    exp: Math.floor(Date.now() / 1000) - 60,
  };

  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' });
  return `${header}.${encodeBase64Url(expiredPayload)}.demo-invalid-signature`;
}

function safeDecode(segment: string): Record<string, unknown> {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return {};
  }
}
