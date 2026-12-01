const {readFileSync} = require('node:fs');
const {test, expect} = require('@playwright/test');

async function mount(initialRows, launchInfo) {
  const core = 'https://atomicdata.dev/properties/';
  const table = 'https://example.test/bookmarks';
  const rowClass = table + '/bookmark';
  const rows = new Map(initialRows);
  let next = rows.size;

  function resource(subject) {
    const values = {...rows.get(subject)};
    return {
      subject,
      get: key => values[key],
      set: (key, value) => { values[key] = value; },
      save: async () => { rows.set(subject, values); },
      destroy: async () => { rows.delete(subject); },
    };
  }

  const store = {
    getData: async () => ({table, rowClass}),
    query: async ({property, value, page, pageSize}) =>
      [...rows].filter(([, row]) => row[property] === value)
        .slice(page * pageSize, (page + 1) * pageSize).map(([id]) => id),
    getMany: async ids => ids.map(resource),
    getResource: async id => resource(id),
    newResource: async ({parent, isA, propVals}) => {
      const id = table + '/' + ++next;
      rows.set(id, {...propVals, [core + 'parent']: parent, [core + 'isA']: isA});
      return resource(id);
    },
    ui: {
      confirm: async () => true,
      ...(launchInfo && {
        getAppLaunchInfo: async () => launchInfo,
        openExternal: async url => {
          document.documentElement.dataset.lastOpenedUrl = url;
          return true;
        },
      }),
    },
  };

  window.addEventListener('message', ({data}) => {
    if (data === 'snapshot') window.parent.postMessage({rows: [...rows]}, '*');
  });
  await view({root: document.getElementById('root'), store});
}

test('the original Webmarks app edits and reloads Atomic bookmarks without connecting to a provider', async ({page}) => {
  const source = readFileSync('../atomic/webmarks-0.2.0.js', 'utf8');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<iframe width="1040" height="730" sandbox="allow-scripts allow-modals"></iframe>');
  const iframe = page.locator('iframe');
  const frame = page.frameLocator('iframe');

  async function open(rows, launchInfo = null) {
    const document = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-atomic'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'">
<div id="root"></div><script type="module" nonce="atomic">
${source.replace(/<\/script/gi, '<\\/script')}
await (${mount})(${JSON.stringify(rows).replace(/</g, '\\u003c')}, ${JSON.stringify(launchInfo).replace(/</g, '\\u003c')});
</script>`;
    await iframe.evaluate((el, html) => { el.srcdoc = html; }, document);
    await expect(frame.getByRole('img', {name: 'Webmarks'})).toBeVisible();
  }

  await open([]);
  await frame.locator('#nav-new a').click();
  await frame.locator('#title').fill('Atomic docs');
  await frame.locator('#url').fill('https://docs.atomicdata.dev');
  await frame.locator('#tags').fill('docs, atomic');
  await frame.getByRole('button', {name: 'Save', exact: true}).click();
  await frame.locator('#bookmark-saved a').click();
  await expect(frame.getByRole('link', {name: 'Atomic docs'})).toBeVisible();

  await frame.locator('.bookmark .actions a').click();
  await frame.locator('#title').fill('Atomic documentation');
  await frame.locator('#url').fill('https://docs.atomicdata.dev/changed');
  await frame.getByRole('button', {name: 'Save', exact: true}).click();
  await frame.locator('#bookmark-saved a').click();
  await expect(frame.getByRole('link', {name: 'Atomic documentation'})).toBeVisible();

  const rows = await iframe.evaluate(el => new Promise(resolve => {
    window.addEventListener('message', ({data}) => resolve(data.rows), {once: true});
    el.contentWindow.postMessage('snapshot', '*');
  }));
  expect(rows).toHaveLength(1);
  await open(rows);
  const savedLink = frame.getByRole('link', {name: 'Atomic documentation'});
  await expect(savedLink).toHaveAttribute('href', 'https://docs.atomicdata.dev/changed');
  await savedLink.click();
  await expect(frame.getByRole('textbox', {name: 'Bookmark URL'})).toHaveValue('https://docs.atomicdata.dev/changed');
  await frame.getByRole('button', {name: 'Close', exact: true}).click();

  const appUrl = 'https://atomic.example/app/show?subject=atomic%3Ainstalled-app';
  await open(rows, {url: appUrl, query: {url: 'javascript:alert(1)'}});
  await expect(savedLink).toBeVisible();
  await savedLink.click();
  await expect(frame.locator('html')).toHaveAttribute('data-last-opened-url', 'https://docs.atomicdata.dev/changed');
  await expect(frame.getByRole('textbox', {name: 'Bookmark URL'})).toHaveCount(0);
  await frame.locator('#nav-new a').click();
  await expect(frame.locator('#bookmarklet a')).toHaveAttribute('href', /atomic\.example\/app\/show\?subject=atomic%3Ainstalled-app&url=/);

  await open(rows, {url: appUrl, query: {
    url: 'https://captured.example/path?next=a&from=b',
    title: 'Captured & ready',
    description: 'Shared from the browser',
  }});
  await expect(frame.getByLabel('Title', {exact: true})).toHaveValue('Captured & ready');
  await expect(frame.getByLabel('URL', {exact: true})).toHaveValue('https://captured.example/path?next=a&from=b');
  await expect(frame.getByLabel('Description', {exact: true})).toHaveValue('Shared from the browser');
  await expect(frame.locator('#bookmarklet')).toHaveCount(0);
  await expect(frame.locator('#remotestorage-widget')).toHaveCount(0);
  expect(errors).toEqual([]);
});
