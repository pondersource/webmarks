import { bookmarkUrl, openArchive } from './bookmarks.mjs';

function loadScript(source) {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    function finish(error) {
      URL.revokeObjectURL(url);
      script.remove();
      if (error) reject(error);
      else resolve();
    }
    script.onload = () => finish();
    script.onerror = () => finish(new Error('Could not load the Webmarks application.'));
    document.head.append(script);
  });
}

function question(root, message, accept, field) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    const label = document.createElement('p');
    label.id = 'webmarks-dialog-title';
    label.textContent = message;
    dialog.setAttribute('aria-labelledby', label.id);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = accept ? 'Cancel' : 'Close';
    close.onclick = () => dialog.close();
    dialog.append(label);
    if (field) dialog.append(field);
    dialog.append(close);
    if (accept) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = accept;
      button.onclick = () => dialog.close('accept');
      dialog.append(button);
    }
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'accept');
    };
    root.append(dialog);
    dialog.showModal();
  });
}

export async function mountWebmarks({ root, store, assets, config, scripts, styles }) {
  window.webmarksHost = {
    archive: store.remoteStorage ? null : await openArchive(store),
    remoteStorage: store.remoteStorage,
    assets,
    confirmDelete: message => question(root, message, 'Delete bookmark'),
  };
  const mount = document.createElement('div');
  mount.id = 'webmarks-app';
  root.replaceChildren(mount);
  const meta = document.createElement('meta');
  meta.name = 'webmarks/config/environment';
  meta.content = config;
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(meta, style);
  root.addEventListener('click', event => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const submit = event.target.closest('button[type="submit"]');
    if (submit?.form && !submit.disabled) {
      event.preventDefault();
      if (submit.form.reportValidity()) {
        submit.form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: submit }));
      }
      return;
    }
    const anchor = event.target.closest('a[href]');
    if (!anchor || !/^https?:/i.test(anchor.getAttribute('href'))) return;
    event.preventDefault();
    const url = bookmarkUrl(anchor.href);
    if (store.ui?.openExternal) {
      store.ui.openExternal(url).catch(() => showUrl(url));
    } else {
      showUrl(url);
    }
  });
  root.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== 'Enter' || event.isComposing || !(event.target instanceof HTMLInputElement)) return;
    const submit = event.target.form?.querySelector('button[type="submit"]');
    if (!submit) return;
    event.preventDefault();
    submit.click();
  });

  function showUrl(url) {
    const input = document.createElement('input');
    input.readOnly = true;
    input.value = url;
    input.setAttribute('aria-label', 'Bookmark URL');
    input.addEventListener('focus', () => input.select());
    input.autofocus = true;
    return question(root, 'Bookmark URL', undefined, input);
  }

  for (const script of scripts) await loadScript(script);
  const { APP } = JSON.parse(decodeURIComponent(config));
  const app = window.require('webmarks/app').default.create(APP);
  await app.visit('/archive', { rootElement: mount });
}

export function view({ root, store }) {
  return mountWebmarks({ root, store, ...WEBMARKS_ASSETS });
}
