import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';

function ResetConfirmation({ destination }) {
  const link = useRef(null);
  useEffect(() => { link.current?.focus(); }, []);
  return <AuthLayout title="Password reset successful" subtitle="You can now log in using your new password.">
    <div className="reset-success">
      <span aria-hidden="true">✓</span>
      <Link ref={link} className="btn jp-btn" to="/login" replace state={destination}>Back to login</Link>
      <p role="status">Your password has been updated.</p>
    </div>
  </AuthLayout>;
}

export default function SetPassword({ email, resetToken, destination, restart }) {
  const { user, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirm) return setError('Passwords do not match.');
    if (new TextEncoder().encode(password).length > 72) {
      return setError('Use a shorter password. The limit is 72 bytes.');
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(API + '/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, resetToken, password }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.restart) return restart(result.message);
        return setError(result.message || 'Could not reset your password. Please try again.');
      }
      setPassword('');
      setConfirm('');
      if (user?.email?.toLowerCase() === email.toLowerCase()) logout();
      setDone(true);
    } catch {
      setError('Could not confirm the update. Check your connection and try signing in.');
    } finally {
      setBusy(false);
    }
  }

  if (done) return <ResetConfirmation destination={destination} />;
  return <AuthLayout title="Set a new password" subtitle="Create a strong password to secure your account.">
    <form onSubmit={submit} aria-busy={busy}>
      <input type="hidden" autoComplete="username" value={email} readOnly />
      <PasswordField creating label="New password" value={password} placeholder="At least eight characters"
        onChange={e => { setPassword(e.target.value); setError(''); }} />
      <PasswordField creating name="confirm" label="Confirm password" value={confirm}
        placeholder="Re-enter new password" onChange={e => { setConfirm(e.target.value); setError(''); }} />
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <button className="btn jp-btn" disabled={busy}>{busy ? 'Updating…' : 'Reset password'}</button>
    </form>
    <p className="auth-switch">Use a password you haven’t used before.</p>
  </AuthLayout>;
}
