import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { API } from '../api.js';

const STATUS_STYLES = {
  pending: 'bg-warning text-dark',
  paid: 'bg-success',
  processing: 'bg-info text-dark',
  shipped: 'bg-primary',
  delivered: 'bg-success',
  cancelled: 'bg-secondary',
  returned: 'bg-secondary',
};

export default function Orders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    fetch(`${API}/api/orders`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (ok) setOrders(data);
        else setError(data.message);
      })
      .catch(() => setError('Could not reach the server.'))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return <Navigate to="/login" />;

  return (
    <main className="container py-4">
      <Link to="/" className="btn btn-outline-secondary btn-sm mb-3">← Continue shopping</Link>
      <h1 className="h3 mb-3">My orders</h1>
      {loading && <p>Loading...</p>}
      {error && <div className="alert alert-danger">{error}</div>}
      {!loading && !error && orders.length === 0 && (
        <p>
          You have no orders yet. <Link to="/">Start shopping</Link>
        </p>
      )}
      {orders.map((order) => (
        <div key={order.id} className="jp-card p-3 mb-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div>
              <strong>Order #{order.id}</strong>
              <div className="small">
                {new Date(order.created_at).toLocaleDateString()}
              </div>
            </div>
            <span className={`badge ${STATUS_STYLES[order.status] || 'bg-secondary'}`}>
              {order.status}
            </span>
          </div>
          <ul className="list-unstyled my-3">
            {order.items.map((item) => (
              <li key={item.productId} className="d-flex justify-content-between">
                <span>{item.name} × {item.quantity}</span>
                <span>₦{(Number(item.unitPrice) * item.quantity).toLocaleString()}</span>
              </li>
            ))}
          </ul>
          <div className="d-flex justify-content-between fw-bold border-top pt-2">
            <span>Total</span>
            <span>₦{Number(order.total).toLocaleString()}</span>
          </div>
        </div>
      ))}
    </main>
  );
}