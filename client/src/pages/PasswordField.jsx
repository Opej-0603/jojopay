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
        onClick={() => setShown(current => !current)}>
        <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          {shown ? <>
            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
            <circle cx="12" cy="12" r="3.4" />
          </> : <path d="M2 9Q12 21 22 9M5 12l-2 3m6-1-1 4m7-4 1 4m3-6 2 3" />}
        </svg>
      </button>
    </div>
  </>;
}
