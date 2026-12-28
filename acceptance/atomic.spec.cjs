const { readFileSync } = require('node:fs');
const { test, expect } = require('@playwright/test');

/** A host with `columns` types the rows; one without is an Atomic from before `app-schema`. */
function run({source, columns}) {
    const core = 'https://atomicdata.dev/properties/';
    const table = 'https://example.test/bookmarks';
    const rowClass = table + '/bookmark';
    const rows = new Map();
    let next = 0;
    function resource(subject) {
        const values = {...rows.get(subject)};
        return {
            subject,
            get: property => values[property],
            set: (property, value) => { values[property] = value; },
            remove: property => { delete values[property]; },
            save: async () => { rows.set(subject, values); },
            destroy: async () => { rows.delete(subject); },
        };
    }
    const store = {
        getData: async () => ({table, rowClass}),
        query: async ({property, value}) => [...rows].filter(([, row]) => row[property] === value).map(([key]) => key),
        getResource: async subject => resource(subject),
        getMany: async subjects => subjects.map(resource),
        newResource: async ({parent, isA, propVals}) => {
            rows.set(table + '/' + ++next, {...propVals, [core + 'parent']: parent, [core + 'isA']: isA});
        },
    };

    if (columns) {
        store.getColumns = async () => columns;
        store.getRows = async () => [...rows.keys()].map(resource);
        store.ui = {openExternal: async url => { window.parent.postMessage({opened: url}, '*'); return true; }};
    }

    window.addEventListener('message', async ({data}) => {
        if (data === 'snapshot') {
            window.parent.postMessage([...rows], '*');
        } else if (Array.isArray(data)) {
            for (const [key, value] of data) rows.set(key, value);
            next = rows.size;
            const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
            const {view} = await import(url);
            URL.revokeObjectURL(url);
            await view({root: document.getElementById('root'), store});
        }
    });
}

const columns = Object.fromEntries(['url', 'notes', 'tags', 'created-at']
    .map(column => [column, 'https://example.test/properties/' + column]));
const core = 'https://atomicdata.dev/properties/';
const table = 'https://example.test/bookmarks';

/** A row of the table, with `values` by property. */
const row = (id, title, values) => [table + '/' + id, {
    [core + 'name']: title, [core + 'parent']: table, [core + 'isA']: [table + '/bookmark'], ...values,
}];
const savedBy010 = data => ({[core + 'description']: 'webmarks-bookmark/v1:' + JSON.stringify(data)});

async function start(page, columns) {
    const source = readFileSync('../atomic/webmarks-0.1.1.js', 'utf8');
    const payload = JSON.stringify({source, columns}).replace(/</g, '\\u003c');
    const document = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-demo' blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'">
<div id="root"></div><script type="module" nonce="demo">(${run})(${payload})</script>`;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<iframe id="app" width="1000" height="640" sandbox="allow-scripts allow-modals"></iframe>');
    const iframe = page.locator('#app');
    const frame = page.frameLocator('#app');

    async function open(rows) {
        await iframe.evaluate((element, {document, rows}) => new Promise(resolve => {
            element.addEventListener('load', () => {
                element.contentWindow.postMessage(rows, '*');
                resolve();
            }, {once: true});
            element.srcdoc = document;
        }), {document, rows});
        await expect(frame.getByRole('heading', {name: 'Webmarks'})).toBeVisible();
    }

    async function snapshot() {
        return iframe.evaluate(element => new Promise(resolve => {
            window.addEventListener('message', event => resolve(event.data), {once: true});
            element.contentWindow.postMessage('snapshot', '*');
        }));
    }

    return {errors, frame, iframe, open, snapshot};
}

test('Webmarks saves and edits tagged bookmarks in Atomic’s sandbox', async ({ page }) => {
    const {errors, frame, open, snapshot} = await start(page);
    await open([]);
    await frame.getByLabel('Title', {exact: true}).fill('Atomic docs');
    await frame.getByLabel('URL', {exact: true}).fill('https://docs.atomicdata.dev');
    await frame.getByLabel('Tags (comma-separated)').fill('docs, atomic, docs');
    await frame.getByRole('button', {name: 'Add bookmark'}).click();
    await expect(frame.getByRole('heading', {name: 'Atomic docs'})).toBeVisible();
    await frame.getByRole('button', {name: 'Edit', exact: true}).click();
    await frame.getByLabel('Title', {exact: true}).fill('Atomic documentation');
    await frame.getByRole('button', {name: 'Save bookmark'}).click();
    await expect(frame.getByRole('heading', {name: 'Atomic documentation'})).toBeVisible();
    const rows = await snapshot();
    expect(rows).toHaveLength(1);
    await open(rows);
    await frame.getByLabel('Filter bookmarks').fill('atomic');
    await expect(frame.getByRole('heading', {name: 'Atomic documentation'})).toBeVisible();
    await frame.getByLabel('Filter bookmarks').fill('other');
    await expect(frame.getByRole('heading', {name: 'Atomic documentation'})).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('Webmarks saves to the columns of its table', async ({ page }) => {
    const {errors, frame, open, snapshot} = await start(page, columns);
    await open([]);
    await frame.getByLabel('Title', {exact: true}).fill('Atomic docs');
    await frame.getByLabel('URL', {exact: true}).fill('https://docs.atomicdata.dev');
    await frame.getByLabel('Notes').fill('Read this');
    await frame.getByLabel('Tags (comma-separated)').fill('docs, atomic, docs');
    await frame.getByRole('button', {name: 'Add bookmark'}).click();
    await expect(frame.getByRole('heading', {name: 'Atomic docs'})).toBeVisible();
    const [[, added]] = await snapshot();
    expect(added).toMatchObject({
        [core + 'name']: 'Atomic docs',
        [columns.url]: 'https://docs.atomicdata.dev/',
        [columns.notes]: 'Read this',
        [columns.tags]: 'docs, atomic',
        [columns['created-at']]: expect.any(Number),
    });
    expect(added).not.toHaveProperty(core + 'description');

    await frame.getByRole('button', {name: 'Edit', exact: true}).click();
    await frame.getByLabel('Notes').fill('');
    await frame.getByRole('button', {name: 'Save bookmark'}).click();
    await expect(frame.getByText('Bookmark saved.')).toBeVisible();
    const [[, edited]] = await snapshot();
    expect(edited).not.toHaveProperty(columns.notes);
    expect(edited[columns['created-at']]).toBe(added[columns['created-at']]);
    expect(errors).toEqual([]);
});

test('Webmarks moves what version 0.1.0 saved into the columns', async ({ page }) => {
    const {errors, frame, open, snapshot} = await start(page, columns);
    await open([
        row('old', 'Old one', savedBy010({
            url: 'https://old.example/', description: 'Kept', tags: ['a', 'b'], createdAt: '2026-11-20T10:00:00.000Z',
        })),
        row('changed', 'Changed in the table', {
            ...savedBy010({url: 'https://before.example/', description: '', tags: [], createdAt: '2026-11-21T10:00:00.000Z'}),
            [columns.url]: 'https://after.example/',
        }),
    ]);
    await expect(frame.getByRole('heading', {name: 'Old one'})).toBeVisible();
    const rows = new Map(await snapshot());
    expect(rows.get(table + '/old')).toEqual({
        ...row('old', 'Old one')[1],
        [columns.url]: 'https://old.example/',
        [columns.notes]: 'Kept',
        [columns.tags]: 'a, b',
        [columns['created-at']]: Date.parse('2026-11-20T10:00:00.000Z'),
    });
    expect(rows.get(table + '/changed')[columns.url]).toBe('https://after.example/');
    expect(errors).toEqual([]);
});

test('Webmarks shows rows from the table, and a broken row does not hide the others', async ({ page }) => {
    const {errors, frame, iframe, open, snapshot} = await start(page, columns);
    const broken = row('broken', 'Broken one', {[core + 'description']: 'webmarks-bookmark/v1:nope'});
    await open([
        broken,
        row('typed', 'Typed in the table', {[columns.url]: 'https://typed.example/'}),
        row('empty', undefined, {}),
    ]);
    await expect(frame.getByRole('heading', {name: 'Typed in the table'})).toBeVisible();
    await expect(frame.getByRole('heading', {name: 'Untitled'})).toBeVisible();
    const item = frame.getByRole('listitem').filter({hasText: 'Broken one'});
    await expect(item).toContainText('cannot be read');
    await expect(item.getByRole('button')).toHaveText(['Delete']);
    expect((await snapshot())[0]).toEqual(broken);

    const opened = iframe.evaluate(() => new Promise(resolve => {
        window.addEventListener('message', event => resolve(event.data), {once: true});
    }));
    await frame.getByRole('button', {name: 'Open Typed in the table'}).click();
    expect(await opened).toEqual({opened: 'https://typed.example/'});
    expect(errors).toEqual([]);
});
