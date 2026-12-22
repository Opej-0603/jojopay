import { useState } from 'react';

export default function PasswordField({ name = 'password', label = 'Password', placeholder,
  value, onChange, creating = false }) {
  const [shown, setShown] = useState(false);
  return <>
    <label htmlFor={name}>{label}</label>
    <div className="auth-password">
      <input id={name} name={name} type={shown ? 'text' : 'password'}
        autoComplete={creating ? 'new-password' : 'current-password'}
        minLength={creating ? 8 : undefined} placeholder={placeholder}
        value={value} onChange={onChange} required />
      <button type="button" aria-controls={name}
        aria-label={(shown ? 'Hide ' : 'Show ') + (name === 'confirm' ? 'password confirmation' : 'password')}
        onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
    </div>
  </>;
}
