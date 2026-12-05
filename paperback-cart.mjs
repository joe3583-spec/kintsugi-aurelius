const paperbacks = {
  'red-bottoms': { title: 'Red Bottoms', cents: 1699, id: 'f24d7a04-4e04-4e5b-89cc-4ad3299d192a' },
  'persephone': { title: 'Persephone: Church’s Divide', cents: 1699, id: '6003a255-cf7b-44b4-85d8-5a7f9cb6a237' },
  'the-house': { title: 'The House', cents: 1699, id: '8a50b205-0192-4ec4-b652-b9391e74bf9b' },
  'when-i-was-light': { title: 'When I Was Light', cents: 1499, id: '9f82ab23-3af6-40bb-b048-8e39239b4600' },
  'a-preachers-promise': { title: 'A Preacher’s Promise', cents: 1699, id: 'f4454305-f11f-4694-9b52-8d1be3428a39' },
};
const storageKey = 'ka-paperback-cart';
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const price = cents => currency.format(cents / 100);
const validQuantity = quantity => Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 999;

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    return Object.fromEntries(Object.keys(paperbacks)
      .filter(key => validQuantity(saved[key]))
      .map(key => [key, saved[key]]));
  } catch {
    return {};
  }
}

const panel = document.querySelector('[data-cart-panel]');
const cartLink = document.createElement('a');
cartLink.className = 'ka-cart-link';
cartLink.href = '/cart.html';
if (panel) cartLink.setAttribute('aria-current', 'page');
const header = document.querySelector('.ka-header-inner');
if (header) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/paperback-cart.css';
  document.head.append(style);
  const controls = document.createElement('div');
  controls.className = 'ka-cart-controls';
  const menu = header.querySelector('.ka-mobile');
  if (menu) {
    header.insertBefore(controls, menu);
    controls.append(menu);
  } else {
    header.append(controls);
  }
  controls.append(cartLink);
}

function updateCartLink(cart) {
  const count = Object.values(cart).reduce((total, quantity) => total + quantity, 0);
  cartLink.textContent = 'Cart (' + count + ')';
}

function saveCart(cart, status) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cart));
  } catch {
    status.textContent = 'Your browser could not save the cart. Enable site storage to try again.';
    return false;
  }
  updateCartLink(cart);
  return true;
}

document.querySelectorAll('button[data-paperback]').forEach(button => {
  button.addEventListener('click', () => {
    const key = button.dataset.paperback;
    const cart = readCart();
    const status = button.nextElementSibling;
    const quantity = (cart[key] || 0) + 1;
    if (!validQuantity(quantity)) {
      status.textContent = 'The cart holds up to 999 copies of each paperback.';
      return;
    }
    cart[key] = quantity;
    if (saveCart(cart, status)) {
      status.textContent = paperbacks[key].title + ' added to your cart (' + quantity + ' in cart).';
    }
  });
});

function renderCart() {
  const cart = readCart();
  updateCartLink(cart);
  if (!panel) return;
  const lines = panel.querySelector('[data-cart-lines]');
  const summary = panel.querySelector('[data-cart-summary]');
  const status = panel.querySelector('[data-cart-status]');
  const checkout = panel.querySelector('[data-cart-checkout]');
  const entries = Object.entries(cart);
  lines.replaceChildren();
  summary.hidden = entries.length === 0;
  panel.querySelector('[data-cart-empty]').hidden = entries.length > 0;
  if (!entries.length) {
    checkout.removeAttribute('href');
    checkout.hidden = true;
    return;
  }
  checkout.hidden = false;
  let subtotal = 0;
  const checkoutItems = [];
  for (const [key, quantity] of entries) {
    const book = paperbacks[key];
    const row = panel.querySelector('template').content.cloneNode(true);
    row.querySelector('h2').textContent = book.title;
    row.querySelector('[data-unit-price]').textContent = price(book.cents) + ' each';
    row.querySelector('[data-line-subtotal]').textContent = price(book.cents * quantity);
    const input = row.querySelector('input');
    input.id = 'quantity-' + key;
    input.value = quantity;
    row.querySelector('label').htmlFor = input.id;
    input.setAttribute('aria-label', 'Quantity for ' + book.title);
    row.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (!validQuantity(input.valueAsNumber)) return;
      const updated = readCart();
      updated[key] = input.valueAsNumber;
      if (saveCart(updated, status)) {
        renderCart();
        document.getElementById(input.id).focus();
        status.textContent = 'Quantity updated for ' + book.title + '.';
      }
    });
    const remove = row.querySelector('[data-remove]');
    remove.setAttribute('aria-label', 'Remove ' + book.title);
    remove.addEventListener('click', () => {
      const updated = readCart();
      delete updated[key];
      if (saveCart(updated, status)) {
        renderCart();
        (lines.querySelector('[data-remove]') || panel.querySelector('[data-continue]')).focus();
        status.textContent = book.title + ' removed from your cart.';
      }
    });
    subtotal += book.cents * quantity;
    checkoutItems.push('items=' + book.id + ':' + quantity);
    lines.append(row);
  }
  panel.querySelector('[data-cart-subtotal]').textContent = price(subtotal);
  checkout.href = 'https://svc.lulu.com/?' + checkoutItems.join('&');
}

addEventListener('pageshow', renderCart);
addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) renderCart();
});
renderCart();
