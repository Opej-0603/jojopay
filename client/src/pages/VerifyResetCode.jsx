import { useEffect, useRef, useState } from 'react';
import AuthLayout from './AuthLayout.jsx';
import { API } from '../api.js';

export default function VerifyResetCode({ email, onVerified, onChangeEmail }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [sentAt, setSentAt] = useState(Date.now);
  const [now, setNow] = useState(Date.now);
  const input = useRef(null);
  const wait = Math.max(0, 60 - Math.floor((now - sentAt) / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function send(resend) {
    if (busy || (resend ? wait > 0 : code.length !== 6)) return;
    setBusy(resend ? 'resend' : 'verify');
    setError('');
    setNotice('');
    try {
      const path = resend ? 'forgot-password' : 'verify-reset-code';
      const response = await fetch(API + '/api/auth/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resend ? { email } : { email, code }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.message || 'Please try again.');
        if (!resend) input.current?.select();
      } else if (resend) {
        const time = Date.now();
        setSentAt(time);
        setNow(time);
        setCode('');
        setNotice('Check your inbox and spam folder for the latest code.');
        input.current?.focus();
      } else if (data.resetToken) {
        onVerified(data.resetToken);
      } else {
        setError('Could not verify the code. Please try again.');
      }
    } catch {
      setError('Could not reach JojoPay. Please try again.');
    } finally {
      setBusy('');
    }
  }

  return <AuthLayout title="Check your email"
    subtitle={<>If <strong className="reset-address">{email}</strong> is registered, enter the six-digit reset code sent to it.</>}>
    <form className="verify-reset" aria-busy={!!busy} onSubmit={event => {
      event.preventDefault();
      send(false);
    }}>
      <label htmlFor="reset-code">Verification code</label>
      <div className="reset-digits">
        <input ref={input} id="reset-code" inputMode="numeric" autoComplete="one-time-code"
          aria-describedby="reset-help" pattern="[0-9]{6}" required readOnly={!!busy}
          value={code} onChange={event => {
            setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
            setError('');
          }} />
        {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true"
          className={i === code.length ? 'active' : ''}>{code[i] ?? '•'}</span>)}
      </div>
      <small id="reset-help">Use the latest code within 10 minutes.</small>
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      {notice && <div className="alert alert-success mt-3 mb-0" role="status">{notice}</div>}
      <button className="btn jp-btn" disabled={!!busy || code.length !== 6}>
        {busy === 'verify' ? 'Verifying…' : 'Verify code'}
      </button>
      <p className="auth-switch">No code yet? <button type="button" disabled={!!busy || wait > 0}
        onClick={() => send(true)}>{busy === 'resend' ? 'Sending…' : wait ? 'Resend in ' + wait + 's' : 'Resend code'}</button></p>
      <p className="auth-switch"><button type="button" disabled={!!busy} onClick={onChangeEmail}>Change email</button></p>
    </form>
  </AuthLayout>;
}
