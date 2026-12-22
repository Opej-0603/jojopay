import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';
import { API } from '../api.js';
import './ForgotPassword.css';

export default function ForgotPassword({ initialEmail }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const destination = { fromCart: !!state?.fromCart, fromOrders: !!state?.fromOrders };
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(reset) {
    if (busy || (!reset && wait)) return;
    if (reset && password !== confirm) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      const response = await fetch(API + '/api/auth/' + (reset ? 'reset-password' : 'forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), ...(reset ? { code, password } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.message || 'Please try again.');
      } else if (reset) {
        navigate('/login', { replace: true, state: { ...destination, resetDone: true } });
      } else {
        setSent(true);
        setCode('');
        setWait(60);
      }
    } catch {
      setError('Could not reach JojoPay. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <AuthLayout title={sent ? 'Check your email' : 'Forgot your password?'}
    subtitle={sent ? 'If this email is registered, use the latest six-digit code within 10 minutes.'
      : 'Enter your registered email to receive a reset code.'}>
    <form className="reset-form" aria-busy={busy} onSubmit={event => {
      event.preventDefault();
      submit(sent);
    }}>
      <label htmlFor="reset-email">Email address</label>
      <input id="reset-email" name="email" type="email" autoComplete="email"
        placeholder="you@example.com" value={email} maxLength={160} required readOnly={sent || busy}
        onChange={event => setEmail(event.target.value)} />
      {sent && <>
        <label htmlFor="reset-code">Verification code</label>
        <input id="reset-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
          required value={code} placeholder="Six-digit code"
          onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
        <PasswordField creating label="New password" value={password} placeholder="At least eight characters"
          onChange={event => setPassword(event.target.value)} />
        <PasswordField creating name="confirm" label="Confirm password" value={confirm}
          placeholder="Re-enter your new password" onChange={event => setConfirm(event.target.value)} />
      </>}
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <button type="submit" disabled={busy} className="btn jp-btn">
        {busy ? 'Please wait…' : sent ? 'Reset password' : 'Send reset code'}
      </button>
      {sent && <div className="reset-actions">
        <button disabled={busy || wait > 0} type="button" onClick={() => submit(false)}>
          {wait ? 'Resend in ' + wait + 's' : 'Resend code'}
        </button>
        <button type="button" disabled={busy} onClick={() => {
          setSent(false); setWait(0); setPassword(''); setConfirm(''); setCode(''); setError('');
        }}>Change email</button>
      </div>}
    </form>
    <p className="auth-switch">Remember your password? <Link to="/login" state={destination}>Back to login</Link></p>
  </AuthLayout>;
}
