import { bookmarkUrl, openBookmarks } from './bookmarks.mjs';

async function getLaunch(store) {
  const launch = { path: '/' };
  let info;
  try {
    info = await store.ui?.getAppLaunchInfo?.();
    const url = new URL(bookmarkUrl(info?.url));
    for (const key of ['url', 'title', 'description']) url.searchParams.delete(key);
    url.hash = '';
    launch.url = url.href;
  } catch {
    return launch;
  }

  const query = info.query;
  if (!query) return launch;
  const params = new URLSearchParams();
  for (const key of ['url', 'title', 'description']) {
    if (typeof query[key] === 'string' && query[key]) params.set(key, query[key]);
  }
  const captureUrl = params.get('url');
  // Android shares can send the URL at the end of their text description.
  const sharedUrl = params.get('description')?.trim().split(/\s+/).at(-1);
  if (!captureUrl && !sharedUrl) return launch;
  try {
    const validUrl = bookmarkUrl(captureUrl || sharedUrl);
    if (captureUrl) params.set('url', validUrl);
    else params.set('description', params.get('description').trim());
    launch.path = '/archive/new?' + params;
  } catch {
    // A foreign URL must never open the form or become an actionable link.
  }
  return launch;
}

function installLinkHandling(root, store) {
  function showUrl(url) {
    if (root.querySelector('[data-bookmark-url-dialog]')) return;
    const dialog = document.createElement('dialog');
    dialog.dataset.bookmarkUrlDialog = '';
    dialog.setAttribute('aria-label', 'Bookmark URL');
    const input = document.createElement('input');
    input.readOnly = true;
    input.value = url;
    input.setAttribute('aria-label', 'Bookmark URL');
    input.autofocus = true;
    input.addEventListener('focus', () => input.select());
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.append(input, close);
    root.append(dialog);
    dialog.showModal();
  }

  root.addEventListener('click', async event => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const href = event.target.closest('a[href]')?.getAttribute('href');
    if (!/^https?:/i.test(href)) return;
    event.preventDefault();
    let url;
    try { url = bookmarkUrl(href); } catch { return; }
    if (store.ui?.openExternal) {
      try {
        await store.ui.openExternal(url);
        return;
      } catch {
        // Earlier Atomic hosts do not implement this UI operation.
      }
    }
    showUrl(url);
  });
}

export async function view({ root, store }) {
  const bookmarks = await openBookmarks(store);
  const launch = await getLaunch(store);
  bookmarks.launchUrl = launch.url;
  installLinkHandling(root, store);
  const nonce = document.querySelector('script[nonce]')?.nonce;
  if (!nonce) throw new Error('Atomic did not supply a script nonce.');

  const config = document.createElement('meta');
  config.name = 'webmarks/config/environment';
  config.content = WEBMARKS_CONFIG;
  document.head.append(config);

  const styles = document.createElement('style');
  styles.textContent = WEBMARKS_STYLES;
  document.head.append(styles);

  // Ember's legacy loader and vendor assets are classic scripts sharing globals.
  for (const source of WEBMARKS_SCRIPTS) {
    const script = document.createElement('script');
    script.nonce = nonce;
    script.textContent = source;
    document.head.append(script);
    script.remove();
  }

  const require = window.require;
  const App = require('webmarks/app').default;
  const options = require('webmarks/config/environment').default.APP;
  const app = App.create({ ...options, rootElement: root, autoboot: false });
  app.register('atomic:bookmarks', bookmarks, { instantiate: false });
  app.inject('service:storage', 'atomicBookmarks', 'atomic:bookmarks');
  await app.visit(launch.path);
}
