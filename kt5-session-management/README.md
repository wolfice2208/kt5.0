# КТ5. Управление сессией пользователя

Учебный проект по дисциплине **3291.РВП.F «Разработка веб-приложений (React)»**,
раздел 5 «Формы, авторизация и работа с токенами», тема 5.3.

Реализован полный жизненный цикл сессии:

1. вход по e-mail и паролю с сохранением **access-** и **refresh-токена** в `localStorage`;
2. **axios request-interceptor** автоматически прикрепляет `Authorization: Bearer <access>`;
3. **axios response-interceptor** перехватывает `401`, обновляет пару через `POST /auth/refresh`
   и повторяет исходный запрос;
4. если обновление невозможно — токены очищаются, пользователь попадает на `/login`;
5. после **F5** сессия восстанавливается из `localStorage` (при необходимости — через refresh);
6. **выход** удаляет оба токена и сбрасывает Zustand-хранилище, защищённые маршруты закрываются.

Стек: **React 19 + TypeScript + Vite + Zustand + Axios + React Router**.
Backend для демонстрации — учебный mock-сервер на Node.js (`server/app.mjs`) с настоящими
JWT (HS256), ротацией refresh-токенов и чёрным списком отозванных `jti`.

---

## Быстрый старт

Требования: **Node.js 20.19+** (проект проверен на Node 24), npm.

```bash
npm install
npm run dev
```

Приложение: **http://localhost:5173** · mock-API: `http://127.0.0.1:4000`

Демо-доступ (подставлен в форму):

```
student@example.com / password123
```

Другие команды:

| Команда | Назначение |
| --- | --- |
| `npm run dev` | запускает mock-API и Vite одновременно |
| `npm run server` | только mock-API (порт 4000) |
| `npm run client` | только Vite (порт 5173) |
| `npm run build` | проверка типов + production-сборка в `dist/` |
| `npm run typecheck` | `tsc` без сборки |
| `npm test` | 22 автотеста (Vitest + jsdom + Testing Library) |

Переменные окружения — см. `.env.example` (`VITE_API_URL`, `PORT`, TTL токенов, `JWT_SECRET`).

---

## Структура проекта

```
kt5-session-management/
├── server/
│   ├── app.mjs                  # mock-API: JWT, /auth/*, /api/*, CORS
│   ├── app.d.mts                # типы для тестов
│   └── mock-server.mjs          # запуск сервера на порту 4000
├── scripts/
│   └── dev.mjs                  # одновременный запуск API + Vite
├── src/
│   ├── api/
│   │   ├── http.ts              # ★ axios-инстанс, оба интерсептора, single-flight refresh
│   │   ├── auth.api.ts          # login / logout / profile / orders
│   │   ├── authEvents.ts        # событие «сессия истекла»
│   │   ├── config.ts            # базовый URL и список /auth-эндпоинтов
│   │   └── types.ts             # типы запросов и ответов
│   ├── store/
│   │   └── authStore.ts         # ★ Zustand: login / logout / initialize
│   ├── lib/
│   │   ├── tokenStorage.ts      # ★ чтение/запись/очистка пары токенов
│   │   ├── jwt.ts               # ★ разбор exp и claims без сети
│   │   ├── demoTokens.ts        # просроченный токен для демонстрации 401
│   │   ├── format.ts            # форматирование счётчиков и токенов
│   │   └── errors.ts            # человекочитаемые ошибки
│   ├── components/              # Layout, ProtectedRoute, PublicOnlyRoute, SplashScreen
│   ├── pages/                   # LoginPage, DashboardPage, OrdersPage, NotFoundPage
│   ├── hooks/useNow.ts          # тик для счётчиков жизни токенов
│   ├── App.tsx                  # ★ восстановление сессии + редирект при истёкшей сессии
│   ├── main.tsx
│   └── styles.css
└── tests/
    ├── session.test.ts          # 17 тестов: критерии 1–4 на уровне store/http
    └── app.integration.test.tsx # 5 тестов: те же сценарии через интерфейс
```

★ — файлы, которые оцениваются по критериям (в коде помечены комментариями
`ОЦЕНИВАЕТСЯ (критерий N)`).

---

## Соответствие критериям

| Критерий | Баллы | Реализация | Проверка |
| --- | --- | --- | --- |
| Форма входа работает, токен сохраняется и корректно прикрепляется через axios interceptor | 3 | `src/pages/LoginPage.tsx`, `authStore.login()`, `http.ts` → request-interceptor | тесты «сохраняет access и refresh…», «request-interceptor прикрепляет…», UI-тест «форма входа сохраняет токены…» |
| Выход полностью очищает токены и сбрасывает доступ к защищённым маршрутам | 2 | `authStore.logout()`, `tokenStorage.clearTokens()`, `ProtectedRoute` | тесты «удаляет оба токена…», «после выхода защищённый запрос… 401», UI-тест «кнопка Выйти…» |
| Реализован механизм обновления access-токена через refresh-токен | 3 | `http.ts` → response-interceptor, `refreshAccessToken()`, single-flight, `POST /auth/refresh` на сервере | тесты «401 → POST /auth/refresh → повтор», «single-flight…», «ротация…», «если refresh не удался…» |
| Сессия корректно восстанавливается после перезагрузки | 2 | `authStore.initialize()`, `lib/jwt.ts`, `App.tsx` | тесты «с живым access-токеном…», «с просроченным access… через refresh», UI-тест «после F5…» |

---

## Как это работает

### 1. Вход и сохранение токенов

`LoginPage` вызывает `login()` из Zustand-хранилища. Тот отправляет `POST /auth/login`,
получает `{ accessToken, refreshToken, user }`, кладёт **оба** токена в `localStorage`
(ключи `kt5.access_token`, `kt5.refresh_token`) и переводит `status` в `authenticated`.

### 2. Request-interceptor

```ts
http.interceptors.request.use((config) => {
  if (isAuthEndpoint(config.url)) return config;      // /auth/* — без токена
  const accessToken = accessTokenProvider();           // актуальный токен из store
  if (accessToken) config.headers.set('Authorization', `Bearer ${accessToken}`);
  return config;
});
```

Токен читается в момент отправки, поэтому после refresh или повторного входа
заголовок всегда свежий.

### 3. Response-interceptor и single-flight

```ts
http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetriableRequestConfig | undefined;
    if (error.response?.status !== 401 || !original || original._retry || isAuthEndpoint(original.url)) {
      return Promise.reject(error);
    }
    original._retry = true;                      // защита от бесконечного цикла
    try {
      const tokens = await refreshAccessToken(); // общий Promise для всех 401
      original.headers.set('Authorization', `Bearer ${tokens.accessToken}`);
      return await http.request(original);       // повтор исходного запроса
    } catch (refreshError) {
      clearTokens();
      emitSessionExpired(getRefreshFailureReason(refreshError));
      return Promise.reject(refreshError);
    }
  },
);
```

`refreshAccessToken()` держит один общий `Promise`: если пять запросов одновременно
получили `401`, сервер получит **один** `POST /auth/refresh` (проверено тестом).
Сам refresh выполняется «голым» axios-инстансом без интерсепторов — рекурсия невозможна.

### 4. Восстановление после F5

`App` при монтировании вызывает `initialize()`. Сценарии:

| Состояние `localStorage` | Результат |
| --- | --- |
| токенов нет | `/login` |
| access жив | `authenticated` сразу, профиль догружается в фоне |
| access истёк, refresh жив | `POST /auth/refresh` → `authenticated` |
| access истёк, refresh мёртв/отсутствует | токены очищаются → `/login` |

`initialize()` идемпотентен: повторные вызовы (в т. ч. двойной эффект StrictMode)
не запускают второй refresh.

### 5. Выход

```ts
async logout() {
  const { refreshToken } = get();
  clearTokens();                                   // оба ключа
  set({ user: null, accessToken: null, refreshToken: null, status: 'unauthenticated' });
  if (refreshToken) {
    try { await logoutRequest(refreshToken); } catch { /* сервер недоступен — не важно */ }
  }
}
```

Сначала синхронно очищается локальное состояние (доступ к маршрутам пропадает сразу),
затем best-effort отзывается refresh-токен на сервере.

---

## Ручная проверка (сценарий для защиты)

1. `npm run dev` → открыть http://localhost:5173 — гость перенаправлен на `/login`.
2. Войти демо-доступом → открывается защищённая зона, в DevTools → Application →
   Local Storage видны оба ключа.
3. Нажать **F5** → пользователь остаётся авторизованным (сессия восстановлена).
4. Открыть вкладку **Заказы** → данные загружаются (`GET /api/orders` c Bearer-токеном).
5. На главной нажать **«Смоделировать 401 → refresh»** → access-токен подменяется
   просроченным, сервер отвечает `401`, интерсептор обновляет пару и повторяет запрос;
   в журнале появляется успешный результат, из аккаунта не выкидывает.
6. **«Запустить 3 запроса»** → три параллельных `401` дают ровно один `/auth/refresh`.
7. **«Выйти»** → оба ключа исчезают из Local Storage, `/` снова перенаправляет на `/login`,
   кнопка «Назад» не возвращает доступ.
8. Проверка «мёртвого» refresh: удалить refresh-ключ в DevTools и нажать F5 →
   приложение очистит сессию и покажет форму входа.

---

## Тесты

```bash
npm test
```

```
✓ tests/session.test.ts (17 tests)
✓ tests/app.integration.test.tsx (5 tests)
Test Files  2 passed (2)
     Tests  22 passed (22)
```

Тесты поднимают настоящий HTTP-сервер (`server/app.mjs`) и работают с настоящими
подписанными JWT: интерсепторы проходят полный сетевой цикл, включая preflight/CORS.
UI-тесты рендерят настоящее приложение в jsdom и кликают по реальным кнопкам.

---

## Замечания по безопасности

`localStorage` выбран потому, что этого требует задание (и так проще показать механику).
В production предпочтительнее **httpOnly + Secure + SameSite cookie** для refresh-токена:
токен из `localStorage` доступен любому XSS-скрипту. Дополнительно в реальном проекте нужны:
короткий TTL access-токена, ротация refresh с обнаружением повторного использования,
привязка refresh к устройству и отзыв всех сессий при смене пароля.
