import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { accountApi } from './accountApi.js';
import AccountLayout from './AccountLayout.jsx';

const todayInLagos = () => new Date(Date.now()+3600000).toISOString().slice(0,10);
const money = kobo => '₦'+(kobo/100).toLocaleString('en-NG',{maximumFractionDigits:2});
const label = day => new Date(day+'T12:00:00Z').toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'Africa/Lagos'});

function Report() {
  const [rows,setRows]=useState(null);
  const [error,setError]=useState('');
  const [period,setPeriod]=useState('month');
  const today=todayInLagos();
  const [date,setDate]=useState(today);
  useEffect(()=>{
    const controller=new AbortController();
    accountApi('account/spending',{signal:controller.signal}).then(setRows)
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[]);
  if(error) return <p className="order-panel" role="alert">{error}</p>;
  if(!rows) return <p className="order-panel" role="status">Loading purchases…</p>;
  const prefix=date.slice(0,{year:4,month:7,day:10}[period]);
  const matching=rows.filter(r=>r.day.startsWith(prefix));
  let total=0, orders=0;
  const buckets=new Map();
  for(const row of matching) {
    const key=period==='year'?row.day.slice(0,7):row.day;
    total+=Number(row.kobo);
    orders+=Number(row.orders);
    buckets.set(key,(buckets.get(key)||0)+Number(row.kobo));
  }
  const peak=Math.max(1,...buckets.values());
  const years=[...new Set([today.slice(0,4),...rows.map(row=>row.day.slice(0,4)),date.slice(0,4)])].sort().reverse();
  return <section className="order-panel spending">
    <div className="spend-tools">
      <select aria-label="Spending period" value={period} onChange={e=>setPeriod(e.target.value)}>
        <option value="day">Daily</option><option value="month">Monthly</option><option value="year">Yearly</option>
      </select>
      {period==='year'?<select aria-label="Year" value={prefix} onChange={e=>setDate(e.target.value+'-01-01')}>
        {years.map(y=><option key={y}>{y}</option>)}
      </select>:<input aria-label="Purchase period" type={period==='month'?'month':'date'} max={today.slice(0,prefix.length)}
        value={prefix} onChange={e=>{if(e.target.value)setDate(e.target.value+(period==='month'?'-01':''));}}/>}
      <button className="btn btn-outline-success" onClick={()=>setDate(today)}>Current {period}</button>
    </div>
    <div className="spend-totals" aria-live="polite">
      <div>Total spent<strong>{money(total)}</strong></div>
      <div>Paid orders<strong>{orders}</strong></div>
      <div>Average order<strong>{money(orders?Math.round(total/orders):0)}</strong></div>
    </div>
    <h2>{period==='year'?'Monthly':'Daily'} spending</h2>
    {!orders && <p>No paid purchases for this period.</p>}
    {Array.from(buckets,([key,value])=><div key={key} className="spend-bar">
      <span>{key.length===7?label(key+'-01').slice(3):label(key)}</span>
      <span aria-hidden="true"><i style={{width:value/peak*100+'%'}}/></span>
      <strong>{money(value)}</strong>
    </div>)}
    <p className="mt-4">Based on order dates in Lagos. Unpaid, cancelled and returned orders are excluded.</p>
    <Link className="btn jp-btn" to="/orders">View my orders</Link>
  </section>;
}

export default function Spending() {
  const {user}=useAuth();
  if(!user) return <Navigate to="/login" replace/>;
  return <AccountLayout title="My spending" subtitle="Review your purchases by day, month or year.">
    <Report key={user.id}/>
  </AccountLayout>;
}
