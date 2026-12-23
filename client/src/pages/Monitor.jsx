import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { accountApi } from './accountApi.js';
import AccountLayout from './AccountLayout.jsx';

export function Team({people,reload}) {
  const [term,setTerm]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const current=people.find(p=>p.monitor);
  const choices=people.filter(p=>p.eligible && p.access==='active' &&
    (p.full_name+' '+p.email).toLowerCase().includes(term.trim().toLowerCase()));
  async function change(person,grant) {
    if(!window.confirm((grant?'Grant monitoring access to ':'Remove monitoring access from ')+person.email+'?')) return;
    setBusy(true);
    try {
      await accountApi('admin/monitor',{method:'PATCH',body:JSON.stringify({id:person.id,grant})});
      reload();
    } catch(err) { setError(err.message); setBusy(false); }
  }
  return <section>
    <h2>Second admin · Read only</h2>
    <p>One active account can monitor sales, order statuses, stock and support totals. Only you can manage accounts, products and payouts across the store. Personal buying and selling permissions stay separate.</p>
    <p>Changing access signs that person out. Ask them to sign back in and open Account → Store monitor.</p>
    {error && <p role="alert">{error}</p>}
    {current?<div className="person-view"><strong>{current.full_name} · {current.access}</strong>
      <p>{current.email}</p><button disabled={busy} onClick={()=>change(current,false)}>Remove monitoring access</button>
    </div>:<>
      <label>Find an active account<input type="search" placeholder="Name or email" value={term} onChange={e=>setTerm(e.target.value)}/></label>
      {!choices.length && <p>No eligible accounts found.</p>}
      {choices.slice(0,12).map(p=><div className="manage-row" key={p.id}>
        <span><b>{p.full_name}</b> · {p.role}<br/>{p.email}</span>
        <button className="btn jp-btn" disabled={busy} onClick={()=>change(p,true)}>Appoint admin</button>
      </div>)}
      {choices.length>12 && <small>Showing the first 12 matches. Search to narrow the list.</small>}
    </>}
    <Link to="/monitor">Preview monitoring dashboard →</Link>
  </section>;
}

const money=n=>'₦'+Number(n).toLocaleString('en-NG',{maximumFractionDigits:2});
export default function Monitor() {
  const {user}=useAuth();
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!user) return;
    const controller=new AbortController();
    setError('');
    accountApi('monitor',{signal:controller.signal}).then(setData)
      .catch(err=>{if(!controller.signal.aborted){setData(null);setError(err.message);}});
    const timer=setInterval(()=>{if(!document.hidden)setVersion(x=>x+1);},60000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[version,user?.id]);
  if(!user) return <Navigate to="/login" replace/>;
  return <AccountLayout title="Store monitor" subtitle="Read-only overview · Refreshes every minute">
    <div className="order-panel">
      <div className="manage-row"><h2>Store activity</h2>
        <button className="btn btn-outline-success" onClick={()=>setVersion(x=>x+1)}>Refresh</button></div>
      {error?<p role="alert">{error}</p>:!data?<p>Loading…</p>:<>
        <div className="spend-totals">{Object.entries({'Sales this month':money(data.revenue),'To dispatch':data.awaiting,
          'Low stock':data.low,Buyers:data.buyers,Sellers:data.sellers,'Open tickets':data.tickets})
          .map(([name,value])=><div key={name}>{name}<strong>{value}</strong></div>)}</div>
        <h2>Recent orders</h2>
        <div className="manage-table"><table>
          <thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>{data.recent?.map(r=><tr key={r.id}><td>#JP-{r.id}</td>
            <td>{new Date(r.created_at).toLocaleDateString('en-GB',{timeZone:'Africa/Lagos'})}</td>
            <td>{money(r.total)}</td><td>{r.status}</td></tr>)}</tbody>
        </table></div>
        {!data.recent?.length && <p>No orders yet.</p>}
      </>}
    </div>
  </AccountLayout>;
}
