import { precacheOf } from '../scripts/precache.js';
import { SCREEN_FILES } from '../src/own-files.js';
import { hrefOf, ROUTES } from '../src/routes.js';
import { DIST, scriptHolding } from './built.js';
import { buildGame, openSaved, playersNamed } from './games.js';
import { expect, type Page, test } from './support.js';

/*
 * The service worker, in Chromium: after one visit every address opens with the connection off,
 * a navigation never reaches the network, and a newer worker installs and waits.
 */

test.use({ serviceWorkers: 'allow' });

/** The cache the build's worker keeps the app in, named for what the build holds. */
const PRECACHE = precacheOf(DIST);
const CACHE = `game-table-tally-${PRECACHE.version}`;

/** Every file the build's worker caches. */
const FILES: readonly string[] = PRECACHE.files;

/**
 * The paths the worker itself asks the network for, from now on. Once it is installed it holds
 * every file of the app, so any request it makes is one it passed to the network.
 */
const requestsOfTheWorker = (page: Page): string[] => {
    const reached: string[] = [];
    page.context().on('request', (request) => {
        if (request.serviceWorker()) reached.push(new URL(request.url()).pathname);
    });
    return reached;
};

/** Visits the start and waits for its worker to be active, as one visit leaves the phone. */
const visitOnce = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
};

test('after one visit, every address opens with the connection off', async ({ page, context }) => {
    await visitOnce(page);
    await context.setOffline(true);
    for (const { path, title } of ROUTES) {
        const response = await page.goto(path);
        expect(response?.fromServiceWorker(), path).toBe(true);
        expect(response?.status(), path).toBe(200);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        // The screen's own code came from the cache too, so the app took the page over whole.
        await expect(page.locator('html'), path).toHaveAttribute('data-ready', 'true');
        await expect(page.getByText(/could not be shown/), path).toHaveCount(0);
    }
    const missing = await page.goto('/no-such-page/');
    expect(missing?.fromServiceWorker()).toBe(true);
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await expect(page.getByRole('main').getByRole('img', { name: /4, 0, 4/ })).toBeVisible();
    // The app's script came from the cache too, so the page is taken over offline.
    await page.waitForFunction(() => document.documentElement.dataset['ready'] === 'true');
});

test('an install that finds a file missing keeps nothing, and the next visit installs the whole app', async ({
    page,
    context,
}) => {
    // A page the visit itself never opens, so only the worker asks for it.
    const missing = '/history/index.html';
    expect(FILES).toContain(missing);
    let refused = 0;
    await context.route(`**${missing}`, async (route) => {
        refused += 1;
        await route.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
    });
    await page.goto('/');
    await expect.poll(() => refused).toBeGreaterThan(0);
    // A first install that fails takes its registration with it.
    await expect
        .poll(() =>
            page.evaluate(
                async () => (await navigator.serviceWorker.getRegistration()) === undefined
            )
        )
        .toBe(true);
    expect(await page.evaluate(() => caches.keys())).toEqual([]);

    await context.unroute(`**${missing}`);
    await visitOnce(page);
    const kept = await page.evaluate(
        async (name) =>
            (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname),
        CACHE
    );
    expect(kept.sort()).toEqual([...FILES].sort());
});

test('an install given a page of another build keeps nothing, and a later visit installs its own', async ({
    page,
    context,
}) => {
    // A page the visit itself never opens, as the host would give it from before a release.
    const stale = '/history/index.html';
    expect(FILES).toContain(stale);
    let given = 0;
    await context.route(`**${stale}`, async (route) => {
        given += 1;
        const response = await route.fetch();
        const body = (await response.text()).replace(/ data-build="[^"]*"/, ' data-build="older"');
        await route.fulfill({ response, body });
    });
    await page.goto('/');
    await expect.poll(() => given).toBeGreaterThan(0);
    await expect
        .poll(() =>
            page.evaluate(
                async () => (await navigator.serviceWorker.getRegistration()) === undefined
            )
        )
        .toBe(true);
    expect(await page.evaluate(() => caches.keys())).toEqual([]);

    await context.unroute(`**${stale}`);
    await visitOnce(page);
    expect(await page.evaluate((name) => caches.has(name), CACHE)).toBe(true);
});

test("after one visit, a move to a screen not yet opened draws it from the worker's cache", async ({
    page,
    context,
}) => {
    await visitOnce(page);
    await context.setOffline(true);
    await page.goto('/play/');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    const tabs = page.getByRole('navigation', { name: 'Sections' });
    for (const name of ['History', 'Players']) {
        await tabs.getByRole('link', { name, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
        await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
        await expect(page.getByText(/could not be shown/)).toHaveCount(0);
    }
});

test('once the worker serves the page, a move to a screen not yet opened draws with no loading line', async ({
    page,
}) => {
    const asked: string[] = [];
    page.on('request', (request) => {
        if (request.resourceType() === 'script') asked.push(new URL(request.url()).pathname);
    });
    await page.goto('/play/');
    // Each screen's code is loaded once the worker has taken the page.
    for (const source of [SCREEN_FILES.history, SCREEN_FILES.players])
        await expect.poll(() => asked).toContain(scriptHolding(source));
    await page.evaluate(() => {
        new MutationObserver(() => {
            if (document.querySelector('.dk-loading'))
                document.documentElement.dataset['sawLoading'] = 'true';
        }).observe(document.body, { childList: true, subtree: true });
    });
    const tabs = page.getByRole('navigation', { name: 'Sections' });
    for (const name of ['History', 'Players']) {
        await tabs.getByRole('link', { name, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    }
    await expect(page.locator('html')).not.toHaveAttribute('data-saw-loading');
});

for (const [game, name] of [
    ['flip-7', 'Flip 7'],
    ['skyjo', 'Skyjo'],
    ['wizard', 'Wizard'],
] as const)
    test(`once the app is on the phone, a game of ${name} opened again draws its round and the way to its rules at once, with no loading line`, async ({
        page,
    }) => {
        await page.addInitScript(() => {
            new MutationObserver(() => {
                const { dataset } = document.documentElement;
                if (document.querySelector('.dk-loading')) dataset['sawLoading'] = 'true';
                if (document.querySelector('main .gtt-game'))
                    dataset['firstRound'] ??= [...document.querySelectorAll('header button')]
                        .map((button) => button.textContent)
                        .join();
            }).observe(document, { childList: true, subtree: true });
        });
        await openSaved(page, hrefOf('game', 'g-1'), {
            games: [await buildGame({ game, players: ['ann', 'ben', 'cat'] })],
            players: playersNamed(['Ann', 'Ben', 'Cat']),
        });
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect(page.locator('main .gtt-game')).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-first-round', 'Rules');
        await expect(page.locator('html')).not.toHaveAttribute('data-saw-loading');
    });

test('installs without downloading again a hashed file the page loaded, and fetches every page and unhashed file afresh', async ({
    page,
    baseURL,
}) => {
    const app = new URL(baseURL ?? '/').origin;
    // The files the page loaded before the worker began to install, which the browser keeps, and
    // the body each file the worker fetched came with, which a copy from the browser's cache lacks.
    const loaded = new Set<string>();
    const bodies = new Map<string, Promise<number>>();
    let installing = false;
    page.context().on('requestfinished', (request) => {
        const { origin, pathname } = new URL(request.url());
        if (origin !== app) return;
        const path = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
        if (request.serviceWorker()) {
            installing = true;
            bodies.set(
                path,
                request.sizes().then(({ responseBodySize }) => responseBodySize)
            );
        } else if (!installing) loaded.add(path);
    });
    await visitOnce(page);
    await expect.poll(() => FILES.filter((file) => !bodies.has(file))).toEqual([]);
    const body = new Map(
        await Promise.all([...bodies].map(async ([path, size]) => [path, await size] as const))
    );
    const kept = [...loaded].filter((path) => FILES.includes(path));
    // The build names every file under /assets/ by its content's hash, and nothing else.
    const hashed = kept.filter((path) => path.startsWith('/assets/'));
    const fresh = kept.filter((path) => !path.startsWith('/assets/'));
    // The page loaded both kinds, its scripts and fonts and its own page, so both halves are held.
    expect(hashed.filter((path) => path.endsWith('.woff2'))).toHaveLength(2);
    expect(hashed.filter((path) => path.endsWith('.js')).length).toBeGreaterThan(0);
    expect(fresh).toContain('/index.html');
    expect(hashed.filter((path) => (body.get(path) ?? 1) > 0)).toEqual([]);
    expect(fresh.filter((path) => (body.get(path) ?? 0) <= 0)).toEqual([]);
});

test('a navigation is answered by the worker and never reaches the network', async ({ page }) => {
    await visitOnce(page);
    const reached = requestsOfTheWorker(page);
    for (const path of ['/about/', '/no-such-page/', '/about']) {
        const response = await page.goto(path);
        expect(response?.fromServiceWorker(), path).toBe(true);
    }
    // A folder asked for without its slash is sent to the path with it, as Pages sends it.
    await expect(page).toHaveURL('/about/');
    expect(reached).toEqual([]);
});

test('a newer worker installs and waits, and the page keeps the first with no reload', async ({
    page,
}) => {
    await visitOnce(page);
    await page.reload();
    await page.evaluate(() => {
        Object.assign(window, { stayed: true });
    });
    const states = await page.evaluate(async () => {
        const first = navigator.serviceWorker.controller?.scriptURL ?? null;
        // A worker at another address within the same scope is a newer worker, as a new build's is.
        const registration = await navigator.serviceWorker.register('/sw.js?build=2', {
            scope: '/',
        });
        const incoming = registration.installing ?? registration.waiting;
        if (incoming && incoming.state !== 'installed')
            await new Promise<void>((done, fail) => {
                incoming.addEventListener('statechange', () => {
                    if (incoming.state === 'installed') done();
                    // An install that fails ends the wait at once, rather than at the timeout.
                    if (incoming.state === 'redundant')
                        fail(new Error('The newer worker did not install.'));
                });
            });
        return {
            first,
            waiting: registration.waiting?.scriptURL ?? null,
            active: registration.active?.scriptURL ?? null,
            controller: navigator.serviceWorker.controller?.scriptURL ?? null,
        };
    });
    expect(states.first).toMatch(/\/sw\.js$/);
    expect(states.waiting).toMatch(/\/sw\.js\?build=2$/);
    expect(states.active).toBe(states.first);
    expect(states.controller).toBe(states.first);
    expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
    // A waiting worker stays waiting through a reload of the one page it would serve, so the
    // first still answers. One that took over by itself would answer the reloaded page.
    await page.reload();
    const after = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return {
            controller: navigator.serviceWorker.controller?.scriptURL ?? null,
            waiting: registration?.waiting?.scriptURL ?? null,
        };
    });
    expect(after).toEqual({ controller: states.first, waiting: states.waiting });
});

test('keeps the app in one cache, named for the build it came from', async ({ page }) => {
    await visitOnce(page);
    expect(await page.evaluate(() => caches.keys())).toEqual([CACHE]);
});

test('a newer worker deletes the cache an older build left once it takes over', async ({
    page,
    context,
}) => {
    await visitOnce(page);
    await page.evaluate(async () => {
        const older = await caches.open('game-table-tally-older');
        await older.put('/index.html', new Response('an older build'));
        const registration = await navigator.serviceWorker.register('/sw.js?build=2', {
            scope: '/',
        });
        const incoming = registration.installing ?? registration.waiting;
        if (incoming && incoming.state !== 'installed')
            await new Promise<void>((done, fail) => {
                incoming.addEventListener('statechange', () => {
                    if (incoming.state === 'installed') done();
                    if (incoming.state === 'redundant')
                        fail(new Error('The newer worker did not install.'));
                });
            });
    });
    // With its only page closed the first worker serves no one, so the newer one takes over.
    await page.close();
    const next = await context.newPage();
    await next.goto('/');
    await expect
        .poll(() =>
            next.evaluate(async () => {
                const active = (await navigator.serviceWorker.getRegistration())?.active;
                return active?.state === 'activated' ? active.scriptURL : null;
            })
        )
        .toMatch(/\/sw\.js\?build=2$/);
    expect(await next.evaluate(() => caches.keys())).toEqual([CACHE]);
});

test('sends a folder asked for without its slash to the path with it, keeping the query', async ({
    page,
    context,
}) => {
    await visitOnce(page);
    await context.setOffline(true);
    await page.goto('/about?from=start');
    await expect(page).toHaveURL('/about/?from=start');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('About');
});

test('refuses a page its cache has lost rather than fetching it', async ({ page }) => {
    await visitOnce(page);
    await page.evaluate(async (name) => {
        await (await caches.open(name)).delete('/about/index.html');
    }, CACHE);
    const reached = requestsOfTheWorker(page);
    const response = await page.goto('/about/');
    expect(response?.fromServiceWorker()).toBe(true);
    expect(response?.status()).toBe(504);
    expect(reached).toEqual([]);
});
