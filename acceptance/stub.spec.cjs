// These tests run on a stand-in for rs.js, see rs-stub/README.md.
const { createHash } = require('node:crypto');
const { test: base, expect } = require('@playwright/test');
const { fixtures } = require('./rs-stub/playwright.cjs');

const test = base.extend(fixtures);

const archive = '/bookmarks/archive/';
const idOf = url => createHash('md5').update(url).digest('hex');
const pathOf = url => archive + idOf(url);

/** A bookmark as the app saves it. */
const saved = (url, title, more) => ({
  id: idOf(url), url, title, description: '', createdAt: '2026-01-02T03:04:05.000Z',
  '@context': 'http://remotestorage.io/spec/modules/bookmarks/archive-bookmark', ...more,
});
const docs = saved('https://docs.example/', 'Docs', { tags: ['manual', 'reading'] });
const news = saved('https://news.example/', 'News', { description: 'Every morning' });

const items = page => page.locator('li.bookmark');
const item = (page, title) => items(page).filter({ has: page.getByRole('link', { name: title, exact: true }) });
const field = (page, name) => page.getByRole('textbox', { name, exact: true });

async function add(page, { title, url, description = '', tags = '' }) {
  await page.getByRole('link', { name: 'Add', exact: false }).first().click();
  await field(page, 'Title').fill(title);
  await field(page, 'URL').fill(url);
  await field(page, 'Description').fill(description);
  await field(page, 'Tags').fill(tags);
  await save(page);
}

async function save(page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('link', { name: 'Back to list' }).click();
}

const edit = (page, title) => item(page, title).getByRole('link', { name: 'Edit' }).click();

test('a new bookmark is saved, and is in the list after a reload and on a second device', async ({ page, storage, newDevice }) => {
  await page.goto('/');
  await add(page, { title: 'Docs', url: docs.url, description: 'Read this', tags: 'manual, reading, ' });
  await expect.poll(() => storage.paths()).toEqual([pathOf(docs.url)]);
  expect(storage.json(pathOf(docs.url))).toEqual({
    ...docs, description: 'Read this', createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
  });

  await page.reload();
  const other = await newDevice();
  await other.goto('/');
  for (const device of [page, other]) {
    await expect(items(device)).toHaveCount(1);
    await expect(item(device, 'Docs').getByRole('link', { name: 'Docs' })).toHaveAttribute('href', docs.url);
    await expect(item(device, 'Docs').locator('.tag')).toHaveText(['manual', 'reading']);
    await expect(item(device, 'Docs')).toContainText('Read this');
  }
});

test('a bookmark that gets another address moves in the storage', async ({ page, storage }) => {
  await storage.write(pathOf(docs.url), docs);
  await page.goto('/');
  await edit(page, 'Docs');
  await expect(field(page, 'Tags')).toHaveValue('manual, reading');
  await field(page, 'Title').fill('New docs');
  await field(page, 'URL').fill('https://new.example/');
  await save(page);
  await expect(item(page, 'New docs')).toBeVisible();
  await expect(items(page)).toHaveCount(1);
  await expect.poll(() => storage.paths()).toEqual([pathOf('https://new.example/')]);
  expect(storage.json(pathOf('https://new.example/'))).toEqual({
    ...docs, id: idOf('https://new.example/'), url: 'https://new.example/', title: 'New docs', updatedAt: expect.any(String),
  });
});

test('removing a bookmark asks first, and then removes it from the storage', async ({ page, storage }) => {
  await storage.write(pathOf(docs.url), docs);
  await storage.write(pathOf(news.url), news);
  await page.goto('/');
  await edit(page, 'Docs');
  const remove = page.getByRole('button', { name: 'Remove', exact: true });
  page.once('dialog', dialog => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  expect(storage.paths()).toHaveLength(2);
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await page.getByRole('link', { name: 'Back to list' }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(item(page, 'News')).toBeVisible();
  await expect.poll(() => storage.paths()).toEqual([pathOf(news.url)]);
});

test('bookmarks that another app adds, changes and removes show up at once', async ({ page, storage }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Add the first one' })).toBeVisible();
  await storage.write(pathOf(docs.url), docs);
  await expect(item(page, 'Docs')).toBeVisible();
  await storage.write(pathOf(docs.url), { ...docs, title: 'Manual' });
  await expect(item(page, 'Manual')).toBeVisible();
  await expect(items(page)).toHaveCount(1);
  await storage.remove(pathOf(docs.url));
  await expect(items(page)).toHaveCount(0);
});

test('a bookmark saved offline reaches the storage later', async ({ page, storage }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Add the first one' })).toBeVisible();
  storage.offline = true;
  await add(page, { title: 'Docs', url: docs.url });
  await expect(item(page, 'Docs')).toBeVisible();
  await page.reload();
  await expect(item(page, 'Docs')).toBeVisible();
  expect(storage.paths()).toEqual([]);
  storage.offline = false;
  await storage.notify();
  await expect.poll(() => storage.json(pathOf(docs.url))?.title).toBe('Docs');
});

test('the search looks at titles, addresses, descriptions and tags', async ({ page, storage }) => {
  await storage.write(pathOf(docs.url), docs);
  await storage.write(pathOf(news.url), news);
  await page.goto('/');
  await expect(items(page)).toHaveCount(2);
  for (const [text, title] of [['DOC', 'Docs'], ['news.ex', 'News'], ['morning', 'News'], ['reading', 'Docs']]) {
    await page.getByPlaceholder('Search').fill(text);
    await expect(items(page)).toHaveCount(1);
    await expect(item(page, title)).toBeVisible();
  }
  await page.getByPlaceholder('Search').fill('nothing');
  await expect(items(page)).toHaveCount(0);
});

test('the bookmarklet fills in the page that was open', async ({ page, storage }) => {
  await page.goto('/bookmarks/new?' + new URLSearchParams({ title: 'Docs', url: docs.url }));
  await expect(field(page, 'Title')).toHaveValue('Docs');
  await expect(field(page, 'URL')).toHaveValue(docs.url);
  await save(page);
  await expect.poll(() => storage.json(pathOf(docs.url))?.title).toBe('Docs');
});

test('cancelling an edit keeps the tags in the list', async ({ page, storage }) => {
  await storage.write(pathOf(docs.url), docs);
  await page.goto('/');
  await edit(page, 'Docs');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(item(page, 'Docs').locator('.tag')).toHaveText(['manual', 'reading']);
});

const notice = page => page.locator('#conflicts');

async function showDocs(page, storage) {
  await storage.write(pathOf(docs.url), docs);
  await page.goto('/');
  await expect(item(page, 'Docs')).toBeVisible();
}

/** Lets another device change the bookmark while this one is offline. */
async function changeElsewhere(storage, change) {
  storage.offline = true;
  await storage.write(pathOf(docs.url), { ...docs, ...change });
}

async function goOnline(storage) {
  storage.offline = false;
  await storage.notify();
}

test('a bookmark that changed elsewhere first shows that version', async ({ page, storage }) => {
  await showDocs(page, storage);
  await changeElsewhere(storage, { title: 'From elsewhere' });
  await edit(page, 'Docs');
  await field(page, 'Title').fill('From <i>here</i>');
  await save(page);
  await expect(item(page, 'From <i>here</i>')).toBeVisible();
  await goOnline(storage);
  await expect(item(page, 'From elsewhere')).toBeVisible();
  await expect(items(page)).toHaveCount(1);
  await expect(notice(page)).toContainText('"From <i>here</i>" was also changed on another device. That version is shown now.');
  expect(storage.json(pathOf(docs.url)).title).toBe('From elsewhere');

  await notice(page).getByRole('button', { name: 'Use my version' }).click();
  await expect(item(page, 'From <i>here</i>')).toBeVisible();
  await expect(items(page)).toHaveCount(1);
  await expect(notice(page)).toBeEmpty();
  await expect.poll(() => storage.json(pathOf(docs.url))).toEqual({ ...docs, title: 'From <i>here</i>', updatedAt: expect.any(String) });
});

test('a removed bookmark that changed elsewhere comes back', async ({ page, storage }) => {
  await showDocs(page, storage);
  await changeElsewhere(storage, { title: 'From elsewhere' });
  await edit(page, 'Docs');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('link', { name: 'Back to list' }).click();
  await expect(items(page)).toHaveCount(0);
  await goOnline(storage);
  await expect(item(page, 'From elsewhere')).toBeVisible();
  await expect(notice(page)).toContainText('"From elsewhere" was changed on another device, so it was not removed.');
  await expect(notice(page).getByRole('button', { name: 'Use my version' })).toHaveCount(0);
  await notice(page).getByRole('button', { name: 'Close' }).click();
  await expect(notice(page)).toBeEmpty();
});

test('a changed bookmark that was removed elsewhere goes away, and can be put back', async ({ page, storage }) => {
  await showDocs(page, storage);
  storage.offline = true;
  await storage.remove(pathOf(docs.url));
  await edit(page, 'Docs');
  await field(page, 'Title').fill('From here');
  await save(page);
  await goOnline(storage);
  await expect(notice(page)).toContainText('"From here" was deleted on another device.');
  await expect(items(page)).toHaveCount(0);
  expect(storage.paths()).toEqual([]);

  await notice(page).getByRole('button', { name: 'Use my version' }).click();
  await expect(item(page, 'From here')).toBeVisible();
  await expect(notice(page)).toBeEmpty();
  await expect.poll(() => storage.json(pathOf(docs.url))?.title).toBe('From here');
});

test('the same change on two devices gives no notice', async ({ page, storage }) => {
  await showDocs(page, storage);
  await changeElsewhere(storage, { title: 'Manual', updatedAt: '2026-02-03T04:05:06.000Z' });
  await edit(page, 'Docs');
  await field(page, 'Title').fill('Manual');
  await save(page);
  await goOnline(storage);
  await expect(item(page, 'Manual')).toBeVisible();
  await expect(notice(page)).toBeEmpty();
});

test('a conflict that comes up right after starting the app gives a notice', async ({ page, storage }) => {
  await showDocs(page, storage);
  await changeElsewhere(storage, { title: 'From elsewhere' });
  await edit(page, 'Docs');
  await field(page, 'Title').fill('From here');
  await save(page);
  storage.offline = false;
  await page.goto('/about');
  await expect(notice(page)).toContainText('"From here" was also changed');
  await page.getByRole('link', { name: 'Webmarks' }).first().click();
  await expect(item(page, 'From elsewhere')).toBeVisible();
  await expect(items(page)).toHaveCount(1);
});

test('an open form follows changes from elsewhere, and keeps what was typed', async ({ page, storage }) => {
  await showDocs(page, storage);
  await changeElsewhere(storage, { title: 'From elsewhere', tags: ['new'] });
  await edit(page, 'Docs');
  await field(page, 'Title').fill('From here');
  await save(page);
  await edit(page, 'From here');
  await field(page, 'Description').fill('Typing');
  await goOnline(storage);
  await expect(field(page, 'Title')).toHaveValue('From elsewhere');
  await expect(field(page, 'Tags')).toHaveValue('new');
  await expect(field(page, 'Description')).toHaveValue('Typing');

  await save(page);
  await expect(notice(page)).toBeEmpty();
  await expect.poll(() => storage.json(pathOf(docs.url)))
    .toMatchObject({ title: 'From elsewhere', tags: ['new'], description: 'Typing' });

  await edit(page, 'From elsewhere');
  await storage.remove(pathOf(docs.url));
  await expect(page.getByRole('link', { name: 'Add the first one' })).toBeVisible();
});

test.describe('without a connection', () => {
  test.use({ connected: false });

  test('a bookmark made before connecting is saved after connecting', async ({ page, storage }) => {
    await page.goto('/');
    await add(page, { title: 'Docs', url: docs.url });
    await expect(item(page, 'Docs')).toBeVisible();
    await storage.write(pathOf(news.url), news);

    await page.locator('.rs-box-initial').click();
    await page.locator('button.rs-choose-rs').click();
    await page.locator('input[name=rs-user-address]').fill('someone@else.test');
    await page.locator('button.rs-connect').click();
    await expect(page.locator('.rs-box-sign-in')).toContainText('not found');
    await page.locator('input[name=rs-user-address]').fill(storage.userAddress);
    await page.locator('button.rs-connect').click();
    await expect(page.locator('.rs-widget')).toHaveClass(/rs-state-connected/);

    await expect(item(page, 'News')).toBeVisible();
    await expect(item(page, 'Docs')).toBeVisible();
    await expect.poll(() => storage.paths()).toEqual([pathOf(docs.url), pathOf(news.url)].sort());
  });
});
