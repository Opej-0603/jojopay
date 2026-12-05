import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';

export default function PaymentCallback() {
  const [params] = useSearchParams();
  const reference = params.get('reference');
  const { clearCart } = useCart();
  const [result, setResult] = useState({ status: 'checking' });

  useEffect(() => {
    if (!reference) {
      setResult({ status: 'failed', message: 'No payment reference found.' });
      return;
    }

    fetch(`${API}/api/payments/verify/${encodeURIComponent(reference)}`, {      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (ok && data.status === 'paid') {
          clearCart();
          setResult({ status: 'paid', orderId: data.orderId });
        } else {
          setResult({ status: 'failed', message: data.message || 'Payment not confirmed.' });
        }
      })
      .catch(() => setResult({ status: 'failed', message: 'Could not reach the server.' }));
  }, [reference]);

  return (
    <main className="container py-4" style={{ maxWidth: 560 }}>
      <div className="jp-card p-4 text-center">
        {result.status === 'checking' && <p className="mb-0">Confirming your payment...</p>}
        {result.status === 'paid' && (
          <>
            <h1 className="h3">Payment successful</h1>
            <p>Your order <strong>#{result.orderId}</strong> is confirmed.</p>
            <Link to="/" className="btn jp-btn">Continue shopping</Link>
            <Link to="/orders" className="btn btn-outline-secondary ms-2">View my orders</Link>
          </>
        )}
        {result.status === 'failed' && (
          <>
            <h1 className="h3">Payment not confirmed</h1>
            <p>{result.message}</p>
            <Link to="/cart" className="btn jp-btn">Back to cart</Link>
          </>
        )}
      </div>
    </main>
  );
}