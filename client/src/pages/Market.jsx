import { useState } from 'react';
import { Link } from 'react-router-dom';
import { accountApi } from './accountApi.js';
import ShopFrame from './ShopFrame.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const money = n => '₦'+Number(n).toLocaleString('en-NG',{maximumFractionDigits:2});
const day = t => new Date(new Date(t).getTime()+3600000).toISOString().slice(0,10);
const time = t => new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'});
const amount = i => Math.round(Number(i.unit_price)*100)*i.quantity;
const sum = (rows,fn) => rows.reduce((a,r)=>a+fn(r),0);
const cash = k => money(k/100);
const label = id => '#JP-'+id;

function Table({head,rows}) {
  return <div className="manage-table">
    <table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i}>{row.map((value,j)=><td key={j}>{value}</td>)}</tr>)}</tbody>
    </table>
    {!rows.length && <p className="mt-3">No records yet.</p>}
  </div>;
}

function Stats({values}) {
  return <div className="manage-stats">{Object.entries(values).map(([name,value])=>
    <div key={name}>{name}<strong>{value}</strong></div>)}</div>;
}

function useAction(done) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function send(path,body,method='POST') {
    setBusy(true);
    setMessage('');
    try {
      await accountApi(path,{method,body:JSON.stringify(body)});
      done();
    } catch(e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  return {send,busy,feedback:message && <p role="alert">{message}</p>};
}

function Fulfill({rows,reload}) {
  const {send,busy,feedback}=useAction(reload);
  const order=rows[0];
  if(!order) return <p>Order unavailable.</p>;
  const next={paid:'processing',processing:'shipped',shipped:'delivered'}[order.status];
  function submit(e) {
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    if(window.confirm('Mark '+label(order.id)+' as '+next+' and notify the customer?'))
      send('admin/orders/'+order.id+'/status',{...fields,status:next},'PATCH');
  }
  return <>
    <Link to="/admin?tab=orders">← All orders</Link>
    <div className="manage-pair mt-3">
      <section><h2>{label(order.id)} · {order.full_name}</h2>
        <Table head={['Product','Qty','Unit price']} rows={rows.map(r=>[r.name,r.quantity,money(r.unit_price)])}/>
        <div className="manage-row"><strong>Order total</strong>{money(order.total)}</div>
        <strong>Delivery address</strong><p>{order.shipping_address}</p>
        <strong>Order status</strong> <span className="manage-tag">{order.status}</span>
      </section>
      <section><h2>Fulfillment</h2>
        {next ? <form className="market-form" onSubmit={submit}>
          <label>Tracking reference<input name="tracking" maxLength="100" defaultValue={order.tracking_reference || ''}/></label>
          <label>Delivery note<textarea name="note" maxLength="300" placeholder="Add a customer update"/></label>
          <button className="btn jp-btn" disabled={busy}>Mark {next}</button>
          {feedback}
        </form> : <p>No delivery step available.</p>}
        {order.tracking_reference && <p>Tracking · {order.tracking_reference}</p>}
        {order.delivery_note && <p>Last note · {order.delivery_note}</p>}
      </section>
    </div>
  </>;
}

function People({rows,sellers,reload}) {
  const {send,busy,feedback}=useAction(reload);
  const [term,setTerm]=useState('');
  const [selected,setSelected]=useState(null);
  const [filter,setFilter]=useState('');
  const buyerCount=rows.filter(r=>r.role==='buyer').length;
  const review=r=>r.status==='Review' && r.role==='buyer';
  const visible=rows.filter(r=>(sellers?r.role==='seller'||review(r):r.role==='buyer') &&
    (!filter || (filter==='review'?review(r):r.access===filter)) &&
    [r.full_name,r.email,r.store].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
  const person=visible.find(r=>r.id===selected);
  function control(action,label) {
    return <button key={action} className="btn btn-outline-success" disabled={busy} onClick={()=>{
      if(!window.confirm(label+' for '+person.email+'?')) return;
      if(action==='Approved' || action==='Declined')
        send('admin/applications/'+person.id,{status:action});
      else send('admin/people/'+person.id,{action},'PATCH');
    }}>{label}</button>;
  }
  return <>
    <Stats values={{Buyers:buyerCount,Sellers:rows.length-buyerCount,
      'Awaiting approval':rows.filter(r=>r.access==='pending').length,
      'Seller requests':rows.filter(review).length}}/>
    <section>
      <div className="manage-tools">
        <Link to="/admin?tab=customers">Buyers</Link><Link to="/admin?tab=sellers">Sellers</Link>
        <input type="search" placeholder="Name, email or store" aria-label="Search accounts" value={term} onChange={e=>setTerm(e.target.value)}/>
        <select aria-label="Account status" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">All accounts</option><option value="active">Active</option>
          <option value="pending">Pending</option><option value="suspended">Suspended</option>
          <option value="review">Seller requests</option>
        </select>
      </div>
      {feedback}
      {person && <article className="person-view">
        <div className="manage-row"><h2>{person.full_name}</h2><button onClick={()=>setSelected(null)}>Close</button></div>
        <p>{person.email} · {person.phone} · Joined {time(person.created_at)}</p>
        <p>{person.role==='seller'?'Seller':'Buyer'} · {person.access} · {person.purchases} purchases · {person.sales} sales</p>
        {person.store && <p>Store · {person.store} ({person.status})</p>}
        <div>
          {person.access==='pending' ? [control('approve','Approve buyer'),control('decline','Decline access')] :
           person.access==='suspended' ? control('reactivate','Reactivate account') : <>
            {person.role==='seller'?control('revoke','Remove selling access'):
              review(person)?[control('Approved','Approve seller'),control('Declined','Decline seller')]:
              control('grant','Grant selling access')}
            {control('suspend','Suspend account')}
          </>}
        </div>
        {person.role==='seller' && <small>Suspending a seller or removing selling access hides their listings.</small>}
      </article>}
      <Table head={['Account','Name','Role','Orders','Status','Email']} rows={visible.map(r=>[
        <button onClick={()=>{setSelected(r.id);window.scrollTo(0,0);}}>Manage</button>,
        <>{r.full_name}<br/><small>{r.store}</small></>,r.role,r.role==='seller'?r.sales:r.purchases,
        <span className="manage-tag" data-tone={r.access==='active'?'':'warm'}>{r.access}{review(r)?' · seller request':''}</span>,r.email
      ])}/>
    </section>
  </>;
}

function Promotions({rows,categories,reload}) {
  const {send,busy,feedback}=useAction(reload);
  function submit(e) {
    e.preventDefault();
    const f=Object.fromEntries(new FormData(e.currentTarget));
    if(f.name) return send('admin/categories',{name:f.name});
    if(window.confirm('Schedule '+f.percent+'% off across the store?'))
      send('admin/promotions',{...f,flash:f.kind==='flash',percent:Number(f.percent),
        starts:f.starts+':00+01:00',ends:f.ends+':00+01:00'});
  }
  return <>
    {feedback}
    <div className="manage-pair">
      <section><h2>Discounts</h2>
        <Table head={['Code','Discount','Starts','Ends','Status']} rows={rows.map(r=>[
          r.code+(r.flash?' · Flash':''),r.percent+'%',time(r.starts),time(r.ends),<>{r.status} {['Active','Scheduled'].includes(r.status) &&
            <button disabled={busy} onClick={()=>window.confirm('Stop '+r.code+'?') &&
              send('admin/promotions/'+r.code+'/stop',{})}>Stop</button>}</>])}/>
        <details className="mt-4"><summary>Create promotion</summary>
          <form onSubmit={submit} className="market-form">
            <label>Type<select name="kind"><option value="coupon">Coupon</option><option value="flash">Automatic flash sale</option></select></label>
            <label>Code<input required name="code" pattern={"[a-zA-Z0-9_\\-]{2,24}"} maxLength="24"/></label>
            <label>Percentage off<input required type="number" name="percent" min="1" max="99"/></label>
            <label>Starts in Lagos<input required type="datetime-local" name="starts"/></label>
            <label>Ends in Lagos<input required type="datetime-local" name="ends"/></label>
            <small>Storewide. Only the highest applicable discount applies.</small>
            <button className="btn jp-btn" disabled={busy}>Schedule promotion</button>
          </form>
        </details>
      </section>
      <section><h2>Product categories</h2><p>{categories.map(c=>c.name).join(' · ')}</p>
        <form onSubmit={submit} className="market-form">
          <label>New category name<input required name="name" maxLength="80"/></label>
          <button disabled={busy} className="btn jp-btn">Add category</button>
        </form>
      </section>
    </div>
  </>;
}

function Sales({data,tab}) {
  const [period,setPeriod]=useState('month');
  const {lines,payouts}=data.extra;
  const today=day(Date.now());
  const days=period==='month'?Number(today.slice(-2)):Number(period);
  const dates=Array.from({length:days},(_,i)=>day(Date.now()-(days-i-1)*86400000));
  const paid=lines.filter(l=>['paid','processing','shipped','delivered'].includes(l.status));
  const revenue=sum(paid,amount);
  const pending=sum(payouts.filter(r=>!r.paid_at),r=>Math.round(r.amount*100));
  const sent=sum(payouts.filter(r=>r.paid_at),r=>Math.round(r.amount*100));
  const fees=sum(payouts,r=>Math.round(r.commission*100))+sum(paid,r=>Math.round(Number(r.commission||0)*100));
  const outstanding=revenue-sent-fees-pending;
  const orders=rows=><Table head={['Order','Product','Qty','Total','Status']} rows={rows.map(l=>[
    label(l.id),l.name,l.quantity,cash(amount(l)),l.status])}/>;
  if(tab==='payouts') return <>
    <Stats values={{'Gross sales':cash(revenue),'Recorded fees':cash(fees),'Paid out':cash(sent),'Pending':cash(pending)}}/>
    <section><h2>Payout history</h2>
      <p>All time. Fees include order commissions and historical payout charges. See Seller tools for reserved withdrawals. Sales outside these records ({cash(outstanding)}) may include undelivered orders.</p>
      <Table head={['Reference','Recorded','Amount','Commission','Status']} rows={payouts.map(p=>[
        p.reference,time(p.paid_at || p.created_at),money(p.amount),money(p.commission),p.paid_at?'Paid':'Pending'])}/>
    </section>
  </>;
  if(tab==='sales') return <section><h2>Order items</h2>{orders(lines)}</section>;
  const rows=paid.filter(l=>day(l.created_at)>=dates[0] && day(l.created_at)<=today);
  const chart=dates.map(()=>0);
  const top=new Map();
  for(const l of rows) {
    chart[dates.indexOf(day(l.created_at))]+=amount(l);
    const item=top.get(l.product)||{name:l.name,qty:0,total:0};
    item.qty+=l.quantity;
    item.total+=amount(l);
    top.set(l.product,item);
  }
  const total=sum(rows,amount),count=new Set(rows.map(r=>r.id)).size;
  const analytics=tab==='analytics';
  return <>
    <div className="manage-period"><select aria-label="Sales period" value={period} onChange={e=>setPeriod(e.target.value)}>
      <option value="month">This month</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
    </select></div>
    <Stats values={analytics ? {Revenue:cash(total),'Units sold':sum(rows,r=>r.quantity),Transactions:count,
      'Average order':cash(count?Math.round(total/count):0)} :
      {Sales:cash(total),Orders:count,Listings:data.products.length,'Pending payout':cash(pending)}}/>
    <section><h2>Revenue trend</h2>
      <div className="manage-bars">{dates.map((d,i)=><span key={d} tabIndex={0}
        title={d+' · '+cash(chart[i])} aria-label={d+' · '+cash(chart[i])}
        style={{height:Math.max(1,chart[i]*100/Math.max(1,...chart))+'%'}}/>)}</div>
      <div className="manage-row"><small>{dates[0]}</small><small>Peak {cash(Math.max(...chart))}</small><small>{today}</small></div>
    </section>
    <section className="mt-3"><h2>{analytics?'Top-selling products':'Recent orders'}</h2>
      {analytics?<Table head={['Product','Units sold','Revenue']} rows={Array.from(top.values())
        .sort((a,b)=>b.qty-a.qty).slice(0,10).map(p=>[p.name,p.qty,cash(p.total)])}/> : orders(rows.slice(0,8))}
    </section>
  </>;
}

export function Market({tab,data,reload}) {
  if(tab==='fulfill') return <Fulfill rows={data.extra} reload={reload}/>;
  if(['customers','sellers'].includes(tab)) return <People rows={data.extra} sellers={tab==='sellers'} reload={reload}/>;
  if(tab==='promotions') return <Promotions rows={data.extra} categories={data.categories} reload={reload}/>;
  return <Sales data={data} tab={tab}/>;
}

export function About() {
  const {user}=useAuth();
  const [sent,setSent]=useState(false);
  const {send,busy,feedback}=useAction(()=>setSent(true));
  return <ShopFrame><main className="market-about">
    <section><h1>About JojoPay</h1>
      <p>Discover everyday essentials from independent sellers, from phones and fashion to home appliances.</p>
      <Link to="/?browse=1" className="btn jp-btn">Explore products</Link>
    </section>
    <div>
      <article><h2>Privacy</h2><p>Your contact details and address help us deliver orders and respond to requests. Paystack handles payment. Keep passwords and verification codes private.</p><Link to="/support">Ask about your data →</Link></article>
      <article><h2>Terms &amp; conditions</h2><p>Use accurate account details and review the product, address and final price before paying. Sellers are responsible for accurate descriptions and stock.</p><Link to="/support">Contact support →</Link></article>
      <article><h2>Shipping &amp; delivery</h2><p>Check your order status after payment. Delivery timing depends on the destination. Dispatch notes and tracking references appear in your notifications when provided.</p><Link to="/notifications">View updates →</Link></article>
      <article><h2>Returns &amp; refunds</h2><p>Open your order to request a return when eligible. Include the reason and keep your order number. Support can help you follow up on a refund.</p><Link to="/orders">My orders →</Link></article>
    </div>
    <article><h2>Sell on JojoPay</h2>
      {!user?<Link to="/login">Log in to apply →</Link>:['seller','admin'].includes(user.role)?<Link to={user.role==='admin'?'/admin':'/seller'}>Open dashboard →</Link>:
        sent?<p role="status">Application submitted. Check your notifications for a decision.</p>:
        <form className="market-form" onSubmit={e=>{e.preventDefault();send('applications',{store:e.currentTarget.store.value});}}>
          <label>Store name<input name="store" required maxLength="100" className="form-control"/></label>
          <button className="btn jp-btn" disabled={busy}>Apply to sell</button>{feedback}
        </form>}
    </article>
  </main></ShopFrame>;
}
