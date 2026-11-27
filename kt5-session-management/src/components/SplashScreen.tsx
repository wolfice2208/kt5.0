/** Экран ожидания, пока initialize() проверяет сохранённую сессию. */

export function SplashScreen() {
  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash__logo" aria-hidden="true">
        КТ5
      </div>
      <div className="spinner" aria-hidden="true" />
      <p className="splash__text">Восстанавливаем сессию…</p>
      <p className="splash__hint">Проверяем access-токен в localStorage</p>
    </div>
  );
}
