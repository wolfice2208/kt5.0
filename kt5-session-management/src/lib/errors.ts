import axios from 'axios';

/**
 * Превращает любую ошибку (axios, сеть, Error) в понятный пользователю текст.
 * Используется формой входа и панелью действий.
 */
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined;
    if (data?.message) return data.message;

    if (error.code === 'ECONNABORTED') {
      return 'Сервер не ответил вовремя. Попробуйте ещё раз.';
    }
    if (!error.response) {
      return 'Не удалось связаться с сервером. Проверьте, запущен ли mock-сервер (npm run dev).';
    }
    if (error.response.status === 401) {
      return 'Неверный e-mail или пароль.';
    }
    if (error.response.status === 429) {
      return 'Слишком много попыток входа. Попробуйте позже.';
    }
    return `Ошибка запроса (HTTP ${error.response.status}).`;
  }

  if (error instanceof Error && error.message) return error.message;
  return 'Неизвестная ошибка.';
}
