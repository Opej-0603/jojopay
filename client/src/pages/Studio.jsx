import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Panel, useLoad, Action, request, money } from './Hub';
import ProductImage from './ProductImage';
export function Store() {
  const { slug } = useParams();
  return <StorePage key={slug} slug={slug} />;
}
function StorePage({ slug }) {
  const [d, , error] = useLoad('stores/' + encodeURIComponent(slug));
  return (
    <Panel title={d?.title || 'Store'}>
      {error ||
        (!d ? (
          'Loading…'
        ) : (
          <>
            {d.verified && <b>✓ Verified seller</b>}
            <p>{d.bio}</p>
            <div className="studio-grid">
              {d.products.map((p) => (
                <article key={p.id}>
                  <Link to={'/products/' + p.id}>
                    <ProductImage product={p} />
                    <h2>{p.name}</h2>
                    {p.options.length ? 'From ' : ''}
                    {money(p.price)} · {p.stock ? 'In stock' : 'Sold out'}
                  </Link>
                </article>
              ))}
            </div>
            {!d.products.length && 'No listings yet.'}
          </>
        ))}
    </Panel>
  );
}
function Options({ p, save }) {
  const empty = { label: '', price: p.price, stock: 0 };
  const [rows, set] = useState(
    p.options.length ? p.options : [{ ...empty, stock: p.stock }],
  );
  return (
    <details>
      <summary>
        {p.name} · #{p.id} · {p.stock} units · {p.moderation} {p.moderation_note}
      </summary>
      <Action
        label="Save options"
        submit={() =>
          save('options', { pid: p.id, previous: p.options, previousStock:p.stock, options: rows })
        }
      >
        {rows.map((r, i) => (
          <div key={i}>
            {['label', 'price', 'stock'].map((k) => (
              <label key={k}>
                {k}{' '}
                <input
                  required
                  value={r[k]}
                  type={k === 'label' ? 'text' : 'number'}
                  min={k === 'price' ? 0.01 : 0}
                  step={k === 'price' ? 0.01 : 1}
                  placeholder="Navy / XL"
                  onChange={(e) =>
                    set(
                      rows.map((x, j) =>
                        i === j ? { ...x, [k]: e.target.value } : x,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <button
              type="button"
              disabled={rows.length === 1}
              onClick={() => set(rows.filter((_, j) => i !== j))}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={rows.length >= 40}
          onClick={() => set([...rows, empty])}
        >
          + Option
        </button>
      </Action>
    </details>
  );
}
async function parse(file) {
  if (!file.size || file.size > 1000000)
    throw Error('Select a file under 1 MB.');
  let rows;
  if (/\.xlsx$/i.test(file.name))
    rows = await (await import('read-excel-file/browser')).readSheet(file);
  else {
    const csv = (await import('papaparse')).default.parse(await file.text(), {
      skipEmptyLines: 'greedy',
    });
    if (csv.errors.length) throw Error('Check CSV formatting.');
    rows = csv.data;
  }
  const [head, ...body] = rows;
  if (head?.join(',').trim() !== 'name,category,price,stock,brand')
    throw Error('Use the template column names in order.');
  return body.map((row) =>
    Object.fromEntries(head.map((k, i) => [k, String(row[i] ?? '').trim()])),
  );
}
function photo(file) {
  return new Promise((ok, fail) => {
    if (!file.size || file.size > 1000000)
      return fail(Error('Choose a JPEG up to 1 MB.'));
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => fail(Error('Could not read file.'));
    r.readAsDataURL(file);
  });
}
export function Studio() {
  const [d, reload, error] = useLoad('studio/dashboard');
  const [batch, setBatch] = useState([]);
  async function save(path, data) {
    await request('studio/' + path, data);
    reload();
  }
  if (!d) return <Panel title="Seller tools">{error || 'Loading…'}</Panel>;
  const v = d.verification;
  return (
    <Panel title="Seller tools">
      <Link to="/seller">My dashboard</Link>
      <Link to="/seller?tab=analytics">Sales trends & bestsellers</Link>
      {error}
      <section>
        <h2>Public storefront</h2>
        {d.shop && (
          <Link to={'/store/' + d.shop.slug}>
            {location.origin}/store/{d.shop.slug}
          </Link>
        )}
        <Action submit={(a) => save('shop', a)} label="Publish store">
          <input
            required
            maxLength={80}
            name="title"
            placeholder="Store name"
            defaultValue={d.shop?.title}
          />
          <label>
            /store/{' '}
            <input
              required
              name="slug"
              pattern="[a-z0-9][a-z0-9\-]{2,47}"
              placeholder="my-store"
              defaultValue={d.shop?.slug}
            />
          </label>
          <textarea
            name="bio"
            placeholder="About your store"
            maxLength={500}
            defaultValue={d.shop?.bio}
          />
        </Action>
      </section>
      <section>
        <h2>Import products</h2>
        <a
          download="products.csv"
          href="data:text/csv,name%2Ccategory%2Cprice%2Cstock%2Cbrand%0A"
        >
          CSV template
        </a>
        <p>
          CSV or Excel (.xlsx), up to 100 rows. Use the category number. Add
          photos from inventory.
        </p>
        <small>
          {d.categories.map((c) => c.id + ' = ' + c.name).join(' · ')}
        </small>
        <Action
          label="Preview file"
          success=""
          submit={async ({ file }) => {
            setBatch([]);
            setBatch(await parse(file));
          }}
        >
          <input
            type="file"
            name="file"
            required
            accept=".csv,.xlsx"
            onChange={() => setBatch([])}
          />
        </Action>
        {!!batch.length && (
          <Action
            label={'Import ' + batch.length + ' products'}
            submit={async () => {
              await save('import', { rows: batch });
              setBatch([]);
            }}
          >
            <div>
              {batch.slice(0, 5).map((p, i) => (
                <p key={i}>
                  {p.name} · {money(p.price)} × {p.stock}
                </p>
              ))}
            </div>
          </Action>
        )}
      </section>
      <section>
        <h2>Sizes, colours & other options</h2>
        <p>
          Use one label per combination. Saving replaces the product’s stock
          with the sum of all options and sets its starting price. Edit prices
          and quantities here afterwards.
        </p>
        {d.products.map((p) => (
          <Options key={p.id + JSON.stringify(p.options)} p={p} save={save} />
        ))}
      </section>
      <section>
        <h2>Seller verification · {v?.state || 'Not submitted'}</h2>
        {v?.reason}
        {(!v || v.state === 'declined') && (
          <Action
            label="Submit for private review"
            submit={async (a) =>
              save('verification', {
                business: a.business,
                identity: await photo(a.identity),
                registration: await photo(a.registration),
              })
            }
          >
            <input
              required
              name="business"
              placeholder="Registered business name"
              maxLength={100}
            />
            <p>
              Only the owner can review these JPEGs (1 MB each). Files are
              removed from the review table on decision.
            </p>
            <label>
              Identity document{' '}
              <input type="file" name="identity" required accept="image/jpeg" />
            </label>
            <label>
              Business registration{' '}
              <input
                type="file"
                name="registration"
                required
                accept="image/jpeg"
              />
            </label>
          </Action>
        )}
      </section>
      <section>
        <h2>Available to withdraw · {money(d.available)}</h2>
        <p>
          Delivered earnings less fees and existing payouts or reservations.
          Verified sellers can request manual payment.
        </p>
        <Action
          label="Request withdrawal"
          disabled={v?.state !== 'verified'}
          submit={async (a, f) => {
            await save('withdraw', a);
            f.reset();
          }}
        >
          <input
            name="amount"
            required
            type="number"
            min=".01"
            step=".01"
            max={Math.max(0, d.available)}
            placeholder="Amount (NGN)"
          />
        </Action>
        {d.requests.map((r) => (
          <article key={r.id}>
            #{r.id} · {new Date(r.created).toLocaleDateString()} ·{' '}
            {money(r.amount)} · {r.state} {r.note} {r.reference}
          </article>
        ))}
      </section>
    </Panel>
  );
}
