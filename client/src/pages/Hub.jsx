import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { API } from '../api';
import { useAuth } from '../context/AuthContext';
import './Hub.css';
export const money = (n) =>
  '₦' + Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 });
export async function request(path, data) {
  const r = await fetch(API + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + localStorage.getItem('token'),
    },
    body: JSON.stringify(data),
  });
  const v = await r.json().catch(() => null);
  if (!r.ok || !v) throw Error(v?.message || 'Request failed. Please retry.');
  return v;
}
export function Action({
  children,
  submit,
  label = 'Save',
  success = 'Saved',
  disabled = false,
}) {
  const [busy, set] = useState(false),
    [msg, tell] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const f = e.currentTarget;
        set(true);
        tell('');
        try {
          await submit(Object.fromEntries(new FormData(f)), f);
          tell(success);
        } catch (err) {
          tell(err.message);
        } finally {
          set(false);
        }
      }}
    >
      {children}
      <button disabled={busy || disabled}>{busy ? 'Working…' : label}</button>
      <span role="status">{msg}</span>
    </form>
  );
}
export function Panel({ title, children }) {
  return (
    <main className="jp-hub">
      <Link to="/">← JojoPay</Link>
      <h1>{title}</h1>
      {children}
    </main>
  );
}
export function useLoad(path, interval) {
  const [data, set] = useState(null),
    [error, tell] = useState(''),
    [n, reload] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true,
      timer;
    async function run() {
      try {
        const d = await request(path);
        if (live) {
          set(d);
          tell('');
        }
      } catch (e) {
        if (live) tell(e.message);
      }
      if (live && interval) timer = setTimeout(run, interval);
    }
    run();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, n, interval]);
  return [data, () => reload((v) => v + 1), error];
}
function read(key) {
  try {
    const a = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(a)) return a.filter(Number.isInteger);
  } catch {}
  return [];
}
function write(key, a) {
  try {
    localStorage.setItem(key, JSON.stringify(a));
  } catch {}
}
export function BuyerTools({ product: p, option, refresh }) {
  const { user } = useAuth(),
    key = 'compare-' + (user?.id ?? 'guest');
  const [ids, set] = useState(() => read(key));
  const included = ids.includes(p.id);
  useEffect(() => {
    const k = 'seen-' + (user?.id ?? 'guest');
    write(k, [p.id, ...read(k).filter((i) => i !== p.id)].slice(0, 12));
  }, [p.id, user?.id]);
  return (
    <div className="jp-hub compact">
      <button
        disabled={!included && ids.length >= 4}
        onClick={() => {
          const next = included
            ? ids.filter((i) => i !== p.id)
            : [...ids, p.id];
          set(next);
          write(key, next);
        }}
      >
        {included ? 'Remove from comparison' : 'Add to comparison'}
      </button>
      <Link to="/?compare=1">Compare ({ids.length}/4)</Link>
      {!user ? (
        <Link to="/login">Sign in to message, review or get alerts</Link>
      ) : (
        <>
          {user.id !== p.seller_id && (
            <Link to={'/messages?pid=' + p.id}>Message seller</Link>
          )}
          {p.stock === 0 && (
            <Action
              key={option}
              label="Notify me when available"
              success="We’ll notify you in JojoPay."
              submit={() => request('watches', { pid: p.id, label: option })}
            />
          )}
          <details>
            <summary>Review a delivered purchase</summary>
            <Action
              label="Publish or update review"
              success="Review published"
              submit={async (d) => {
                await request('ratings', {
                  ...d,
                  pid: p.id,
                  rating: Number(d.rating),
                });
                refresh();
              }}
            >
              <select name="rating" aria-label="Stars">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
              <textarea
                required
                name="comment"
                placeholder="How was the product?"
                maxLength={800}
              />
            </Action>
          </details>
        </>
      )}
    </div>
  );
}
export function Discover({ products, user, compare, card }) {
  const key = user?.id ?? 'guest';
  const [seen, clear] = useState(() => read('seen-' + key));
  const [ids, set] = useState(() => read('compare-' + key));
  const [bought] = useLoad(user ? 'discover' : null);
  const find = (id) => products.find((p) => p.id === id);
  const recent = seen.map(find).filter(Boolean);
  const history = [...recent, ...(bought || []).map(find).filter(Boolean)];
  const score = (p) =>
    history.reduce(
      (n, x) =>
        n +
        (x.category === p.category ? 2 : 0) +
        (p.brand && p.brand === x.brand ? 1 : 0),
      0,
    );
  const picks = products
    .filter((p) => p.stock && !history.includes(p) && score(p))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 4);
  if (compare)
    return (
      <Panel title="Compare products">
        <p>Open a product to add it here. Compare up to four at once.</p>
        <button
          onClick={() => {
            set([]);
            write('compare-' + key, []);
          }}
        >
          Clear comparison
        </button>
        <div className="hub-scroll">
          <table>
            <tbody>
              {Object.entries({
                Product: (p) => <Link to={'/products/' + p.id}>{p.name}</Link>,
                Price: (p) => money(p.price),
                Brand: (p) => p.brand,
                Category: (p) => p.category,
                Rating: (p) => (p.rating ? Number(p.rating) + ' ★' : 'Unrated'),
                Stock: (p) => p.stock,
                Options: (p) =>
                  p.options
                    ?.map((o) => o.label + ' ' + money(o.price))
                    .join(', '),
                Details: (p) => p.description,
                Remove: (p) => (
                  <button
                    onClick={() => {
                      const a = ids.filter((i) => i !== p.id);
                      set(a);
                      write('compare-' + key, a);
                    }}
                  >
                    Remove
                  </button>
                ),
              }).map(([k, fn]) => (
                <tr key={k}>
                  <th>{k}</th>
                  {ids
                    .map(find)
                    .filter(Boolean)
                    .map((p) => (
                      <td key={p.id}>{fn(p) ?? '—'}</td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    );
  return (
    <>
      {!!picks.length && (
        <section>
          <h2>Picked for you</h2>
          <div className="jp-grid">{picks.map(card)}</div>
        </section>
      )}
      {!!recent.length && (
        <section>
          <h2>Recently viewed</h2>
          <button
            onClick={() => {
              clear([]);
              write('seen-' + key, []);
            }}
          >
            Clear history
          </button>
          <div className="jp-grid">{recent.map(card)}</div>
        </section>
      )}
    </>
  );
}
export function Messages() {
  const { user } = useAuth();
  return user ? (
    <Inbox key={user.id} user={user} />
  ) : (
    <Link to="/login">Sign in to view messages</Link>
  );
}
function Inbox({ user }) {
  const [rows, load, error] = useLoad('messages', 5000);
  const [thread, select] = useState(() => {
    const pid = Number(new URLSearchParams(location.search).get('pid'));
    return pid ? { pid, buyer: user.id } : null;
  });
  const groups = new Map((rows || []).map((m) => [m.pid + '-' + m.buyer, m]));
  return (
    <Panel title="Messages">
      <p>
        {error ||
          (!rows
            ? 'Loading…'
            : !rows.length
              ? 'Start a conversation from a product page.'
              : '')}
      </p>
      {[...groups].reverse().map(([key, m]) => (
        <button key={key} onClick={() => select(m)}>
          {m.name} · {m.buyer === user.id ? 'Seller' : 'Buyer #' + m.buyer}
        </button>
      ))}
      {thread && (
        <section key={thread.pid + '-' + thread.buyer}>
          <Link to={'/products/' + thread.pid}>Product #{thread.pid}</Link>
          {rows
            ?.filter((m) => m.pid === thread.pid && m.buyer === thread.buyer)
            .map((m) => (
              <article key={m.id}>
                <b>
                  {m.sender === user.id
                    ? 'You'
                    : m.sender === m.buyer
                      ? 'Buyer'
                      : 'Seller'}
                </b>{' '}
                · {new Date(m.sent).toLocaleString()}
                <p>{m.body}</p>
              </article>
            ))}
          <Action
            label="Send"
            success="Sent"
            submit={async ({ body }, f) => {
              await request('messages', {
                body,
                pid: thread.pid,
                buyer: thread.buyer,
              });
              f.reset();
              load();
            }}
          >
            <textarea
              required
              name="body"
              maxLength={1200}
              placeholder="Write a message"
            />
          </Action>
        </section>
      )}
    </Panel>
  );
}
