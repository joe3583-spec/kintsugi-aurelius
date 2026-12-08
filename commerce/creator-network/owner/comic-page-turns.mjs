// Self-contained browser code embedded in the private reader with a per-response nonce.
export const pageTurns = `(() => {
  const reader = document.querySelector('[data-comic-reader]');
  const total = Number(reader.dataset.total);
  const title = reader.dataset.title;
  const message = reader.querySelector('[role="alert"]');
  const artwork = () => reader.querySelector('.comic-art');
  let page = Number(reader.dataset.page);
  let generation = 0;

  async function show(url, fromHistory) {
    const turn = ++generation;
    const next = Number(url.searchParams.get('page') || 1);
    message.textContent = '';
    if (next === page) return;
    const imageUrl = new URL(url);
    imageUrl.searchParams.set('image', '1');
    const image = new Image(656, 1024);
    image.className = 'comic-art';
    image.alt = title + ', page ' + next + ' of ' + total;
    image.src = imageUrl.href;
    try {
      await image.decode();
    } catch {
      if (turn !== generation) return;
      if (fromHistory) { location.reload(); return; }
      message.textContent = 'This page could not load. Try the page control again.';
      return;
    }
    if (turn !== generation) return;
    artwork().replaceWith(image);
    page = next;
    if (!fromHistory) history.pushState(null, '', url);
    for (const control of reader.querySelectorAll('[data-step]')) {
      const target = page + Number(control.dataset.step);
      if (target < 1 || target > total) {
        control.removeAttribute('href');
        control.setAttribute('aria-disabled', 'true');
      } else {
        const destination = new URL(url);
        destination.searchParams.set('page', target);
        control.href = destination.href;
        control.removeAttribute('aria-disabled');
      }
    }
    for (const counter of reader.querySelectorAll('[data-counter]'))
      counter.textContent = 'Page ' + page + ' of ' + total;
  }

  reader.addEventListener('click', event => {
    const link = event.target.closest('a[data-step][href]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(new URL(link.href), false);
  });
  window.addEventListener('popstate', () => show(new URL(location.href), true));
})();`;
