import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { API } from '../api.js';

import AuthLayout from './AuthLayout.jsx';

export default function Login() {
  const { transferGuestCart } = useCart();
  const navigate = useNavigate();
  const { login } = useAuth();
  const location = useLocation();
  const [shown, setShown] = useState(false);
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
        navigate(fromCart ? '/checkout' : '/', { replace: fromCart });
      }
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Welcome back"
    subtitle={fromCart ? 'Log in to review your cart and continue to checkout.' : 'Log in to continue shopping.'}>
    {justRegistered && <div role="status" className="alert alert-success">
      Account created. Log in to start shopping.
    </div>}
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    <form onSubmit={handleSubmit} aria-busy={loading}>
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="email" required
        placeholder="you@example.com" value={form.email} onChange={handleChange} />
      <label htmlFor="password">Password</label>
      <div className="auth-password">
        <input id="password" name="password" type={shown ? 'text' : 'password'}
          autoComplete="current-password" placeholder="Enter your password"
          value={form.password} onChange={handleChange} required />
        <button type="button" aria-controls="password" aria-label={shown ? 'Hide password' : 'Show password'}
          onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
      </div>
      <button type="submit" className="btn jp-btn" disabled={loading}>
        {loading ? 'Logging in…' : 'Log in'}
      </button>
    </form>
    <p className="auth-switch">New to JojoPay? <Link to="/register">Create an account</Link></p>
  </AuthLayout>;
}
