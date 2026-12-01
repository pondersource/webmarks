const { readFileSync } = require('node:fs');
const { test, expect } = require('@playwright/test');

function run(source) {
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
            save: async () => { rows.set(subject, values); },
            destroy: async () => { rows.delete(subject); },
        };
    }
    const store = {
        getData: async () => ({table, rowClass}),
        query: async ({property, value, page = 0, pageSize = 100}) => [...rows]
            .filter(([, row]) => row[property] === value).slice(page * pageSize, (page + 1) * pageSize).map(([key]) => key),
        getResource: async subject => resource(subject),
        getMany: async subjects => subjects.map(resource),
        newResource: async ({parent, isA, propVals}) => {
            const subject = table + '/' + ++next;
            rows.set(subject, {...propVals, [core + 'parent']: parent, [core + 'isA']: isA});
            return resource(subject);
        },
    };

    window.addEventListener('message', async ({data}) => {
        if (data === 'snapshot') {
            window.parent.postMessage([...rows], '*');
        } else if (Array.isArray(data)) {
            for (const [key, value] of data) rows.set(key, value);
            next = rows.size;
            const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
            const {view} = await import(url);
            URL.revokeObjectURL(url);
            try {
                await view({root: document.getElementById('root'), store});
            } catch (error) {
                document.getElementById('root').textContent = error.message;
                console.error(error.stack || error.message);
                throw error;
            }
        }
    });
}

test('Webmarks saves and edits tagged bookmarks in Atomic’s sandbox', async ({ page }) => {
    const source = readFileSync('../atomic/webmarks-0.1.0.js', 'utf8');
    const payload = JSON.stringify(source).replace(/</g, '\\u003c');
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
    const rows = await iframe.evaluate(element => new Promise(resolve => {
        window.addEventListener('message', event => resolve(event.data), {once: true});
        element.contentWindow.postMessage('snapshot', '*');
    }));
    expect(rows).toHaveLength(1);
    await open(rows);
    await frame.getByLabel('Filter bookmarks').fill('atomic');
    await expect(frame.getByRole('heading', {name: 'Atomic documentation'})).toBeVisible();
    await frame.getByLabel('Filter bookmarks').fill('other');
    await expect(frame.getByRole('heading', {name: 'Atomic documentation'})).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('the original Webmarks interface opens, saves, edits and deletes inside the opaque frame', async ({ page }) => {
    const source = readFileSync('../tmp/embedded/webmarks-0.2.0.js', 'utf8');
    const payload = JSON.stringify(source).replace(/</g, '\\u003c');
    const document = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-demo' blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; form-action 'none'">
<div id="root"></div><script type="module" nonce="demo">(${run})(${payload})</script>`;
    const errors = [];
    page.on('pageerror', error => {
        errors.push(error.message);
        console.error(error);
    });
    page.on('console', message => {
        if (message.type() === 'error') console.error(message.text());
    });
    await page.setContent('<iframe id="app" width="1000" height="640" sandbox="allow-scripts"></iframe>');
    const iframe = page.locator('#app');
    const frame = page.frameLocator('#app');
    const core = 'https://atomicdata.dev/properties/';
    const prototype = [
        ['https://example.test/bookmarks/1', {
            [core + 'parent']: 'https://example.test/bookmarks',
            [core + 'isA']: ['https://example.test/bookmarks/bookmark'],
            [core + 'name']: 'An existing bookmark',
            [core + 'description']: 'webmarks-bookmark/v1:' + JSON.stringify({
                url: 'https://example.org/older',
                description: 'Kept from the earlier bundle',
                tags: ['reading'],
                createdAt: '2026-11-01T10:00:00.000Z',
            }),
        }],
    ];

    async function open(rows) {
        await iframe.evaluate((element, {document, rows}) => new Promise(resolve => {
            element.addEventListener('load', () => {
                element.contentWindow.postMessage(rows, '*');
                resolve();
            }, {once: true});
            element.srcdoc = document;
        }), {document, rows});
        try {
            await expect(frame.getByRole('link', {name: 'An existing bookmark'})).toBeVisible();
        } catch (error) {
            console.error(await frame.locator('#root').innerText({timeout: 1000}));
            throw error;
        }
    }

    await open(prototype);
    expect(await frame.locator('html').evaluate(() => window.origin)).toBe('null');
    await expect(frame.locator('#remotestorage-connect')).toHaveCount(0);
    await frame.locator('#nav-new a').click();
    await frame.locator('#title').fill('Read later');
    await frame.locator('#url').fill('https://example.org/new');
    await frame.locator('#tags').fill('reading, archive');
    await frame.locator('#bookmark-new button[type="submit"]').click();
    await frame.locator('#bookmark-saved a').click();
    const bookmark = frame.locator('.bookmark').filter({ hasText: 'Read later' });
    await expect(bookmark.locator('.tag')).toHaveText(['reading', 'archive']);
    await bookmark.locator('.actions a').click();
    await frame.locator('#title').fill('Read next week');
    await frame.locator('#bookmark-edit button[type="submit"]').click();
    await frame.locator('#bookmark-saved a').click();
    const rows = await iframe.evaluate(element => new Promise(resolve => {
        window.addEventListener('message', event => resolve(event.data), {once: true});
        element.contentWindow.postMessage('snapshot', '*');
    }));
    expect(rows).toHaveLength(2);
    await open(rows);
    const updated = frame.getByRole('link', { name: 'Read next week' });
    await updated.click();
    await expect(frame.getByRole('textbox', { name: 'Bookmark URL' })).toHaveValue('https://example.org/new');
    await frame.getByRole('button', { name: 'Close', exact: true }).click();
    await frame.locator('.bookmark').filter({ hasText: 'Read next week' }).locator('.actions a').click();
    await frame.locator('#bookmark-edit .button-danger').click();
    await frame.getByRole('button', { name: 'Delete bookmark', exact: true }).click();
    await frame.locator('#bookmark-saved a').click();
    await expect(updated).toHaveCount(0);
    expect(errors).toEqual([]);
});
