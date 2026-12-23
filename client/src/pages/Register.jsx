import GoogleButton from './GoogleButton.jsx';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { API } from '../api.js';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';

export default function Register() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({
    fullName: '', email: '', phone: '', password: '', confirm: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading) return;
    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim().replace(/[\s()-]/g, '');
    if (!fullName) return setError('Enter your full name.');
    if (!/^\+?\d{7,15}$/.test(phone)) return setError('Enter a phone number with 7 to 15 digits.');
    if (form.password.length < 8) return setError('Use at least 8 characters for your password.');
    if (form.password !== form.confirm) return setError('Passwords do not match.');

    setLoading(true);
    setError('');
    try {
      const response = await fetch(API + '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, phone, password: form.password }),
      });
      if (response.status === 409) {
        setError('An account with this email already exists. Please log in.');
      } else if (response.status === 201) {
        navigate('/login', { replace: true, state: { ...state, registered: true } });
      } else {
        setError('Could not create your account. Check your details and try again.');
      }
    } catch {
      setError('Could not reach JojoPay. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Create an account" subtitle="Join JojoPay for a better shopping experience.">
    <GoogleButton mode="register" initialPhone={form.phone} />
    <form className="auth-register" onSubmit={handleSubmit} aria-busy={loading}>
      <label htmlFor="fullName">Full name</label>
      <input id="fullName" name="fullName" autoComplete="name" placeholder="Your full name"
        value={form.fullName} onChange={handleChange} required />
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com"
        value={form.email} onChange={handleChange} required />
      <label htmlFor="phone">Phone number</label>
      <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="0800 000 0000"
        value={form.phone} onChange={handleChange} aria-describedby="phone-help" required />
      <small id="phone-help">Used for order updates and contact between buyers and sellers.</small>
      <PasswordField creating placeholder="At least eight characters"
        value={form.password} onChange={handleChange} />
      <PasswordField creating name="confirm" label="Confirm password" placeholder="Re-enter your password"
        value={form.confirm} onChange={handleChange} />
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <button type="submit" className="btn jp-btn" disabled={loading}>
        {loading ? 'Creating account…' : 'Create account'}
      </button>
    </form>
    <p className="auth-switch">Already registered? <Link to="/login" state={state}>Log in</Link></p>
  </AuthLayout>;
}
