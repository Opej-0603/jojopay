import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AccountLayout from './AccountLayout.jsx';
import PasswordField from './PasswordField.jsx';
import { accountApi } from './accountApi.js';

function AddressBook({ data, onSave }) {
  const { user, updateUser } = useAuth();
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { entries } = data;
  async function save(next) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await accountApi('account/addresses', {
        method: 'PUT', body: JSON.stringify({ ...data, entries: next }),
      });
      onSave(updated);
      updateUser({ ...user, address: updated.original });
      setEditing(null);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function submit(e) {
    e.preventDefault();
    const next = [...entries];
    next[editing] = Object.fromEntries(new FormData(e.currentTarget));
    save(next);
  }
  return <>
    <h2>Saved addresses</h2>
    {error && <div role="alert" className="alert alert-danger">{error}</div>}
    {editing !== null ? <form onSubmit={submit}>
      <label>Label<input name="label" placeholder="Home or Work" maxLength={40} required defaultValue={entries[editing]?.label || ''} /></label>
      <label>Delivery address<textarea name="address" rows="3" maxLength={500} required defaultValue={entries[editing]?.address || ''} /></label>
      <div className="account-actions">
        <button disabled={busy} className="btn jp-btn">Save address</button>
        <button type="button" disabled={busy} className="btn btn-outline-success" onClick={() => setEditing(null)}>Cancel</button>
      </div>
    </form> : <>
      {!entries.length && <p>No saved addresses yet.</p>}
      {entries.map((entry, i) => <div className="account-entry" key={i}>
        <strong>{entry.label}{i === 0 && ' · Default'}</strong>
        <p>{entry.address}</p>
        <div className="account-actions">
          <button className="btn btn-outline-success" disabled={busy} onClick={() => setEditing(i)}>Edit</button>
          {i > 0 && <button className="btn btn-outline-success" disabled={busy}
            onClick={() => save([entry, ...entries.filter((_, index) => i !== index)])}>Make default</button>}
          <button className="btn btn-outline-danger" disabled={busy} onClick={() => {
            if (window.confirm('Remove ' + entry.label + '?' + (!i && entries.length > 1 ? ' The next address will become default.' : ''))) {
              save(entries.filter((_, index) => index !== i));
            }
          }}>Remove</button>
        </div>
      </div>)}
      <button className="btn jp-btn" disabled={busy} onClick={() => setEditing(entries.length)}>Add new address</button>
    </>}
  </>;
}

function Security({ onChanged }) {
  const { logout } = useAuth();

  const [form, setForm] = useState({ currentPassword:'', password:'', confirm:'' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function change(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const { currentPassword, password, confirm } = form;
    if (password !== confirm) return setError('Passwords do not match.');
    if (password === currentPassword) return setError('Choose a different new password.');
    setBusy(true);
    try {
      await accountApi('auth/change-password', { method:'POST', body: JSON.stringify({ currentPassword, password }) });
      onChanged();
      logout();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit}>
    <h2>Change password</h2>
    <PasswordField name="currentPassword" label="Current password" value={form.currentPassword} onChange={change} />
    <PasswordField creating label="New password" placeholder="At least eight characters" value={form.password} onChange={change} />
    <PasswordField creating name="confirm" label="Confirm new password" value={form.confirm} onChange={change} />
    <p>After this change, sign in again on each device.</p>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    <button disabled={busy} className="btn jp-btn">{busy ? 'Updating…' : 'Update password'}</button>
  </form>;
}

function Inbox({ rows }) {
  return <>
    <h2>Customer requests</h2>
    {!rows.length && <p>No requests yet.</p>}
    {rows.map(r => <div key={r.id} className="account-entry">
      <strong>Order #JP-{r.order_id} · {r.kind} · {r.status}</strong>
      <p>Request #{r.id} · {new Date(r.created_at).toLocaleDateString('en-GB')} · Order {r.order_status}</p>
      <p>{r.reason}</p><p>{r.comments}</p>
    </div>)}
  </>;
}

const pages = {
  addresses: ['Address book','Add or change your delivery addresses.', 'account/addresses'],
  security: ['Account security','Keep your JojoPay account protected.'],
  requests: ['Request inbox','Review customer cancellation and return requests.', 'admin/order-requests'],
};

function AccountContent({ page, onChanged }) {
  const [title, subtitle, path] = pages[page];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    accountApi(path, { signal:controller.signal })
      .then(setData).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [path, revision]);
  return <AccountLayout title={title} subtitle={subtitle}>
    <div className="order-panel account-form">
      {error ? <p role="alert">{error} <button className="btn btn-outline-success"
        onClick={() => { setError(''); setRevision(n => n + 1); }}>Try again</button></p> :
        page === 'security' ? <Security onChanged={onChanged} /> : !data ? <p role="status">Loading…</p> :
        page === 'addresses' ? <AddressBook data={data} onSave={setData} /> : <Inbox rows={data} />}
    </div>
  </AccountLayout>;
}

export default function AccountPages({ page }) {
  const { user } = useAuth();
  const [changed, setChanged] = useState(false);
  if (changed || !user) return <Navigate to="/login" replace state={{ resetDone: changed }} />;
  if (page === 'requests' && user.role !== 'admin') return <Navigate to="/orders" replace />;
  return <AccountContent key={page + user.id} page={page} onChanged={() => setChanged(true)} />;
}
