import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';

import ForgotPassword from './ForgotPassword.jsx';
import PasswordField from './PasswordField.jsx';
import AuthLayout from './AuthLayout.jsx';

export default function Login() {
  const location = useLocation();
  return new URLSearchParams(location.search).has('forgot')
    ? <ForgotPassword initialEmail={location.state?.email || ''} />
    : <LoginForm />;
}

function LoginForm() {
  const { transferGuestCart } = useCart();
  const navigate = useNavigate();
  const { login } = useAuth();
  const location = useLocation();
  const fromCart = location.state?.fromCart === true;
  const justRegistered = location.state?.registered;
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, email: form.email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Login failed. Please try again.');
      } else {
        if (fromCart) {
          try {
            transferGuestCart(data.user.id);
          } catch {
            setError('Could not combine the carts. Check browser storage and try again.');
            return;
          }
        }
        login(data);
        const fromOrders = location.state?.fromOrders === true;
        const payment = location.state?.payment;
        if (payment) return navigate('/payment/callback?reference=' + encodeURIComponent(payment), { replace: true });
        const home = data.user.role==='admin' ? '/admin' : data.user.role==='seller' ? '/seller' : '/';
        navigate(fromCart ? '/checkout' : fromOrders ? '/orders' : home, { replace: fromCart || fromOrders });
      }
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Welcome back"
    subtitle={fromCart ? 'Log in to review your cart and continue to checkout.' : 'Log in to continue shopping.'}>
    {location.state?.resetDone && <div role="status" className="alert alert-success">
      Password updated. Log in with your new password.
    </div>}
    {justRegistered && <div role="status" className="alert alert-success">
      Registration received. You can log in once the store owner approves your account.
    </div>}
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    <form onSubmit={handleSubmit} aria-busy={loading}>
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="email" required
        placeholder="you@example.com" value={form.email} onChange={handleChange} />
      <PasswordField placeholder="Enter your password" value={form.password} onChange={handleChange} />
      <Link className="forgot-link" to="/login?forgot=1"
        state={{ email: form.email, fromCart, fromOrders: location.state?.fromOrders === true }}>Forgot password?</Link>
      <button type="submit" className="btn jp-btn" disabled={loading}>
        {loading ? 'Logging in…' : 'Log in'}
      </button>
    </form>
    <p className="auth-switch">New to JojoPay? <Link to="/register" state={{ fromCart }}>Create an account</Link></p>
  </AuthLayout>;
}
