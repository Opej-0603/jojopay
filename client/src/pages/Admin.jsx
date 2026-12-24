import { NoticeLabel, useNotices } from './NoticeCenter.jsx';
import { Team } from './Monitor.jsx';
import { Market } from './Market.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { accountApi } from './accountApi.js';
import { Tickets } from './HelpPages.jsx';
import ProductEditor from './ProductEditor.jsx';
import ProductImage from './ProductImage.jsx';
import './Admin.css';

const money = value => '₦' + Number(value).toLocaleString('en-NG',{maximumFractionDigits:2});
const date = value => new Date(value).toLocaleDateString('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium'});
const day = value => new Date(new Date(value).getTime()+3600000).toISOString().slice(0,10);
const steps = new Map([['paid','processing'],['processing','shipped'],['shipped','delivered']]);
const tools = {
  fulfill:['Order details','Review items and update delivery.'],
  customers:['Customers','Find customer accounts and order counts.'],
  sellers:['Sellers','Review applications and approved stores.'],
  promotions:['Promotions','Manage coupons, flash sales and categories.'],
  analytics:['Analytics','Sales by order date, excluding unpaid, returned and cancelled orders.'],
  seller:['Seller overview','Track your sales, listings and orders.'],
  sales:['Your orders','Only items from your store are shown.'],
  payouts:['Payouts','Review recorded settlements for your store.'],
};
const pages = {
  ...tools,
  admins:['Admins','Manage your monitoring assistant.'],
  photos:['Product photos','Update the gallery without changing stock or pricing.'],
  overview:['Overview','Monitor store performance and operations.'],
  orders:['Order management','Search, filter and manage customer orders.'],
  products:['Products & inventory','Manage listings, prices, stock and availability.'],
  inventory:['Low stock','Products with five or fewer units remaining.'],
  edit:['Add product','Create a product, attach photos and set inventory.'],
  support:['Support inbox','Read and respond to customer messages.'],
};
const url = page => '/admin?tab=' + page;

function OrderList({ rows, compact = false, reload }) {
  const [term,setTerm] = useState('');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const visible = rows.filter(r => (!status || r.status===status) &&
    ('#JP-'+r.id+' '+r.full_name).toLowerCase().includes(term.toLowerCase().trim()));
  async function advance(row) {
    const next = steps.get(row.status);
    if (busy || !next || !window.confirm('Mark order #JP-'+row.id+' as '+next+'?')) return;
    setBusy(true);
    setError('');
    try {
      await accountApi('admin/orders/'+row.id+'/status',{method:'PATCH',body:JSON.stringify({status:next})});
      reload();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <section>
    <h2>{compact ? 'Recent orders' : 'All orders'}</h2>
    {!compact && <div className="manage-tools">
      <input type="search" aria-label="Search orders" placeholder="Search by order ID or customer" value={term} onChange={e=>setTerm(e.target.value)} />
      <select aria-label="Order status" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">All statuses</option>
        {[...new Set(rows.map(r=>r.status))].map(s=><option key={s}>{s}</option>)}
      </select>
    </div>}
    {error && <p role="alert">{error}</p>}
    <div className="manage-table"><table>
      <thead><tr><th>Order</th><th>Customer</th>{!compact && <th>Date</th>}<th>Total</th><th>Status</th>{!compact && <th>Next step</th>}</tr></thead>
      <tbody>{visible.slice(0,compact?5:undefined).map(r=><tr key={r.id}>
        <td><Link to={url('fulfill')+'&id='+r.id}>JP-{r.id}</Link></td><td>{r.full_name}</td>{!compact && <td>{date(r.created_at)}</td>}
        <td>{money(r.total)}</td><td><span className="manage-tag" data-tone={['pending','cancelled','returned'].includes(r.status)?'warm':''}>{r.status}</span></td>
        {!compact && <td>{steps.has(r.status) ? <button disabled={busy} onClick={()=>advance(r)}>Mark {steps.get(r.status)}</button> : '—'}</td>}
      </tr>)}</tbody>
    </table></div>
    {!visible.length && <p>No matching orders.</p>}
  </section>;
}

function Overview({ products, orders }) {
  const [period,setPeriod] = useState('month');
  const today = day(Date.now());
  const days = period==='month' ? Number(today.slice(-2)) : Number(period);
  const dates = Array.from({length:days},(_,i)=>day(Date.now()-(days-i-1)*86400000));
  const rows = orders.filter(r=>day(r.created_at)>=dates[0] && day(r.created_at)<=today);
  const amounts = dates.map(()=>0);
  const counts = new Map();
  for (const row of rows) {
    counts.set(row.status,(counts.get(row.status)||0)+1);
    if (['paid','processing','shipped','delivered'].includes(row.status)) {
      amounts[dates.indexOf(day(row.created_at))] += Math.round(Number(row.total)*100);
    }
  }
  const revenue = amounts.reduce((a,b)=>a+b,0)/100;
  const peak = Math.max(1,...amounts);
  const low = products.filter(p=>p.stock<=5).sort((a,b)=>a.stock-b.stock);
  return <>
    <div className="manage-period"><select aria-label="Reporting period" value={period} onChange={e=>setPeriod(e.target.value)}>
      <option value="month">This month</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
    </select></div>
    <div className="manage-stats">
      {Object.entries({Revenue:money(revenue),Orders:rows.length,Customers:new Set(rows.map(r=>r.customer_id)).size,'Low stock':low.length}).map(([k,v])=>
        <div key={k}>{k}<strong>{v}</strong></div>)}
    </div>
    <div className="manage-pair">
      <section><h2>Revenue trend</h2>
        <p>Paid order value by order date · Lagos time</p>
        <div className="manage-bars" aria-label="Daily revenue">
          {dates.map((d,i)=><span key={d} tabIndex={0} aria-label={d+' '+money(amounts[i]/100)}
            title={d+' · '+money(amounts[i]/100)} style={{height:Math.max(1,amounts[i]*100/peak)+'%'}} />)}
        </div>
        <div className="manage-row"><small>{dates[0]}</small><small>Peak {money(Math.max(...amounts)/100)}</small><small>{today}</small></div>
      </section>
      <section><h2>Order status</h2>
        {!rows.length && <p>No orders in this period.</p>}
        {[...counts].map(([s,n])=><div key={s} className="manage-row"><span className="manage-tag">{s}</span><b>{n}</b></div>)}
      </section>
      <OrderList rows={rows} compact />
      <section><h2>Low-stock products</h2>
        {low.slice(0,5).map(p=><Link className="manage-row" key={p.id} to={url('edit')+'&id='+p.id}>{p.name}<b>{p.stock}</b></Link>)}
        {!low.length && <p>No products below six units.</p>}
        <Link to={url('inventory')}>View inventory →</Link>
      </section>
    </div>
  </>;
}

function Inventory({ products, reload, scope }) {
  const url=page=>'/'+scope+'?tab='+page;
  const [term,setTerm] = useState('');
  const [error,setError] = useState('');
  const rows = products.filter(p=>(p.name+' '+p.category+' '+(p.brand||'')).toLowerCase().includes(term.trim().toLowerCase()));
  async function remove(p) {
    if (!window.confirm('Delete '+p.name+' from the catalogue?')) return;
    try { await accountApi(scope+'/products/'+p.id,{method:'DELETE'}); reload(); }
    catch (err) { setError(err.message); }
  }
  return <section>
    <div className="manage-row"><h2>Product inventory</h2><Link className="btn jp-btn" to={url('edit')}>Add product</Link></div>
    <input aria-label="Search products" type="search" placeholder="Search by name or category" value={term} onChange={e=>setTerm(e.target.value)} />
    {error && <p role="alert">{error}</p>}
    <div className="manage-table"><table>
      <thead><tr>{['Product','Category','Price','Stock','Status','Actions'].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{rows.map(p=><tr key={p.id}>
        <td><div className="manage-product"><ProductImage product={p} />{p.name}</div></td>
        <td>{p.category}</td><td>{money(p.price)}</td><td>{p.stock}</td>
        <td><span className="manage-tag" data-tone={p.stock<=5?'warm':''}>{p.stock===0?'Sold out':p.stock<=5?'Low stock':'In stock'}</span>
          <small className="d-block mt-1">{p.moderation==='pending'?'Saved · awaiting approval':p.moderation==='approved'?'Approved':p.moderation}</small>
          {p.moderation_note&&<small>{p.moderation_note}</small>}</td>
        <td><Link className="photo-action" to={url('photos')+'&id='+p.id}>Photos</Link> <Link to={url('edit')+'&id='+p.id}>Edit</Link> <button onClick={()=>remove(p)}>Delete</button></td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p>No matching products.</p>}
  </section>;
}

function Console({ admin, user }) {
  const {monitor,operator}=useNotices();
  const scope=admin?'admin':'seller';
  const url=page=>'/'+scope+'?tab='+page;
  const [params] = useSearchParams();
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [version,setVersion] = useState(0);
  const requested = params.get('tab');
  const allowed = admin ? Object.keys(pages).filter(k=>!['seller','sales','payouts'].includes(k)) :
    ['seller','products','inventory','edit','photos','sales','payouts','analytics'];
  const tab = allowed.includes(requested) ? requested : admin?'overview':allowed[0];
  const id = params.get('id');
  const reload = () => setVersion(v=>v+1);
  useEffect(()=>{
    const controller = new AbortController();
    const get = path=>accountApi(path,{signal:controller.signal});
    setError('');
    setData(null);
    window.scrollTo(0,0);
    const paths={admins:'admin/people',fulfill:'admin/orders/'+encodeURIComponent(id || ''),customers:'admin/people',
      sellers:'admin/people',promotions:'admin/promotions',analytics:scope+'/sales',
      seller:'seller/sales',sales:'seller/sales',payouts:'seller/sales'};
    Promise.all([
      ['seller','overview','products','inventory','edit','photos'].includes(tab)?get(scope+'/products'):[],
      ['edit','promotions'].includes(tab)?get('categories'):[],
      ['overview','orders'].includes(tab)?get('admin/orders'):[],
      paths[tab]?get(paths[tab]):null,
    ]).then(([products,categories,orders,extra])=>{
      if (!controller.signal.aborted) setData({products,categories,orders,extra,tab,id});
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[tab,version,id,scope]);
  const product = data?.products.find(p=>String(p.id)===id);
  return <div className="jp-manage">
    <aside>
      <Link to="/"><img src="/shop/logo.png" alt="JojoPay" /></Link>
      <small>{admin?'STORE OWNER':'MY STORE'}<br/>{user.full_name}</small>
      <nav>
        {Object.entries({overview:'Overview',seller:'Overview',orders:'Orders',sales:'Orders',products:'Products',inventory:'Inventory',customers:'Customers',sellers:'Sellers',promotions:'Promotions',analytics:'Analytics',payouts:'Payouts',support:'Support',admins:'Admins'}).map(([key,name])=>
          allowed.includes(key) && <Link key={key} aria-current={tab===key || (tab==='fulfill' && key==='orders') || (['edit','photos'].includes(tab) && key==='products')?'page':undefined} to={url(key)}>{name}</Link>)}
        {(admin||operator)&&<Link to="/operations">Operations</Link>}<Link to="/disputes">Disputes</Link><Link to="/studio">Seller tools</Link><Link to="/messages">Messages</Link><Link to="/notifications"><NoticeLabel/></Link>
        {monitor && <Link to="/monitor">Store monitor</Link>}
        {admin && <Link to="/order-requests">Returns</Link>}
                {admin ? <Link to="/seller">My store →</Link> : user.role==='admin' && <Link to="/admin">Owner dashboard →</Link>}
        <Link to="/profile">My profile</Link><Link to="/">Storefront</Link>
      </nav>
    </aside>
    <main>
      <h1>{tab==='edit' && id?'Edit product':pages[tab][0]}</h1><p>{pages[tab][1]}</p>
      {error ? <p role="alert">{error} <button onClick={reload}>Try again</button></p> :
       data?.tab!==tab || data.id!==id ? <p role="status">Loading…</p> :
       tab==='admins'? <Team people={data.extra} reload={reload}/> :
       tab==='photos'? product ? <ProductEditor key={id} scope={scope} product={product} photosOnly/> : <p>Product unavailable.</p> :
       tools[tab]? <Market key={tab} tab={tab} data={data} reload={reload}/> :
       tab==='overview'? <Overview {...data} /> :
       tab==='orders'? <OrderList rows={data.orders} reload={reload} /> :
       tab==='support'? <section><Tickets admin /></section> :
       tab==='edit'? id && !product ? <p>Product unavailable.</p> :
         <ProductEditor scope={scope} key={id || 'new'} product={product} categories={data.categories} /> :
       <Inventory scope={scope} key={tab} products={data.products.filter(p=>tab!=='inventory'||p.stock<=5)} reload={reload} />}
    </main>
  </div>;
}

export default function Admin({ personal=false }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!['admin','seller'].includes(user.role)) return <Navigate to="/" replace />;
  if (!personal && user.role!=='admin') return <Navigate to="/seller" replace />;
  return <Console key={user.id+user.role+personal} admin={!personal} user={user} />;
}
