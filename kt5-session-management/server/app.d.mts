import type { Server } from 'node:http';

export interface AuthServerOptions {
  /** Время жизни access-токена, секунды. */
  accessTokenTtlSeconds?: number;
  /** Время жизни refresh-токена, секунды. */
  refreshTokenTtlSeconds?: number;
  /** Секрет подписи JWT. */
  jwtSecret?: string;
}

export interface DemoUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export const DEMO_USER: DemoUser;
export const DEMO_PASSWORD: string;

/** Создаёт HTTP-сервер с эндпоинтами /auth/* и /api/* (не начинает слушать порт). */
export function createAuthServer(options?: AuthServerOptions): Server;
