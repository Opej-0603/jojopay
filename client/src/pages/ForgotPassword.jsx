import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import VerifyResetCode from './VerifyResetCode.jsx';
import AuthLayout from './AuthLayout.jsx';
import SetPassword from './SetPassword.jsx';
import { API } from '../api.js';
import './ForgotPassword.css';

export default function ForgotPassword({ initialEmail }) {
  const { state } = useLocation();
  const destination = { fromCart: !!state?.fromCart, fromOrders: !!state?.fromOrders };
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch(API + '/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.message || 'Please try again.');
      } else {
        setSent(true);
        setEmail(email.trim());
      }
    } catch {
      setError('Could not reach JojoPay. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (resetToken) {
    return <SetPassword email={email} resetToken={resetToken} destination={destination}
      restart={message => { setResetToken(''); setSent(false); setError(message); }} />;
  }
  if (sent) {
    return <VerifyResetCode email={email} onVerified={setResetToken} onChangeEmail={() => setSent(false)} />;
  }

  return <AuthLayout title="Forgot your password?"
    subtitle="Enter your registered email to receive a reset code.">
    <form className="reset-form" aria-busy={busy} onSubmit={submit}>
      <label htmlFor="reset-email">Email address</label>
      <input id="reset-email" name="email" type="email" autoComplete="email"
        placeholder="you@example.com" value={email} maxLength={160} required readOnly={busy}
        onChange={event => setEmail(event.target.value)} />
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <button type="submit" disabled={busy} className="btn jp-btn">
        {busy ? 'Please wait…' : 'Send reset code'}
      </button>
    </form>
    <p className="auth-switch">Remember your password? <Link to="/login" state={destination}>Back to login</Link></p>
  </AuthLayout>;
}
