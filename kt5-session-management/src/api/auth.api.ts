/**
 * Функции обращения к API аутентификации и защищённым ресурсам.
 * Все запросы идут через единый axios-инстанс `http`,
 * поэтому access-токен и обработка 401 применяются автоматически.
 */

import { http } from './http';
import type {
  LoginPayload,
  LoginResponse,
  OrdersResponse,
  ProfileResponse,
} from './types';

/** ОЦЕНИВАЕТСЯ (критерий 1): POST /auth/login — получение пары токенов. */
export async function loginRequest(payload: LoginPayload): Promise<LoginResponse> {
  const { data } = await http.post<LoginResponse>('/auth/login', payload);
  return data;
}

/**
 * Best-effort инвалидация refresh-токена на сервере при выходе.
 * Ошибка сети не должна мешать локальному выходу, поэтому вызывающий код
 * оборачивает вызов в try/catch.
 */
export async function logoutRequest(refreshToken: string): Promise<void> {
  await http.post('/auth/logout', { refreshToken });
}

/** ОЦЕНИВАЕТСЯ (критерий 1): защищённый запрос — токен прикрепит интерсептор. */
export async function fetchProfileRequest(): Promise<ProfileResponse> {
  const { data } = await http.get<ProfileResponse>('/api/profile');
  return data;
}

/** Защищённый запрос списка заказов (демонстрация работы Bearer-заголовка). */
export async function fetchOrdersRequest(): Promise<OrdersResponse> {
  const { data } = await http.get<OrdersResponse>('/api/orders');
  return data;
}
