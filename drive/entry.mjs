import { openBookmarks } from './bookmarks.mjs';

export async function view({ root, store }) {
  const bookmarks = await openBookmarks(store);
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
  await app.visit('/');
}
