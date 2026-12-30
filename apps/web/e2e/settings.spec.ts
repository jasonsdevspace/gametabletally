import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { hrefOf } from '../src/routes.js';
import { buildGame, openAt, openSaved, playersNamed, ready } from './games.js';
import {
    doubleTheText,
    expect,
    messages,
    type Page,
    recordLine,
    sidewaysScroll,
    test,
} from './support.js';

/*
 * The settings page as the deployed app draws it, in Chromium: the way to it, a real check for a
 * newer version, with a connection and with none, and games restored there shown on Play.
 */

/** The page once its worker serves it, so a newer build is one beside a build in charge. */
const openServed = async (page: Page, origin = '') => {
    await openAt(page, `${origin}${hrefOf('settings')}`);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await openAt(page, `${origin}${hrefOf('settings')}`);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
};

const version = (page: Page) => page.getByRole('region', { name: 'App version' });
const check = (page: Page) => version(page).getByRole('button', { name: 'Check for updates' });
const update = (page: Page) => version(page).getByRole('button', { name: 'Update', exact: true });

test('is one press from Play, History and Players, with no tab marked', async ({ page }) => {
    for (const name of ['play', 'history', 'players'] as const) {
        await openAt(page, hrefOf(name));
        await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
        await expect(page).toHaveURL(hrefOf('settings'));
        await expect(page.getByRole('main', { name: 'Settings' })).toBeFocused();
        await expect(
            page.getByRole('navigation', { name: 'Sections' }).locator('[aria-current]')
        ).toHaveCount(0);
    }
});

test('shows a game restored there on Play, with no reload', async ({ page, browser }) => {
    const game = await buildGame({ id: 'g-moved', game: 'flip-7', players: ['ann', 'ben', 'cat'] });
    await openSaved(page, hrefOf('settings'), {
        games: [game],
        players: playersNamed(['Ann', 'Ben', 'Cat']),
    });
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Save to a file' }).click(),
    ]);
    const path = await download.path();

    const other = await browser.newContext();
    try {
        const second = await other.newPage();
        // Play has read the phone's games, none of them, before the file is restored.
        await openAt(second, hrefOf('play'));
        await second.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
        await second.evaluate(() => {
            Object.assign(window, { stayed: true });
        });
        const [chooser] = await Promise.all([
            second.waitForEvent('filechooser'),
            second.getByRole('button', { name: 'Restore from a file' }).click(),
        ]);
        await chooser.setFiles(path);
        await expect(messages(second)).toContainText(['Restored 1 game and 3 players']);
        await second.getByRole('link', { name: 'Play', exact: true }).click();
        await expect(second.getByRole('link', { name: 'Continue the game' })).toBeVisible();
        expect(await second.evaluate(() => 'stayed' in window)).toBe(true);
    } finally {
        await other.close();
    }
});

for (const twice of [false, true])
    test(`fits a narrow phone${twice ? ' at twice the text size' : ''}`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await openAt(page, hrefOf('settings'));
        await expect(page.getByRole('button', { name: 'Save to a file' })).toBeVisible();
        if (twice) await doubleTheText(page, page.getByText(/^You have version/), 'height');
        expect(await sidewaysScroll(page)).toBe(0);
    });

/**
 * The site at an address of its own, whose worker's file a test can swap for a newer build's. The
 * browser fetches that file itself to look for a newer build, past any answer a test gives a page.
 */
const releasing = async (site: string) => {
    let version: { readonly from: string; readonly to: string } | null = null;
    const server = createServer((request, response) => {
        const path = request.url ?? '/';
        void fetch(new URL(path, site)).then(async (from) => {
            const type = from.headers.get('content-type') ?? 'text/plain';
            const body = Buffer.from(await from.arrayBuffer());
            response.writeHead(from.status, { 'content-type': type, 'cache-control': 'no-cache' });
            response.end(
                path === '/sw.js' && version !== null
                    ? body.toString('utf8').replaceAll(version.from, version.to)
                    : body
            );
        });
    });
    await new Promise<void>((listening) => {
        server.listen(0, listening);
    });
    const address: AddressInfo | string | null = server.address();
    if (address === null || typeof address === 'string') throw new Error('The site has no port.');
    return {
        origin: `http://localhost:${String(address.port)}`,
        /** Releases the build again, as a later version of itself. */
        release: (from: string, to: string) => {
            version = { from, to };
        },
        close: () => {
            server.closeAllConnections();
            server.close();
        },
    };
};

test.describe('a check for a newer version', () => {
    test.use({ serviceWorkers: 'allow' });

    test('says there is none, and says it could not look where the site does not answer', async ({
        page,
        baseURL,
    }) => {
        const site = await releasing(baseURL ?? '');
        try {
            await openServed(page, site.origin);
            const said = await recordLine(page);
            await check(page).click();
            await expect(version(page)).toContainText('You have the newest version.');
            await expect.poll(said).toContain('You have the newest version.');
        } finally {
            site.close();
        }
        await check(page).click();
        await expect(version(page)).toContainText(
            'The app could not get a newer version. Check your connection and try again.'
        );
        await expect(update(page)).toHaveCount(0);
    });

    test('finds a newer version, names it, and takes it on Update with one reload', async ({
        page,
        baseURL,
    }) => {
        const site = await releasing(baseURL ?? '');
        try {
            await page.setViewportSize({ width: 320, height: 568 });
            await openServed(page, site.origin);
            const now = /You have version ([\d.]+)\./.exec(await version(page).innerText())?.[1];
            if (now === undefined) throw new Error('The page names no version.');
            const said = await recordLine(page);
            site.release(now, '2099.1.2');
            await check(page).press('Enter');
            const words = 'Version 2099.1.2 is ready.';
            await expect(version(page)).toContainText(words);
            await expect.poll(said).toContain(words);
            // The toast leaves the offer to the page, where Update is in view with no scrolling.
            await expect(page.locator('.dk-toast[data-shown]')).toHaveCount(0);
            await expect(update(page)).toBeInViewport({ ratio: 1 });
            await expect(check(page)).toBeFocused();

            let loads = 0;
            page.on('load', () => {
                loads += 1;
            });
            const reloaded = page.waitForEvent('load');
            await update(page).press('Enter');
            await reloaded;
            await ready(page);
            await expect(page).toHaveURL(`${site.origin}${hrefOf('settings')}`);
            await expect(check(page)).toBeVisible();
            await expect(update(page)).toHaveCount(0);
            expect(loads).toBe(1);
        } finally {
            site.close();
        }
    });
});
