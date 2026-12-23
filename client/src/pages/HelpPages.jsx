import { useNotices, NoticeLabel } from './NoticeCenter.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AccountLayout from './AccountLayout.jsx';
import { accountApi } from './accountApi.js';
import './HelpPages.css';

const topics = [
  ['How do I track my order?', 'Open Orders, choose View details and then Track order. Refresh the timeline to see the latest delivery status.', '/orders'],
  ['What if my payment is pending?', 'Open the order and select Check payment status. Wait for confirmation before attempting another payment.', '/orders'],
  ['How do returns and refunds work?', 'Open a delivered order and choose Returns & cancellations. Submit the reason for review. A request does not automatically issue a refund.', '/orders'],
  ['How do I reset my password?', 'Request a code at your registered email address, verify it and choose a new password.', '/login?forgot=1'],
  ['Can I change my address?', 'Use the address book to change your default for future orders. Contact support about existing orders.', '/addresses'],
];

export function Tickets({ admin = false }) {
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const path = admin ? 'admin/support' : 'support';
  useEffect(() => {
    const controller = new AbortController();
    accountApi(path,{ signal:controller.signal }).then(setTickets)
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [version,path]);
  async function submit(event,id) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      await accountApi(admin ? path + '/' + id + '/reply' : path, {
        method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      form.reset();
      setVersion(v => v + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="jp-tickets">
    {!admin && <details>
      <summary>Contact support</summary>
      <form onSubmit={submit}>
        <label>Subject<input name="subject" required maxLength={120} /></label>
        <label>Message<textarea name="message" rows="4" placeholder="Include your order number if relevant" maxLength={2000} required /></label>
        <p>Never include passwords, verification codes or card details.</p>
        <button className="btn jp-btn" disabled={busy}>Send message</button>
      </form>
    </details>}
    {error && <p role="alert">{error} <button className="btn btn-outline-success" onClick={() => {setError('');setVersion(v => v+1);}}>Refresh</button></p>}
    {!tickets && !error && <p role="status">Loading messages…</p>}
    {admin && tickets?.length === 0 && <p>No support messages yet.</p>}
    {tickets?.map(t => <article key={t.id} className="account-entry">
      <strong>#{t.id} · {t.subject}</strong>
      <p>{t.full_name} {new Date(t.created_at).toLocaleDateString('en-GB')}</p>
      <p>{t.message}</p>
      {t.reply ? <p><b>Support reply</b><br />{t.reply}</p> : admin ?
        <form onSubmit={e => submit(e,t.id)}>
          <label>Reply<textarea name="reply" required maxLength={2000} /></label>
          <button disabled={busy} className="btn jp-btn">Send reply</button>
        </form> : <small>Awaiting reply</small>}
    </article>)}
  </div>;
}

function Help({ user }) {
  const [term,setTerm] = useState('');
  const matches = topics.filter(([q,a]) => (q+' '+a).toLowerCase().includes(term.trim().toLowerCase()));
  return <AccountLayout title="Help centre" subtitle="Get support with orders, payments or returns.">
    <div className="order-panel account-form jp-help">
      <h2>How can we help?</h2>
      <label>Search help topics<input type="search" value={term} onChange={e => setTerm(e.target.value)}
        placeholder="Search frequently asked questions" /></label>
      {matches.map(([question,answer,url]) => <details key={question}>
        <summary>{question}</summary><p>{answer} <Link to={url}>Open →</Link></p>
      </details>)}
      {!matches.length && <p>No matching topics. Try another search or contact support.</p>}
      {user ? <Tickets /> : <Link className="btn jp-btn" to="/login">Log in to contact support</Link>}
    </div>
  </AccountLayout>;
}

function Notifications() {
  const {refresh,unread,latest}=useNotices();
  const [rows,setRows] = useState(null);
  const [error,setError] = useState('');
  const [version,setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    accountApi('notifications',{signal:controller.signal}).then(setRows)
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  },[version,unread,latest]);
  async function mark(id) {
    try {
      await accountApi('notifications/read',{method:'PATCH',body:JSON.stringify({ id })});
      refresh();
      setRows(old => old.map(r => id==='all' || r.id===id ? {...r,read_at:true} : r));
    } catch (err) { setError(err.message); }
  }
  return <AccountLayout title={<NoticeLabel/>} subtitle="Order, delivery and account updates.">
    <div className="order-panel jp-notices">
      <div className="order-top"><h2>Recent updates</h2>
        {(unread>0 || rows?.some(r => !r.read_at)) && <button className="btn btn-outline-success" onClick={() => mark('all')}>Mark all read</button>}
      </div>
      {error && <p role="alert">{error} <button className="btn btn-outline-success" onClick={() => {setError('');setVersion(v=>v+1);}}>Refresh</button></p>}
      {!rows && !error && <p>Loading updates…</p>}
      {rows?.length===0 && <p>No new updates yet.</p>}
      {rows?.map(r => <article key={r.id} className={r.read_at ? '' : 'unread'}>
        <span aria-hidden="true">✓</span>
        <div><strong>{r.title}</strong><p>{r.message}</p><small>{new Date(r.created_at).toLocaleString('en-GB')}</small>
          <div className="account-actions">
            {r.order_id && <Link to={'/orders?order='+r.order_id}>View order</Link>}
            {r.title==='Support reply' && <Link to="/support">Read reply</Link>}
            {!r.read_at && <button className="btn btn-outline-success" onClick={() => mark(r.id)}>Mark read</button>}
          </div>
        </div>
      </article>)}
    </div>
  </AccountLayout>;
}

export default function HelpPages({ support }) {
  const { user } = useAuth();
  if (support) return <Help key={user?.id} user={user} />;
  return user ? <Notifications key={user.id} /> : <Navigate to="/login" replace />;
}
