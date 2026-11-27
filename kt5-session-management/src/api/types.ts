/**
 * Типы данных, общие для клиента и слоя API.
 * Формат полностью совпадает с ответами mock-сервера (server/app.mjs).
 */

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

/** Пара токенов — единица хранения в localStorage и в Zustand-хранилище. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

/** Ответ POST /auth/login. */
export interface LoginResponse extends AuthTokens {
  user: User;
}

/** Ответ POST /auth/refresh (refresh-токен может ротироваться). */
export interface RefreshResponse extends AuthTokens {
  user?: User;
}

/** Ответ GET /api/profile — защищённый эндпоинт. */
export interface ProfileResponse {
  user: User;
  /** ISO-время истечения access-токена, посчитанное на сервере. */
  tokenExpiresAt: string;
  serverTime: string;
}

export interface Order {
  id: string;
  title: string;
  amount: number;
  status: string;
}

export interface OrdersResponse {
  items: Order[];
}
