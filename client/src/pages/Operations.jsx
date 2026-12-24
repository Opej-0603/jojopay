import {photoSrc} from './productPhotos.js';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel, money, request, Action, useLoad } from './Hub';
import { useAuth } from '../context/AuthContext';
function Case({ r, action }) {
  return (
    <article>
      <b>
        JP-{r.order_id} · {r.name}
      </b>
      <p>
        Buyer #{r.buyer} · {r.issue}
      </p>
      <p>
        Seller #{r.vendor} · {r.reply || 'No reply yet'}
      </p>
      {r.decision ? <strong>Decision · {r.decision}</strong> : action}
    </article>
  );
}
export function Disputes() {
  const [params] = useSearchParams(),
    line = Number(params.get('line'));
  const [rows, load, error] = useLoad('cases');
  const { user } = useAuth();
  const send = async (path, b) => {
    await request(path, b);
    load();
  };
  return (
    <Panel title="Disputes">
      <Link to="/orders">Orders</Link>
      {error}
      {line > 0 && !rows?.some((r) => r.line === line) && (
        <Action
          label={'Open case for item #' + line}
          submit={(a) => send('cases', { ...a, line })}
        >
          <textarea
            required
            maxLength={1200}
            name="issue"
            placeholder="Describe the problem and desired outcome"
          />
        </Action>
      )}
      {rows?.length === 0 && (
        <p>
          No cases. Choose a paid item from your order details to raise a
          dispute.
        </p>
      )}
      {rows?.map((r) => (
        <Case
          key={r.id}
          r={r}
          action={
            user?.id === r.vendor && !r.reply ? (
              <Action
                submit={(a) => send('cases/reply', { ...a, id: r.id })}
                label="Reply"
              >
                <textarea
                  required
                  maxLength={1200}
                  name="reply"
                  placeholder="Your response"
                />
              </Action>
            ) : (
              'Awaiting decision'
            )
          }
        />
      ))}
    </Panel>
  );
}
function Decision({ states, submit, label = 'Record decision', reference }) {
  const [state, set] = useState('');
  return (
    <Action submit={submit} label={label}>
      <select
        name="state"
        required
        value={state}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">Choose decision</option>
        {states.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {reference && state === 'paid' && (
        <input
          required
          name="reference"
          placeholder="Bank transfer reference"
        />
      )}
      <input
        required
        maxLength={1200}
        name="note"
        placeholder="Reason or note"
      />
    </Action>
  );
}
function Review({ v, save }) {
  const [docs, show] = useState();
  return (
    <article>
      {v.business} · Seller #{v.uid}
      {!docs ? (
        <Action
          label="View private documents"
          success=""
          submit={async () =>
            show(await request('ops/documents', { id: v.uid }))
          }
        />
      ) : (
        <>
          <button onClick={() => show(null)}>Hide documents</button>
          {Object.entries(docs).map(([name, value]) => (
            <details key={name}>
              <summary>{name}</summary>
              <img
                style={{ maxWidth: '100%' }}
                alt={name}
                src={'data:image/jpeg;base64,' + value}
              />
            </details>
          ))}
          <Decision
            states={['verified', 'declined']}
            submit={(a) => save('verify', { ...a, id: v.uid })}
          />
        </>
      )}
    </article>
  );
}
function download(name, rows) {
  if (!rows.length) return;
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const csv = [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]
    .map((r) => r.map(cell).join(','))
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  a.download = 'JojoPay-' + name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Reports({ sales, payouts }) {
  const [from, start] = useState(''),
    [to, end] = useState('');
  const within = (row) => {
    const date = new Date(new Date(row.created_at).getTime() + 3600000)
      .toISOString()
      .slice(0, 10);
    return (!from || date >= from) && (!to || date <= to);
  };
  const rows = sales.filter(within),
    payments = payouts.filter(within);
  const sum = (k) =>
    money(rows.reduce((s, r) => s + Math.round(Number(r[k]) * 100), 0) / 100);
  return (
    <section>
      <h2>Financial reports</h2>
      <label>
        From <input type="date" onChange={(e) => start(e.target.value)} />
      </label>{' '}
      <label>
        Through <input type="date" onChange={(e) => end(e.target.value)} />
      </label>
      <p>
        Revenue {sum('revenue')} · Commission {sum('commission')}
      </p>
      <p>
        By creation date in Lagos. Revenue includes paid through delivered
        orders. Commission is recorded per line from the date fees were enabled.
        Historical payout charges are listed separately.
      </p>
      <button
        disabled={!rows.length}
        onClick={() => download('transactions', rows)}
      >
        Transactions CSV ({rows.length} lines)
      </button>
      <button
        disabled={!payments.length}
        onClick={() => download('payouts', payments)}
      >
        Payouts CSV ({payments.length})
      </button>
    </section>
  );
}
export function Operations() {
  const [d, reload, error] = useLoad('ops');
  async function save(path, data) {
    await request('ops/' + path, data);
    reload();
  }
  if (!d || error)
    return <Panel title="Operations">{error || 'Loading…'}</Panel>;
  return (
    <Panel title="Operations">
      {!d.rights.length && <p>No responsibilities assigned.</p>}
      {d.people && (
        <>
          <Link to="/admin">Owner dashboard</Link>
          <section>
            <h2>Marketplace commission · {d.rate}%</h2>
            <p>
              Applies to future third-party order lines after discounts.
              Existing orders keep their original fee.
            </p>
            <Action label="Update rate" submit={(a) => save('commission', a)}>
              <input
                type="number"
                step=".01"
                min="0"
                max="100"
                required
                name="rate"
                placeholder="Percent"
              />
            </Action>
          </section>
          <details>
            <summary>Team permissions</summary>
            <p>
              Choose responsibilities. Clear all and save to revoke access.
              Identity documents, transfers, commission changes and permission
              changes stay with the owner.
            </p>
            {d.people.map((p) => (
              <article key={p.id}>
                {p.full_name} · {p.role} #{p.id}
                <Action
                  submit={(a) =>
                    save('permissions', { id: p.id, scopes: Object.keys(a) })
                  }
                >
                  {['moderation', 'disputes', 'reports', 'logs'].map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        defaultChecked={p.scopes?.includes(k)}
                        name={k}
                      />{' '}
                      {k}
                    </label>
                  ))}
                </Action>
              </article>
            ))}
          </details>
          <details>
            <summary>Seller verification ({d.checks.length})</summary>
            {d.checks.map((v) => (
              <Review key={v.uid} v={v} save={save} />
            ))}
          </details>
          <details>
            <summary>Withdrawals ({d.payments.length})</summary>
            <p>
              Verify the payee independently. Approve, transfer manually, then
              record payment using the bank reference. This page never sends
              money.
            </p>
            {d.payments.map((r) => (
              <article key={r.id}>
                Request #{r.id} · {r.full_name} #{r.uid} · {money(r.amount)} ·{' '}
                {r.state} {r.note} {r.reference}
                {['pending', 'approved'].includes(r.state) && (
                  <Decision
                    key={r.state}
                    reference
                    states={[
                      r.state === 'pending' ? 'approved' : 'paid',
                      'declined',
                    ]}
                    submit={(a) => save('settle', { id: r.id, ...a })}
                  />
                )}
              </article>
            ))}
          </details>
        </>
      )}
      {d.products && (
        <details>
          <summary>
            Product moderation (
            {d.products.filter((p) => p.moderation === 'pending').length}{' '}
            pending)
          </summary>
          {d.products.map((p) => (
            <article key={p.id + p.revision}>
              <b>
                #{p.id} · {p.name} · {p.moderation}
              </b>
              <p>
                {p.brand} {p.description} {p.variation}{' '}
                {p.options.map((o) => o.label).join(', ')}
              </p>
              {(p.gallery?.length ? p.gallery : [p.image_url])
                .filter(Boolean)
                .map((src) => (
                  <a key={src} href={photoSrc(src)} target="_blank" rel="noreferrer">
                    <img width="90" src={photoSrc(src)} alt="Listing" />
                  </a>
                ))}
              <p>{p.moderation_note}</p>
              <Decision
                states={['approved', 'rejected', 'removed']}
                submit={(a) =>
                  save('moderate', { ...a, id: p.id, revision: p.revision })
                }
              />
            </article>
          ))}
        </details>
      )}
      {d.cases && (
        <details>
          <summary>
            Resolve disputes ({d.cases.filter((c) => !c.decision).length} open)
          </summary>
          <p>
            Both parties receive the decision. Any payment adjustment must be
            handled separately.
          </p>
          {d.cases.map((r) => (
            <Case
              key={r.id}
              r={r}
              action={
                <Action
                  label="Resolve case"
                  submit={(a) => save('resolve', { id: r.id, ...a })}
                >
                  <textarea
                    name="decision"
                    required
                    maxLength={1200}
                    placeholder="Explain the outcome"
                  />
                </Action>
              }
            />
          ))}
        </details>
      )}
      {d.sales && <Reports sales={d.sales} payouts={d.payouts} />}
      {d.events && (
        <details>
          <summary>Recent administrative activity</summary>
          {d.events.map((e) => (
            <p key={e.id}>
              {new Date(e.created).toLocaleString()} · User #{e.actor} ·{' '}
              {e.action}
            </p>
          ))}
        </details>
      )}
    </Panel>
  );
}
