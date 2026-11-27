/**
 * Защищённая страница со списком заказов.
 * Служит доказательством критерия 1: запрос уходит с Bearer-токеном,
 * а при истёкшем токене — автоматически повторяется после refresh.
 */

import { useCallback, useEffect, useState } from 'react';
import { fetchOrdersRequest } from '../api/auth.api';
import type { Order } from '../api/types';
import { getErrorMessage } from '../lib/errors';

export function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchOrdersRequest();
      setOrders(data.items);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <span className="pill pill--soft">Защищённый ресурс</span>
          <h1>Заказы</h1>
          <p className="page__lead">
            Данные получены запросом <code>GET /api/orders</code>. Без валидного access-токена
            сервер отвечает <code>401</code>.
          </p>
        </div>
        <button className="button button--secondary" type="button" onClick={loadOrders} disabled={isLoading}>
          {isLoading ? 'Загружаем…' : 'Обновить'}
        </button>
      </header>

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      {isLoading && orders.length === 0 ? (
        <div className="card card--center">
          <span className="spinner" aria-hidden="true" />
          <p className="empty">Загружаем заказы…</p>
        </div>
      ) : (
        <div className="card card--flush">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Номер</th>
                <th scope="col">Наименование</th>
                <th scope="col">Сумма</th>
                <th scope="col">Статус</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="mono">{order.id}</td>
                  <td>{order.title}</td>
                  <td>{order.amount.toLocaleString('ru-RU')} ₽</td>
                  <td>
                    <span className="tag">{order.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
