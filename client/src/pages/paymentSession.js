export const paymentPath = ref => '/payment/callback?reference=' + encodeURIComponent(ref);
const key = (user, order) => 'jp-checkout-' + user + '-' + order;
const snapshot = items => JSON.stringify(items.map(({ id, quantity, price }) => [id, quantity, price]));

export function rememberCart(user, order, items) {
  try {
    sessionStorage.setItem(key(user, order), snapshot(items));
  } catch { /* Payment can proceed if browser storage is disabled. */ }
}

// A later visit to a past receipt must never empty a new cart.
export function consumeCart(user, order, items) {
  try {
    const name = key(user, order);
    const previous = sessionStorage.getItem(name);
    sessionStorage.removeItem(name);
    return previous === snapshot(items);
  } catch { return false; }
}
