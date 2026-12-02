// Run in the Atomic Server browser/e2e/tests directory against its local IAP stack.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { expect, test } from './fixtures';
import { enableIntegrationDiscovery } from './integration-settings-utils';
import { before, waitForDriveSettled, waitForSynced } from './test-utils';

const catalog = 'https://webmarks.pondersource.com/atomic/test-catalog.json';
const moduleUrl = new URL('webmarks-0.2.0.js', catalog).href;
const core = 'https://atomicdata.dev/properties/';
const integration = 'https://atomicdata.dev/integrations/properties/';

test('installs the original Webmarks UI and reopens bookmarks from the same Atomic drive', async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    const path = process.env.APP_BUNDLE || process.env.WEBMARKS_ATOMIC_BUNDLE;
    if (!path) throw new Error('Set APP_BUNDLE to the built Webmarks ES module.');

    const bundle = await readFile(path);
    const integrity = 'sha384-' + createHash('sha384').update(bundle).digest('base64');
    let bundleRequests = 0;
    await page.route(catalog, route => route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: [{
            [core + 'isA']: ['https://atomicdata.dev/integrations/classes/PluginCatalogEntry'],
            [core + 'shortname']: 'webmarks',
            [core + 'name']: 'Webmarks',
            [integration + 'enabled']: true,
            [integration + 'experimental']: false,
            [integration + 'version']: '0.2.0',
            [integration + 'app-module']: moduleUrl,
            [integration + 'app-module-integrity']: integrity,
            [integration + 'app-row-name']: 'Bookmark',
            [integration + 'app-row-name-plural']: 'Bookmarks',
        }],
    }));
    await page.route(moduleUrl, route => {
        bundleRequests++;
        return route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            contentType: 'text/javascript',
            body: bundle,
        });
    });
    await page.addInitScript(url => {
        if (window === window.top) localStorage.setItem('marketplaces', JSON.stringify([url]));
    }, catalog);
    await before({ page }, testInfo);
    await waitForSynced(page);
    await waitForDriveSettled(page);
    await enableIntegrationDiscovery(page);
    await page.goto(new URL('/app/apps', page.url()).href);
    await page.getByRole('button', { name: 'Install Webmarks' }).click();

    const frame = page.locator('iframe[title="App"]:visible');
    const webmarks = frame.contentFrame();
    await expect(webmarks.getByRole('img', { name: 'Webmarks' })).toBeVisible({ timeout: 45_000 });
    await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-modals');
    expect(await webmarks.locator('html').evaluate(() => window.origin)).toBe('null');
    expect(bundleRequests).toBe(1);

    await expect(webmarks.locator('#remotestorage-widget')).toHaveCount(0);
    await webmarks.locator('#nav-new a').click();
    await webmarks.getByLabel('Title', { exact: true }).fill('Atomic docs');
    await webmarks.getByLabel('URL', { exact: true }).fill('https://docs.atomicdata.dev');
    await webmarks.getByLabel('Tags', { exact: true }).fill('docs, atomic');
    await webmarks.getByRole('button', { name: 'Save', exact: true }).click();
    await webmarks.locator('#bookmark-saved a').click();
    await expect(webmarks.getByRole('link', { name: 'Atomic docs' })).toBeVisible();
    await waitForSynced(page);

    await page.reload();
    await expect(webmarks.getByRole('link', { name: 'Atomic docs' })).toBeVisible({ timeout: 45_000 });
    await webmarks.locator('.bookmark .actions a').click();
    await webmarks.getByLabel('Title', { exact: true }).fill('Atomic documentation');
    await webmarks.getByLabel('URL', { exact: true }).fill('https://docs.atomicdata.dev/changed');
    await webmarks.getByLabel('URL', { exact: true }).press('Enter');
    await webmarks.locator('#bookmark-saved a').click();
    await expect(webmarks.getByRole('link', { name: 'Atomic documentation' })).toBeVisible();
    await waitForSynced(page);

    await page.reload();
    await expect(webmarks.getByRole('link', { name: 'Atomic documentation' })).toHaveAttribute(
        'href', 'https://docs.atomicdata.dev/changed', { timeout: 45_000 },
    );
    await expect(webmarks.locator('.bookmark')).toHaveCount(1);
    expect(bundleRequests).toBe(1);
});
