import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import VerifyResetCode from './VerifyResetCode.jsx';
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
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(reset) {
    if (busy) return;
    if (reset && password !== confirm) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      const response = await fetch(API + '/api/auth/' + (reset ? 'reset-password' : 'forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), ...(reset ? { resetToken, password } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.restart) {
          setSent(false);
          setResetToken('');
          setPassword('');
          setConfirm('');
        }
        setError(result.message || 'Please try again.');
      } else if (reset) {
        navigate('/login', { replace: true, state: { ...destination, resetDone: true } });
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

  if (sent && !resetToken) {
    return <VerifyResetCode email={email} onVerified={setResetToken} onChangeEmail={() => setSent(false)} />;
  }

  return <AuthLayout title={sent ? 'Set a new password' : 'Forgot your password?'}
    subtitle={sent ? 'Create a strong password to secure your account.' : 'Enter your registered email to receive a reset code.'}>
    <form className="reset-form" aria-busy={busy} onSubmit={event => {
      event.preventDefault();
      submit(sent);
    }}>
      <label htmlFor="reset-email">Email address</label>
      <input id="reset-email" name="email" type="email" autoComplete="email"
        placeholder="you@example.com" value={email} maxLength={160} required readOnly={sent || busy}
        onChange={event => setEmail(event.target.value)} />
      {sent && <>
        <PasswordField creating label="New password" value={password} placeholder="At least eight characters"
          onChange={event => setPassword(event.target.value)} />
        <PasswordField creating name="confirm" label="Confirm password" value={confirm}
          placeholder="Re-enter your new password" onChange={event => setConfirm(event.target.value)} />
      </>}
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <button type="submit" disabled={busy} className="btn jp-btn">
        {busy ? 'Please wait…' : sent ? 'Reset password' : 'Send reset code'}
      </button>
    </form>
    <p className="auth-switch">Remember your password? <Link to="/login" state={destination}>Back to login</Link></p>
  </AuthLayout>;
}
