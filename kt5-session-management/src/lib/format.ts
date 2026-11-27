/** Форматирование времени и токенов для интерфейса. */

/** Секунды → «MM:SS» (для отрицательных значений — «истёк»). */
export function formatCountdown(totalSeconds: number | null): string {
  if (totalSeconds === null) return '—';
  if (totalSeconds <= 0) return 'истёк';
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Unix-секунды → локальное время «ЧЧ:ММ:СС». */
export function formatUnixTime(unixSeconds: number | null): string {
  if (unixSeconds === null) return '—';
  return new Date(unixSeconds * 1000).toLocaleTimeString('ru-RU');
}

/** Сокращает длинный JWT, оставляя узнаваемые начало и конец. */
export function maskToken(token: string | null | undefined): string {
  if (!token) return '—';
  if (token.length <= 34) return token;
  return `${token.slice(0, 18)}…${token.slice(-10)}`;
}
