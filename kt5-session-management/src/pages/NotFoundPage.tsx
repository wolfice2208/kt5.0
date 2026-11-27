import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="not-found">
      <span className="pill">404</span>
      <h1>Страница не найдена</h1>
      <p>Возможно, маршрут изменился или в адресе опечатка.</p>
      <Link className="button button--primary" to="/">
        На главную
      </Link>
    </div>
  );
}
