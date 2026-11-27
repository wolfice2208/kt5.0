/**
 * Базовая конфигурация HTTP-слоя.
 *
 * VITE_API_URL задаётся в .env. Если он пуст, запросы идут на относительные
 * пути (/auth/..., /api/...), а в dev-режиме их проксирует Vite (vite.config.ts).
 */
const rawBaseUrl = import.meta.env.VITE_API_URL ?? '';

export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

/** Префиксы эндпоинтов аутентификации: к ним access-токен не прикрепляется. */
export const AUTH_ENDPOINTS = ['/auth/login', '/auth/refresh', '/auth/logout'] as const;
